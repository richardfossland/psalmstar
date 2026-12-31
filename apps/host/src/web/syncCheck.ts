// Lydsjekken: storskjermen spiller en fanfare, hver mobil sender tonehøydene den hører, og kjernen
// (`sync_check.rs`) finner hvor sent de kom. Lyden forlater aldri mobilen.
import { AudioContextSource, loadAudio, SongClock, SongPlayer } from "@psalmstar/audio-web";
import type { PitchFrame } from "@psalmstar/protocol";
import guide from "../../../../content/guide.nb.json";
import { PHONE_LATENCY_MS, type Roster } from "../room/roster";
import fanfare from "./lydsjekk/fanfare.json";
import fanfareUrl from "./lydsjekk/fanfare.mp3?url";
import { toSongTime } from "./roundSetup";

/** Stillhet først, så trådløse høyttalere rekker å våkne. */
const LEAD_SEC = 1.2;
/** Kommer ikke fanfaren i mål innen dette, har lyden stoppet. */
const SPARE_MS = 6000;
/** Så lenge etter siste tone venter vi: største forsinkelse (1 s) og litt til nettet. */
const WAIT_MS = 1500;

/** Forsinkelsen (ms) for hver mobil, eller `null` når den ikke hørte fanfaren godt nok. */
export type SyncResult = Map<string, number | null>;

/**
 * Hvor sent lyden kommer ut av høyttaleren. Mobilene har hver sin mikrofon, men samme høyttaler, så
 * den raskeste mobilen sier mest. En vanlig mikrofon står for `PHONE_LATENCY_MS` av det.
 */
export function speakerDelay(result: SyncResult): number | null {
  const heard = [...result.values()].filter((ms) => ms !== null);
  return heard.length ? Math.max(0, Math.min(...heard) - PHONE_LATENCY_MS) : null;
}

/** `ctx` må være laget i klikket som startet lydsjekken (Safari). Avbrutt sjekk gir `null`. */
export async function runSyncCheck(ctx: AudioContext, roster: Roster, signal: AbortSignal): Promise<SyncResult | null> {
  const heard = new Map<string, PitchFrame[]>();
  let off = () => {};
  let player: SongPlayer | null = null;
  try {
    const { loadScoring, syncDelayMs } = await import("./round");
    const [buffer] = await Promise.all([loadAudio(ctx, fanfareUrl, signal), loadScoring()]);
    if (signal.aborted) return null;
    const clock = new SongClock(new AudioContextSource(ctx));
    player = new SongPlayer(ctx, clock, buffer);
    let ended = false;
    player.onEnded = () => (ended = true);

    for (const { player: p } of roster.players) {
      if (!p.connected) continue;
      heard.set(p.id, []);
      roster.setScreen(p.id, { screen: "listening" });
    }
    off = roster.onFrames((frames) => {
      const mine = frames[0] && heard.get(frames[0].playerId);
      if (mine) mine.push(...toSongTime(frames, clock));
    });
    const until = fanfare.at(-1)!.endMs + WAIT_MS;
    const deadline = performance.now() + LEAD_SEC * 1000 + until + SPARE_MS;
    let failed: unknown = null;
    let playing = false;
    player.play(0, LEAD_SEC).then(
      () => (playing = true),
      (e) => (failed = e),
    );
    while (!signal.aborted && !ended && !(playing && clock.songMs() >= until)) {
      if (failed || performance.now() > deadline) throw new DOMException("Lyden startet ikke", "AudioStalledError");
      clock.poll();
      await new Promise((r) => setTimeout(r, 30));
    }
    if (signal.aborted) return null;
    const notes = JSON.stringify(fanfare);
    return new Map([...heard].map(([id, frames]) => [id, syncDelayMs(notes, JSON.stringify(frames)) ?? null]));
  } finally {
    off();
    player?.stop();
    void ctx.close();
    if (!signal.aborted) roster.allToLobby();
  }
}

/** Tar i bruk målingen. Mobiler som ikke hørte, og de som kommer senere, får et anslag ut fra høyttaleren. */
export function applySync(roster: Roster, result: SyncResult): number | null {
  const speaker = speakerDelay(result);
  if (speaker !== null) roster.startLatencyMs = PHONE_LATENCY_MS + speaker;
  for (const [id, ms] of result) {
    if (ms !== null) roster.setLatency(id, ms);
    else {
      if (speaker !== null) roster.setLatency(id, roster.startLatencyMs);
      roster.setScreen(id, { screen: "waiting", message: guide.mobil.lytt.hortIkke });
    }
  }
  return speaker;
}

const STORE = "psalmstar.lyd";
export const MAX_ADJUST_MS = 600;

/** Det storskjermen vet om lydanlegget. Huskes til fanen lukkes. */
export interface SoundSetup {
  /** Hvor sent lyden kommer ut av høyttaleren (lydsjekken). */
  speakerMs: number;
  /** Finjusteringen med «Tidligere» og «Senere». */
  adjustMs: number;
  /** Svak melodistemme oppå orgelet. */
  melody: boolean;
  /** Utdraget spilles av seg selv når en sang velges i lista. */
  autoPreview: boolean;
  /** Kort versjon av salmene. */
  short: boolean;
  /** Ett quizspørsmål mellom salmene. */
  autoQuiz: boolean;
  /** Lydsjekken er tatt eller hoppet over, så den foreslås ikke igjen. */
  asked: boolean;
}

export function readSetup(): SoundSetup {
  const s: SoundSetup = { speakerMs: 0, adjustMs: 0, melody: false, autoPreview: true, short: false, autoQuiz: true, asked: false };
  try {
    const o = JSON.parse(sessionStorage.getItem(STORE) ?? "{}") as Partial<SoundSetup>;
    if (Number.isFinite(o.speakerMs)) s.speakerMs = o.speakerMs!;
    if (Number.isFinite(o.adjustMs)) s.adjustMs = o.adjustMs!;
    s.asked = o.asked === true;
    s.melody = o.melody === true;
    s.autoQuiz = o.autoQuiz !== false;
    s.short = o.short === true;
    s.autoPreview = o.autoPreview !== false;
  } catch {
    /* ødelagt lagring: begynn på nytt */
  }
  return s;
}

export function saveSetup(s: SoundSetup): void {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* uten lagring gjelder det til siden lastes på nytt */
  }
}
