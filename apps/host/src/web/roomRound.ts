// En runde der mobilene i rommet synger: gjør klar spillerne, sier fra til mobilene, og starter lyden.
import type { Difficulty, GameMode, HostEvent, Player, PlayerResult, RelayLeg, SingCue } from "@psalmstar/protocol";
import guide from "../../../../content/guide.nb.json";
import type { Roster } from "../room/roster";
import type { WebRound } from "./round";
import type { WebRequest } from "./roundSetup";
import { maxSingers } from "../screens/songs/singers";
import type { WebSong } from "./songs";

/** Stafett: hva mobilen til en sanger skal si ved sangtid `t`. */
export function cueAt(legs: readonly RelayLeg[], playerId: string, t: number): SingCue {
  const own = legs.filter((l) => l.playerId === playerId);
  if (own.some((l) => l.startMs <= t && t < l.endMs)) return "sing";
  return own.some((l) => l.noticeMs <= t && t < l.startMs) ? "ready" : "rest";
}

/** Plasseringen til hver spiller. Like poeng gir samme plass. Alene gir ingen plass. */
export function placesOf(results: readonly PlayerResult[]): Map<string, number | null> {
  return new Map(
    results.map((r) => [r.playerId, results.length < 2 ? null : 1 + results.filter((o) => o.score > r.score).length]),
  );
}

export interface RoomRoundOptions {
  song: WebSong;
  singers: readonly string[];
  difficulty: Difficulty;
  mode: GameMode;
  practice?: boolean;
  displayDelayMs?: () => number;
  onFinished?: (e: Extract<HostEvent, { type: "finished" }>, players: readonly Player[]) => void;
  melody?: boolean;
  onStalled?: (stalled: boolean) => void;
  /** Runden er forlatt. Da er det andre som styrer mobilene. */
  signal?: AbortSignal;
}

/** `ctx` må være laget i klikket som startet runden (Safari krever det for lyd). */
export async function startRoomRound(ctx: AudioContext, roster: Roster, o: RoomRoundOptions): Promise<WebRound> {
  const { song } = o;
  const players = roster.prepareSingers(o.singers, maxSingers(o.mode));
  const ids = players.map((p) => p.id);
  // Når linjene eller vinduet er felles, synger alle samme stemme.
  const shared = o.mode === "singAlong" || o.mode === "passTheMic";
  const singing = (cue: SingCue | null) =>
    ({ screen: "singing", songTitle: song.summary.title, singAlong: o.mode === "singAlong", cue }) as const;
  let legs: readonly RelayLeg[] = [];
  const cues = new Map<string, SingCue>();
  const req: WebRequest = {
    songDir: song.summary.dir,
    difficulty: o.difficulty,
    mode: o.mode,
    seed: Math.floor(Math.random() * 2 ** 31),
    players: players.map((p, i) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      latencyMs: p.latencyMs,
      trackIndex: shared ? 0 : i % song.summary.parts.length,
      input: { kind: "phone" },
    })),
  };
  try {
    const { startWebRound } = await import("./round");
    return await startWebRound(ctx, req, song, {
      phoneFrames: (cb) => roster.onFrames(cb),
      displayDelayMs: o.displayDelayMs,
      onStalled: o.onStalled,
      signal: o.signal,
      melody: o.melody,
      onLatency: (id, ms) => roster.setLatency(id, ms),
      onStarted: (startsInMs) => {
        for (const { player } of roster.players) {
          roster.setScreen(
            player.id,
            ids.includes(player.id)
              ? singing(cues.get(player.id) ?? null)
              : { screen: "waiting", message: guide.mobil.vent.andre },
          );
        }
        roster.arm(ids, startsInMs);
      },
      onEvent: (e) => {
        if (e.type === "songLoaded") {
          legs = e.legs;
          for (const l of legs) cues.set(l.playerId, cueAt(legs, l.playerId, 0));
        }
        if (e.type !== "tick") return;
        for (const [id, was] of cues) {
          const cue = cueAt(legs, id, e.songMs);
          if (cue === was) continue;
          cues.set(id, cue);
          roster.setScreen(id, singing(cue));
        }
      },
      onFinished: (e) => {
        if (o.practice) roster.allToLobby();
        else {
          // Bare de som synger mot hverandre, får en plass.
          const places = e.together === null ? placesOf(e.results) : new Map<string, number | null>();
          for (const r of e.results)
            roster.setScreen(r.playerId, { screen: "result", score: r.score, title: r.title, place: places.get(r.playerId) ?? null });
        }
        o.onFinished?.(e, players);
      },
    });
  } catch (e) {
    if (!o.signal?.aborted) roster.allToLobby();
    throw e;
  }
}
