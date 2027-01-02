// Web-runden (W1): lyd og klokke med Web Audio, tonehøyde fra mikrofonen i en AudioWorklet
// (pitch-wasm), og poeng fra psalmstar-wasm via `webFeed`. Skjermen får de samme `HostEvent`-ene
// som fra Tauri. Se «Web-app først» i docs/PLAN.md.
import {
  AudioContextSource,
  PitchNode,
  compilePitchWasm,
  SongClock,
  SongPlayer,
  fetchAudio,
  loadAudio,
  openMic,
  playGuide,
  type Mic,
} from "@psalmstar/audio-web";
import type { HostEvent, LineView, PitchFrame } from "@psalmstar/protocol";
import init, { WasmSession, drawTournament, fakeFramesJson, stepTournament, syncDelayMs } from "../../../../crates/psalmstar-wasm/pkg/psalmstar_wasm.js";
import scoringWasmUrl from "../../../../crates/psalmstar-wasm/pkg/psalmstar_wasm_bg.wasm?url";
import pitchWasmUrl from "../../../../crates/pitch-wasm/pkg/pitch_wasm_bg.wasm?url";
import workletUrl from "../../../../crates/pitch-wasm/pkg/pitch-worklet.js?url";
import { createWebFeed, type GameFeed } from "../feed";
import { buildSound } from "./planSound";
import { createFramePump, DEFAULT_MIC, micDevices, roundConfigJson, toSongTime, type WebRequest } from "./roundSetup";
import type { WebSong } from "./songs";

export interface RoundOptions {
  /** Frames fra mobilene, stemplet med vertens løpende klokke. */
  phoneFrames?: (cb: (frames: readonly PitchFrame[]) => void) => () => void;
  /** Lyden er planlagt. Sangtid 0 høres om `startsInMs`. */
  onStarted?: (startsInMs: number) => void;
  /** Målt forsinkelse for en spiller, når runden slutter eller avbrytes. */
  onLatency?: (playerId: string, latencyMs: number) => void;
  /** Se `WebFeedOptions.displayDelayMs`. */
  displayDelayMs?: () => number;
  /** Alt skjermen får, i samme rekkefølge. */
  onEvent?: (e: HostEvent) => void;
  onFinished?: (e: Extract<HostEvent, { type: "finished" }>) => void;
  /** Lyden har stoppet av seg selv (`true`), eller er i gang igjen (`false`). */
  onStalled?: (stalled: boolean) => void;
  /** Spill melodien svakt sammen med orgelet. */
  melody?: boolean;
  /** Avbryter hentingen av lyden. */
  signal?: AbortSignal;
}

export interface WebRound {
  feed: GameFeed;
  /** Stopper lyd, mikrofoner og motor. Trygg å kalle flere ganger. */
  stop(): void;
  /** Prøver å få i gang lyden igjen. Kalles rett fra et trykk. */
  resume(): void;
}

let wasmReady: Promise<unknown> | null = null;
export { drawTournament, stepTournament, syncDelayMs };
/** Poengmotoren lastes én gang. Svikter nettet, prøver neste kall på nytt. */
export const loadScoring = () =>
  (wasmReady ??= fetchAudio(scoringWasmUrl)
    .then((bytes) => init({ module_or_path: bytes }))
    .catch((e: unknown) => {
      wasmReady = null;
      throw e;
    }));

