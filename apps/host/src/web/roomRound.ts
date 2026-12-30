// En runde der mobilene i rommet synger: gjør klar spillerne, sier fra til mobilene, og starter lyden.
import type { Difficulty, PlayerResult } from "@psalmstar/protocol";
import guide from "../../../../content/guide.nb.json";
import type { Roster } from "../room/roster";
import type { WebRound } from "./round";
import type { WebRequest } from "./roundSetup";
import type { WebSong } from "./songs";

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
  practice?: boolean;
  displayDelayMs?: () => number;
  onFinished?: () => void;
}

/** `ctx` må være laget i klikket som startet runden (Safari krever det for lyd). */
export async function startRoomRound(ctx: AudioContext, roster: Roster, o: RoomRoundOptions): Promise<WebRound> {
  const { song } = o;
  const players = roster.prepareSingers(o.singers);
  const ids = players.map((p) => p.id);
  const req: WebRequest = {
    songDir: song.summary.dir,
    difficulty: o.difficulty,
    mode: "duel",
    players: players.map((p, i) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      latencyMs: p.latencyMs,
      trackIndex: i % song.summary.parts.length,
      input: { kind: "phone" },
    })),
  };
  try {
    const { startWebRound } = await import("./round");
    return await startWebRound(ctx, req, song, {
      phoneFrames: (cb) => roster.onFrames(cb),
      displayDelayMs: o.displayDelayMs,
      onLatency: (id, ms) => roster.setLatency(id, ms),
      onStarted: (startsInMs) => {
        for (const { player } of roster.players) {
          roster.setScreen(
            player.id,
            ids.includes(player.id)
              ? { screen: "singing", songTitle: song.summary.title, singAlong: false }
              : { screen: "waiting", message: guide.mobil.vent.andre },
          );
        }
        roster.arm(ids, startsInMs);
      },
      onFinished: (e) => {
        if (o.practice) roster.allToLobby();
        else {
          const places = placesOf(e.results);
          for (const r of e.results)
            roster.setScreen(r.playerId, { screen: "result", score: r.score, title: r.title, place: places.get(r.playerId) ?? null });
        }
        o.onFinished?.();
      },
    });
  } catch (e) {
    roster.allToLobby();
    throw e;
  }
}
