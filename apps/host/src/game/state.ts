// Spilltilstand på skjermen, bygget bare av HostEvent-er. Skjermen regner ingen poeng selv:
// `score`, `combo` og rangeringer kommer ferdige fra Rust.
import { SEEK_THRESHOLD_MS } from "./clock";
import type { GameMode, HostEvent, LineRating, LineView, PartyPlan, PartyTurn, Player, PlayerResult, RelayLeg, SongView } from "@psalmstar/protocol";

export interface PitchPoint {
  t: number;
  midi: number | null;
  hit: boolean;
}

/** Et sammenhengende tidsrom der spilleren traff tonen. */
export interface HitSpan {
  start: number;
  end: number;
}

export interface RatingPopup {
  lineIndex: number;
  rating: LineRating;
  /** Sangtid da rangeringen kom. */
  atMs: number;
}

export interface PlayerState {
  player: Player;
  trackIndex: number;
  score: number;
  combo: number;
  trail: PitchPoint[];
  hits: HitSpan[];
  ratings: Map<number, LineRating>;
  popup: RatingPopup | null;
}

export type GamePhase = "idle" | "playing" | "finished";

export interface GameState {
  phase: GamePhase;
  song: SongView | null;
  players: PlayerState[];
  byId: Map<string, PlayerState>;
  results: PlayerResult[] | null;
  mode: GameMode;
  /** Stafett: hvem som har hvilke linjer. */
  legs: readonly RelayLeg[];
  party: PartyPlan | null;
  /** Party: poengene til lagene. */
  teamScores: readonly number[];
  /** Poengene sangerne fikk sammen (felles vindu og lag). */
  together: number | null;
  /** Siste kommentatorhendelse (tegnes først i bølge 2). */
  commentary: { event: string; atMs: number } | null;
  songMs: number;
  /** Økes for hver `songLoaded`, så scenen vet når den må bygges på nytt. */
  songSerial: number;
}

/** Hvor lenge vi husker tonekurve og treff bakover i tid. Mer enn det som kan være synlig. */
export const KEEP_MS = 9000;
/** Lengden på én tonehøyderamme fra lydmotoren. */
export const FRAME_MS = 20;
/** Største hull mellom to trefframmer som fortsatt regnes som samme treff. */
const HIT_GAP_MS = 45;

export function createGameState(): GameState {
  return {
    phase: "idle",
    song: null,
    players: [],
    byId: new Map(),
    results: null,
    mode: "duel",
    legs: [],
    party: null,
    teamScores: [],
    together: null,
    commentary: null,
    songMs: 0,
    songSerial: 0,
  };
}

/** Utvider (eller starter) et treffspenn med en ramme som traff. */
export function addHit(spans: HitSpan[], t: number, frameMs = FRAME_MS, gapMs = HIT_GAP_MS): void {
  const start = t - frameMs / 2;
  const end = t + frameMs / 2;
  const last = spans[spans.length - 1];
  if (last && start - last.end <= gapMs && end >= last.start) {
    last.end = Math.max(last.end, end);
    last.start = Math.min(last.start, start);
  } else {
    spans.push({ start, end });
  }
}

/** Fjerner alt som er eldre enn `cutoff`. */
export function pruneBefore(player: Pick<PlayerState, "trail" | "hits">, cutoff: number): void {
  let i = 0;
  while (i < player.trail.length && player.trail[i]!.t < cutoff) i++;
  if (i > 0) player.trail.splice(0, i);
  let j = 0;
  while (j < player.hits.length && player.hits[j]!.end < cutoff) j++;
  if (j > 0) player.hits.splice(0, j);
}

/** Fjerner alt som ligger etter `t` (etter søk bakover), slik at kurve og treffspenn forblir sortert. */
function dropAfter(state: GameState, t: number): void {
  for (const p of state.players) {
    while (p.trail.length && p.trail[p.trail.length - 1]!.t > t) p.trail.pop();
    while (p.hits.length && p.hits[p.hits.length - 1]!.start > t) p.hits.pop();
    const last = p.hits[p.hits.length - 1];
    if (last && last.end > t) last.end = t;
    if (p.popup && p.popup.atMs > t) p.popup = null;
  }
}

/**
 * Bruker en hendelse på tilstanden (muterer `state` for å unngå allokering 50+ ganger i sekundet).
 * `nowSongMs` er skjermens egen sangtid, til å tidsstemple rangeringsbobler.
 */
