import type { Difficulty, GameMode } from "@salmestar/protocol";
import { WINDOWS } from "@salmestar/glass";
import type { InputChoice, PlayerSetup, SongSummary, StartRequest } from "../../api";

export const MAX_PLAYERS = 4;

export interface PlayerDraft {
  id: string;
  name: string;
  color: string;
  avatar: string;
  trackIndex: number;
  input: InputChoice;
}

export function defaultPlayer(index: number): PlayerDraft {
  return {
    id: `p${index + 1}-${Date.now().toString(36)}`,
    name: `Spiller ${index + 1}`,
    color: WINDOWS[index % WINDOWS.length]!.color,
    avatar: WINDOWS[index % WINDOWS.length]!.id,
    trackIndex: index % 2,
    input: { kind: "fake", accuracy: 1, octaveShift: 0 },
  };
}

/** Lager forespørselen til `game_start`. Stemmevalg brukes bare på duett og ikke i allsang. */
export function buildRequest(
  song: SongSummary,
  players: PlayerDraft[],
  difficulty: Difficulty,
  mode: GameMode,
  /** Restforsinkelse for vertens mikrofon før kalibrering (se `StartBackend.hostLatencyMs`). */
  hostLatencyMs = 30,
): StartRequest {
  const duet = song.parts.length > 1 && mode !== "singAlong";
  return {
    songDir: song.dir,
    difficulty,
    mode,
    players: players.map(
      (p, i): PlayerSetup => ({
        id: p.id,
        name: p.name.trim() || `Spiller ${i + 1}`,
        color: p.color,
        avatar: p.avatar,
        trackIndex: duet ? Math.min(p.trackIndex, song.parts.length - 1) : 0,
        latencyMs: p.input.kind === "host" ? hostLatencyMs : 0,
        input: p.input,
      }),
    ),
  };
}