/** Venter på mikrofonen, men ikke lenger enn runden er ønsket: nettleseren kan spørre om lov så lenge den vil. */
function unlessAborted(mic: Promise<Mic>, signal?: AbortSignal): Promise<Mic> {
  if (!signal) return mic;
  return new Promise((resolve, reject) => {
    const abort = () => {
      reject(signal.reason);
      mic.then((m) => m.stop(), () => {}); // kommer tillatelsen senere, slås mikrofonen av igjen
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    mic.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/**
 * Gjør alt klart til en runde. `ctx` må være laget i en brukerhandling (klikket på «Syng!»),
 * ellers lar ikke Safari den spille. Lyden starter først når skjermen begynner å lytte på feeden.
 */
export async function startWebRound(
  ctx: AudioContext,
  req: WebRequest,
  song: WebSong,
  opts: RoundOptions = {},
): Promise<WebRound> {
  const cleanups: (() => void)[] = [];
  const stopAll = () => {
    while (cleanups.length) {
      try {
        cleanups.pop()!();
      } catch {
        /* rydd videre */
      }
    }
  };

  cleanups.push(() => void ctx.close());
  try {
    const [buffer] = await Promise.all([song.sound ? buildSound(ctx, song.sound, opts.signal) : loadAudio(ctx, song.audioUrl, opts.signal), loadScoring()]);

    // Motoren lages før mikrofonene og før skjermen bytter, så en feil fra Rust vises på klarskjermen.
    const config = roundConfigJson(req);
    const createEngine = () => new WasmSession(song.txt, song.metaJson, config);
    let ready: WasmSession | null = createEngine();
    cleanups.push(() => ready?.free());

    // Mikrofoner først: klokka trenger inngangsforsinkelsen de oppgir.
    const mics = new Map<string, Mic>();
    for (const id of micDevices(req)) {
      const mic = await unlessAborted(openMic(ctx, id === DEFAULT_MIC ? undefined : id), opts.signal);
      cleanups.push(() => mic.stop());
      mics.set(id, mic);
    }
    const inputLatencySec = Math.max(0, ...[...mics.values()].map((m) => m.inputLatencySec));
    const clock = new SongClock(new AudioContextSource(ctx), { inputLatencySec });
    const player = new SongPlayer(ctx, clock, buffer);
    cleanups.push(() => player.stop());
    let ended = false;
    player.onEnded = () => (ended = true);

    const listeners = new Set<(frames: readonly PitchFrame[]) => void>();
    const emit = (frames: readonly PitchFrame[]) => {
      if (frames.length) for (const l of listeners) l(frames);
    };

    // Én tonehøydenode per mikrofonspiller (flere kan dele samme mikrofon).
    const singsIntoMic = req.players.some((p) => p.input.kind === "host");
    const pitchModule = singsIntoMic ? await compilePitchWasm(pitchWasmUrl) : undefined;
    for (const p of req.players) {
      if (p.input.kind !== "host") continue;
      const mic = mics.get(p.input.deviceId)!;
      const node = await PitchNode.create(ctx, { workletUrl, wasmUrl: pitchWasmUrl }, pitchModule);
      cleanups.push(() => node.close());
      node.connectFrom(mic.source);
      node.attach(p.id, clock, (f) => emit([f]));
    }

    if (opts.phoneFrames) cleanups.push(opts.phoneFrames((frames) => emit(toSongTime(frames, clock))));

    // Falske sangere: frames regnes ut på forhånd og slippes i takt med klokka.
    const pumps = req.players.flatMap((p, i) =>
      p.input.kind === "fake"
        ? [createFramePump(JSON.parse(fakeFramesJson(song.txt, p.trackIndex, p.id, p.input.accuracy, 0, i + 1)) as PitchFrame[])]
        : [],
    );

    const inner = createWebFeed({
      createEngine: () => {
        const engine = ready ?? createEngine();
        ready = null;
        return engine;
      },
      onLatency: opts.onLatency,
      displayDelayMs: opts.displayDelayMs,
      frames: {
        subscribe(cb) {
          listeners.add(cb);
          return () => listeners.delete(cb);
        },
      },
      clock: {
        songMs() {
          clock.poll();
          const t = clock.songMs();
          for (const pump of pumps) emit(pump.due(t));
          return t;
        },
        hasEnded: () => ended,
      },
    });

    /** Følger med på at lyden faktisk går. Høyttaleren kan falle ut uten at nettleseren sier fra. */
    const watchAudio = () => {
      let at = ctx.currentTime;
      let still = 0;
      let stalled = false;
      const id = setInterval(() => {
        const moved = ctx.currentTime !== at;
        at = ctx.currentTime;
        still = moved || ended ? 0 : still + 1;
        if (still === 1 && ctx.state !== "running") void ctx.resume().catch(() => {});
        if (stalled === still >= 3) return;
        stalled = still >= 3;
        opts.onStalled?.(stalled);
      }, 500);
      cleanups.push(() => clearInterval(id));
    };

    /** Tonene i stemmene som synges. En stemme flere deler, spilles bare én gang. */
    let melody: LineView[][] = [];
    const startMelody = (at: number) => {
      for (const lines of melody) cleanups.push(playGuide(ctx, lines.flatMap((l) => l.notes).filter((n) => n.kind === "normal" || n.kind === "golden"), at));
    };

    /** Lyden fikk ikke lov til å starte. Da må «Fortsett» starte den, ikke bare vekke lydkonteksten. */
    let refused = false;
    const play = (again = false) =>
      player.play().then(
        (at) => {
          if (again) opts.onStalled?.(false);
          startMelody(at);
          opts.onStarted?.(-clock.songMs());
        },
        (e) => {
          console.error(e);
          refused = true;
          opts.onStalled?.(true);
        },
      );
    const resume = () => {
      if (refused) {
        refused = false; // to raske trykk skal ikke starte sangen to ganger
        void play(true);
      } else void ctx.resume().catch(() => {});
    };

    let started = false;
    const feed: GameFeed = {
      kind: "web",
      subscribe(handler, onError) {
        const first = !started;
        started = true;
        const off = inner.subscribe((e) => {
          handler(e);
          if (first && opts.melody && e.type === "songLoaded") melody = [...new Set(e.lanes.map((l) => l.trackIndex))].map((i) => e.song.tracks[i] ?? []);
          if (first) opts.onEvent?.(e);
          if (first && e.type === "finished") opts.onFinished?.(e);
        }, onError);
        if (first) {
          watchAudio();
          void play();
        }
        return off;
      },
    };
    return { feed, stop: stopAll, resume };
  } catch (e) {
    stopAll();
    throw e;
  }
}
