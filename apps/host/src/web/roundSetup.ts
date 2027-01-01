// Rene hjelpere for web-runden (testbare uten nettleser og WASM).
import type { Difficulty, Lane, PitchFrame } from "@psalmstar/protocol";
import type { InputChoice, PlayerSetup, StartRequest } from "../api";

/** Som `StartRequest` fra Tauri, men en spiller kan også synge i en mobil (over reléet). */
export type WebPlayer = Omit<PlayerSetup, "input"> & { input: InputChoice | { kind: "phone" } };
export type WebRequest = Omit<StartRequest, "players"> & {
  players: WebPlayer[];
  /** Stafett og party: avgjør hva som trekkes. */
  seed?: number;
  /** Party: to lag. */
  partyTeams?: boolean;
};

/** Samme oppsett som `game.rs` lager i Tauri: én bane per spiller. */
/** Alle synger på samme nivå, så poengene kan sammenlignes hele kvelden. */
export const LEVEL: Difficulty = "medium";

export function buildLanes(req: WebRequest): Lane[] {
  return req.players.map((p) => ({
    player: {
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      source:
        p.input.kind === "phone"
          ? { kind: "phone" }
          : p.input.kind === "host"
          ? { kind: "host", device: p.input.deviceId, channel: p.input.channel }
          : { kind: "host", device: "falsk-sanger", channel: 0 },
      latencyMs: p.latencyMs,
      connected: true,
    },
    trackIndex: p.trackIndex,
  }));
}

/** JSON til `WasmSession` (`RoundConfig` i `crates/psalmstar-wasm`). */
export function roundConfigJson(req: WebRequest): string {
  return JSON.stringify({ lanes: buildLanes(req), difficulty: req.difficulty, mode: req.mode, followLatency: true, seed: req.seed ?? 0, partyTeams: req.partyTeams ?? false });
}

/**
 * Leverer ferdig utregnede frames fra den falske sangeren i takt med sangklokka, som om de
 * kom fra en mikrofon. `due(t)` gir alle frames med `t` ≤ klokka som ikke er levert ennå.
 */
export function createFramePump(frames: readonly PitchFrame[]): { due(songMs: number): PitchFrame[] } {
  const sorted = [...frames].sort((a, b) => a.t - b.t);
  let i = 0;
  return {
    due(songMs) {
      const out: PitchFrame[] = [];
      while (i < sorted.length && sorted[i]!.t <= songMs) out.push(sorted[i++]!);
      return out;
    },
  };
}

/**
 * Frames fra mobiler er stemplet med vertens løpende klokke. Her blir de til sangtid. Frames fra før
 * sangen startet, og frames mens klokka står, tas bort.
 */
export function toSongTime(
  frames: readonly PitchFrame[],
  clock: { songMsAtPerf(perfMs: number): number | null },
): PitchFrame[] {
  return frames.flatMap((f) => {
    const t = clock.songMsAtPerf(f.t);
    return t === null || t < 0 ? [] : [{ ...f, t }];
  });
}

/** Enhetene som skal åpnes: én mikrofon per enhets-id, uansett hvor mange spillere som deler den. */
export function micDevices(req: WebRequest): string[] {
  const ids = req.players.flatMap((p) => (p.input.kind === "host" ? [p.input.deviceId] : []));
  return [...new Set(ids)];
}

/** Enhets-id-en som betyr «nettleserens standardmikrofon». */
export const DEFAULT_MIC = "default";
