import type { HostEvent, PitchFrame, SongView } from "@psalmstar/protocol";
import type { GameFeed, HostEventHandler } from "./types";

/**
 * Poengmotoren. `WasmSession` fra `crates/psalmstar-wasm/pkg` oppfyller dette grensesnittet
 * uten omveier. Feeden importerer ikke `pkg/` selv, så den kan typesjekkes og testes uten
 * at WASM er bygd (koordinatoren laster modulen og gir en fabrikk).
 */
export interface ScoringEngine {
  /** `HostEvent::SongLoaded` som JSON. */
  songLoadedJson(): string;
  /** `PitchFrame[]` som JSON. */
  pushFrames(framesJson: string): void;
  /** `HostEvent[]` som JSON for alle frames med `t <= songMs`. */
  tick(songMs: number): string;
  /** `HostEvent[]` som JSON, avsluttet med `Finished`. */
  finish(): string;
  setLatency(playerId: string, latencyMs: number): void;
  /** Forsinkelsen motoren har målt for spilleren (ms). */
  latencyOf?(playerId: string): number | undefined;
  /** Frigjør WASM-minnet. */
  free?(): void;
}

/** Hvor frames kommer fra: vertens mikrofon (strøm F) eller reléet (strøm G). */
export interface FrameSource {
  /** Kaller `onFrames` med en eller flere frames. Returnerer en funksjon som stopper levering. */
  subscribe(onFrames: (frames: readonly PitchFrame[]) => void): () => void;
}

/** Sangklokka (strøm F: lydutgangens tid). */
export interface SongClock {
  /** Sangtid i ms nå. */
  songMs(): number;
  /** Sann når lyden har spilt ferdig. Sangen regnes som slutt ved det som kommer først av dette og `SongView.durationMs`. */
  hasEnded?(): boolean;
}

export interface WebFeedOptions {
  /** Lager en ny motor per runde (får ny sang, spillere og vanskelighetsgrad av koordinatoren). */
  createEngine: () => ScoringEngine;
  frames: FrameSource;
  clock: SongClock;
  /** Tid mellom hver tikk i ms (standard 1000/60). */
  tickMs?: number;
  /**
   * Hvor lenge feeden venter etter sangslutt før runden gjøres opp (standard 300 ms), så frames
   * fra mobiler med nettforsinkelse rekker fram og teller på siste note.
   */
  graceMs?: number;
  /** Målt forsinkelse per spiller når runden slutter eller avbrytes, så neste sang kan starte med den. */
  onLatency?: (playerId: string, latencyMs: number) => void;
  /** Hvor mye senere enn lydklokka skjermen skal tegne (ms), så bildet følger lyden i rommet. Poengene er upåvirket. */
  displayDelayMs?: () => number;
  /** Byttbar i tester. */
  setInterval?: (fn: () => void, ms: number) => () => void;
}

export interface WebFeed extends GameFeed {
  readonly kind: "web";
  /** Kjører én tikk nå (brukes av tidtakeren og av tester). */
  step(): void;
  readonly finished: boolean;
  setLatency(playerId: string, latencyMs: number): void;
}

const defaultInterval = (fn: () => void, ms: number) => {
  const id = setInterval(fn, ms);
  return () => clearInterval(id);
};

/**
 * Driver skjermen fra WASM-poengmotoren: frames inn, `HostEvent`-er ut, akkurat som `tauriFeed`
 * leverer dem. Selve skjermen vet ikke forskjellen. `subscribe` starter runden; avmelding
 * av siste lytter stopper den og frigjør motoren.
 */
export function createWebFeed(opts: WebFeedOptions): WebFeed {
  const tickMs = opts.tickMs ?? 1000 / 60;
  const graceMs = opts.graceMs ?? 300;
  const startTimer = opts.setInterval ?? defaultInterval;
  const handlers = new Set<HostEventHandler>();
  const onErrors = new Set<(e: unknown) => void>();
  let engine: ScoringEngine | null = null;
  let songLoaded: HostEvent | null = null;
  let durationMs = 0;
  let stopTimer: (() => void) | null = null;
  let stopFrames: (() => void) | null = null;
  let finished = false;
  /** Ms gått siden sangslutt ble oppdaget (`null` før slutt). Telles i tikker, ikke sangtid,
   * fordi sangklokka kan stå stille når lyden er ferdig. */
  let sinceEndMs: number | null = null;

  const emit = (events: readonly HostEvent[]) => {
    for (const e of events) for (const h of handlers) h(e);
  };

  const halt = () => {
    stopTimer?.();
    stopFrames?.();
    stopTimer = stopFrames = null;
  };

  /** Spør motoren. Svikter den, stopper runden og skjermen får beskjed, i stedet for å stå fast. */
  const ask = (call: () => string | void): HostEvent[] => {
    try {
      return JSON.parse(call() || "[]") as HostEvent[];
    } catch (e) {
      finished = true;
      halt();
      if (!onErrors.size) console.error(e);
      for (const f of onErrors) f(e);
      return [];
    }
  };

  const reportLatency = () => {
    if (songLoaded?.type !== "songLoaded") return;
    for (const { player } of songLoaded.lanes) {
      const ms = engine?.latencyOf?.(player.id);
      if (ms !== undefined) opts.onLatency?.(player.id, ms);
    }
  };

  const finish = () => {
    if (!engine || finished) return;
    finished = true;
    halt();
    const e = engine;
    const last = ask(() => e.finish());
    if (last.length) reportLatency();
    emit(last);
  };

  const step = () => {
    if (!engine || finished) return;
    const t = opts.clock.songMs();
    const delay = opts.displayDelayMs?.() ?? 0;
    emit([{ type: "tick", songMs: t - delay }]);
    const e = engine;
    emit(ask(() => e.tick(t)));
    if (finished) return;
    const ended = t >= durationMs || (opts.clock.hasEnded?.() ?? false);
    if (!ended) return;
    sinceEndMs = sinceEndMs === null ? 0 : sinceEndMs + tickMs;
    if (sinceEndMs >= graceMs + Math.max(0, delay)) finish();
  };

  const begin = () => {
    finished = false;
    sinceEndMs = null;
    engine = opts.createEngine();
    songLoaded = JSON.parse(engine.songLoadedJson()) as HostEvent;
    durationMs = songLoaded.type === "songLoaded" ? (songLoaded.song as SongView).durationMs : 0;
    const e = engine;
    stopFrames = opts.frames.subscribe((frames) => {
      if (frames.length > 0 && !finished) ask(() => e.pushFrames(JSON.stringify(frames)));
    });
    emit([songLoaded]);
    stopTimer = startTimer(step, tickMs);
  };

  const end = () => {
    halt();
    try {
      reportLatency();
      engine?.free?.();
    } catch (e) {
      console.error(e); // motoren har alt sviktet
    }
    engine = null;
    songLoaded = null;
  };

  return {
    kind: "web",
    get finished() {
      return finished;
    },
    subscribe(handler, onError) {
      handlers.add(handler);
      if (onError) onErrors.add(onError);
      if (handlers.size === 1) begin();
      else if (songLoaded) handler(songLoaded); // senere lyttere får se sangen fra starten av
      return () => {
        handlers.delete(handler);
        if (onError) onErrors.delete(onError);
        if (handlers.size === 0) end();
      };
    },
    step,
    setLatency(playerId, latencyMs) {
      engine?.setLatency(playerId, latencyMs);
    },
  };
}
