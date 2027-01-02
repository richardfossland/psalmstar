// En runde der mobilene i rommet synger: gjør klar spillerne, sier fra til mobilene, og starter lyden.
import type { Difficulty, GameMode, HostEvent, PartyPlan, Player, PlayerResult, RelayLeg, SingCue } from "@psalmstar/protocol";
import guide from "../../../../content/guide.nb.json";
import type { Roster } from "../room/roster";
import type { WebRound } from "./round";
import type { WebRequest } from "./roundSetup";
import { partyCue } from "./party";
import { maxSingers } from "../screens/songs/singers";
import { singableLines } from "./medley";
import type { WebSong } from "./songs";

/** Stafett: hva mobilen til en sanger skal si ved sangtid `t`. */
export function cueAt(legs: readonly RelayLeg[], playerId: string, t: number): SingCue {
  const own = legs.filter((l) => l.playerId === playerId);
  if (own.some((l) => l.startMs <= t && t < l.endMs)) return "sing";
  return own.some((l) => l.noticeMs <= t && t < l.startMs) ? "ready" : "rest";
}

interface Say {
  cue: SingCue | null;
  message: string | null;
}

/** Mobiler som kom til mens det synges, står i lobbyen. De skal få vite at andre synger. */
export const latecomers = (players: Roster["players"], singing: readonly string[]): string[] =>
  players.filter((p) => p.player.connected && p.screen.screen === "lobby" && !singing.includes(p.player.id)).map((p) => p.player.id);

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
  /** Party: to lag i stedet for hver for seg. */
  partyTeams?: boolean;
  practice?: boolean;
  displayDelayMs?: () => number;
  onFinished?: (e: Extract<HostEvent, { type: "finished" }>, players: readonly Player[], party: PartyPlan | null) => void;
  melody?: boolean;
  onStalled?: (stalled: boolean) => void;
  /** Runden er forlatt. Da er det andre som styrer mobilene. */
  signal?: AbortSignal;
}

/** `ctx` må være laget i klikket som startet runden (Safari krever det for lyd). */
export async function startRoomRound(ctx: AudioContext, roster: Roster, o: RoomRoundOptions): Promise<WebRound> {
  const { song } = o;
  const players = roster.prepareSingers(o.singers, maxSingers(o.mode, o.partyTeams, singableLines(song.txt)));
  const ids = players.map((p) => p.id);
  // Når linjene eller vinduet er felles, synger alle samme stemme.
  const shared = o.mode === "singAlong" || o.mode === "passTheMic" || o.mode === "party";
  const singing = ({ cue, message }: Say) =>
    ({ screen: "singing", songTitle: song.summary.title, singAlong: o.mode === "singAlong", cue, message }) as const;
  let legs: readonly RelayLeg[] = [];
  let party: PartyPlan | null = null;
  let done = false;
  const others = { screen: "waiting", message: guide.mobil.vent.andre } as const;
  /** Det mobilene viser nå, når det skifter underveis. */
  const said = new Map<string, Say>();
  const sayAt = (id: string, t: number): Say => (party ? partyCue(party, id, t) : { cue: cueAt(legs, id, t), message: null });
  const req: WebRequest = {
    songDir: song.summary.dir,
    difficulty: o.difficulty,
    mode: o.mode,
    partyTeams: o.partyTeams,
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
              ? singing(said.get(player.id) ?? { cue: null, message: null })
              : others,
          );
        }
        roster.arm(ids, startsInMs);
      },
      onEvent: (e) => {
        if (e.type === "songLoaded") {
          legs = e.legs;
          party = e.party;
          for (const id of party ? ids : legs.map((l) => l.playerId)) said.set(id, sayAt(id, 0));
        }
        if (e.type !== "tick" || done) return;
        for (const id of latecomers(roster.players, ids)) roster.setScreen(id, others);
        for (const [id, was] of said) {
          const now = sayAt(id, e.songMs);
          if (now.cue === was.cue && now.message === was.message) continue;
          said.set(id, now);
          roster.setScreen(id, singing(now));
        }
      },
      onFinished: (e) => {
        done = true;
        // Publikum venter ikke på noen lenger.
        for (const { player, screen } of roster.players)
          if (screen.screen === "waiting" && screen.message === others.message) roster.setScreen(player.id, { screen: "lobby" });
        if (o.practice) roster.allToLobby();
        else {
          // Bare de som synger mot hverandre, får en plass.
          const places = e.together === null && !party?.teams.length ? placesOf(e.results) : new Map<string, number | null>();
          for (const r of e.results)
            roster.setScreen(r.playerId, { screen: "result", score: r.score, title: r.title, place: places.get(r.playerId) ?? null });
        }
        o.onFinished?.(e, players, party);
      },
    });
  } catch (e) {
    if (!o.signal?.aborted) roster.allToLobby();
    throw e;
  }
}