export function applyEvent(state: GameState, event: HostEvent, nowSongMs = state.songMs): void {
  switch (event.type) {
    case "songLoaded": {
      state.phase = "playing";
      state.song = event.song;
      state.results = null;
      state.mode = event.mode;
      state.legs = event.legs;
      state.party = event.party;
      state.teamScores = (event.party?.teams ?? []).map(() => 0);
      state.together = null;
      state.commentary = null;
      state.songMs = 0;
      state.songSerial++;
      state.players = event.lanes.map((lane) => ({
        player: lane.player,
        trackIndex: lane.trackIndex,
        score: 0,
        combo: 0,
        trail: [],
        hits: [],
        ratings: new Map(),
        popup: null,
      }));
      state.byId = new Map(state.players.map((p) => [p.player.id, p]));
      return;
    }
    case "tick": {
      if (event.songMs < state.songMs - SEEK_THRESHOLD_MS) dropAfter(state, event.songMs);
      state.songMs = event.songMs;
      for (const p of state.players) pruneBefore(p, event.songMs - KEEP_MS);
      return;
    }
    case "pitch": {
      const p = state.byId.get(event.playerId);
      if (!p) return;
      // Pitch kan komme før første Tick etter et søk bakover: oppdag hoppet her også.
      const prev = p.trail[p.trail.length - 1];
      if (prev && event.songMs < prev.t - SEEK_THRESHOLD_MS) {
        dropAfter(state, event.songMs);
        state.songMs = event.songMs;
      }
      p.trail.push({ t: event.songMs, midi: event.midi, hit: event.hit });
      if (event.hit && event.midi !== null) addHit(p.hits, event.songMs);
      return;
    }
    case "score": {
      const p = state.byId.get(event.playerId);
      if (!p) return;
      p.score = event.score;
      p.combo = event.combo;
      return;
    }
    case "teamScores": {
      state.teamScores = event.scores;
      return;
    }
    case "lineRated": {
      const p = state.byId.get(event.playerId);
      if (!p) return;
      p.ratings.set(event.lineIndex, event.rating);
      p.popup = { lineIndex: event.lineIndex, rating: event.rating, atMs: nowSongMs };
      return;
    }
    case "commentary": {
      state.commentary = { event: event.event, atMs: nowSongMs };
      return;
    }
    case "finished": {
      state.phase = "finished";
      state.results = event.results;
      state.together = event.together;
      return;
    }
  }
}

/** Ett strekk om gangen vises i stafett: det siste som har startet, eller det første før sangen er i gang. */
export function legIndexAt(legs: readonly RelayLeg[], songMs: number): number {
  let i = 0;
  while (i + 1 < legs.length && legs[i + 1]!.startMs <= songMs) i++;
  return i;
}

/** Bolken det synges i nå. */
export const turnAt = (plan: PartyPlan | null, t: number): PartyTurn | undefined => plan?.turns.find((x) => x.startMs <= t && t <= x.endMs);

/** Bolken som skal stå på skjermen: den som er varslet sist. */
export const shownTurn = (plan: PartyPlan | null, t: number): PartyTurn | undefined => plan?.turns.filter((x) => x.noticeMs <= t).at(-1);

/** Står denne spilleren over akkurat nå? */
export function restsAt(plan: PartyPlan | null, playerId: string, t: number): boolean {
  const parts = turnAt(plan, t)?.parts;
  const now = parts?.filter((x) => x.startMs <= t).at(-1);
  return !!now && !now.playerIds.includes(playerId);
}

/** Kommer det så mye stillhet før en linje, trenger sangerne en nedtelling. */
const LONG_REST_MS = 3500;

/** Når noen skal begynne å synge etter forspillet eller et mellomspill. */
export function entries(lines: readonly LineView[]): number[] {
  let end = -Infinity;
  return lines.flatMap(({ notes }) => {
    if (!notes.length) return [];
    const start = notes[0]!.startMs;
    const rest = start - end;
    end = Math.max(...notes.map((n) => n.endMs));
    return rest >= LONG_REST_MS ? [start] : [];
  });
}

/** Linjene som har hver sin rute i fellesvinduet: de det går an å få poeng for. */
export const paneLines = (lines: readonly LineView[]): number[] =>
  lines.flatMap((l, i) => (l.notes.some((n) => n.kind !== "freestyle") ? [i] : []));

/** Ruta tennes når linja ble minst «Bra». */
export const lightsPane = (r: LineRating | undefined): boolean => r === "good" || r === "great" || r === "perfect";
