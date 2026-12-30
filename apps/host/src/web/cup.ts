// Turneringen: hvem som møter hvem, og hvem som går videre. Reglene ligger i Rust
// (`modes/tournament.rs`); her er bare typene, lagringen og oppslagene skjermen trenger.
import type { Player } from "@psalmstar/protocol";

export const MIN_ENTRANTS = 3;
export const MAX_ENTRANTS = 16;

export interface MatchId {
  round: number;
  index: number;
}
export type Slot = { type: "player"; playerId: string } | { type: "bye" } | { type: "pending" };
export interface Match {
  id: MatchId;
  a: Slot;
  b: Slot;
  resolved: boolean;
  winner: string | null;
  walkover: boolean;
  scoreA: number | null;
  scoreB: number | null;
  /** Hvor mange ganger kampen har endt likt. */
  replays: number;
}
export type RoundKind = "final" | "semiFinal" | "quarterFinal" | "roundOf16";
export interface CupView {
  kinds: RoundKind[];
  next: MatchId | null;
  champion: string | null;
  placements: { playerId: string; place: number }[];
  tournament: { rounds: Match[][] };
}
export type CupStep =
  | { type: "report"; id: MatchId; scoreA: number; scoreB: number }
  | { type: "lot"; id: MatchId }
  | { type: "withdraw"; playerId: string };

export type Entrant = Pick<Player, "id" | "name" | "avatar" | "color">;
export interface Cup {
  /** Navnene fra trekningen, så de som går hjem, fortsatt står i oppsettet. */
  entrants: readonly Entrant[];
  view: CupView;
}

const engine = async () => {
  const m = await import("./round");
  await m.loadScoring();
  return m;
};

export async function drawCup(players: readonly Player[], seed = Math.floor(Math.random() * 2 ** 31)): Promise<Cup> {
  const json = (await engine()).drawTournament(JSON.stringify(players.map((p) => p.id)), seed);
  return { entrants: players.map(({ id, name, avatar, color }) => ({ id, name, avatar, color })), view: JSON.parse(json) as CupView };
}

export async function stepCup(cup: Cup, step: CupStep): Promise<Cup> {
  const json = (await engine()).stepTournament(JSON.stringify(cup.view.tournament), JSON.stringify(step));
  return { ...cup, view: JSON.parse(json) as CupView };
}

export const matchOf = (cup: Cup, id: MatchId): Match => cup.view.tournament.rounds[id.round]![id.index]!;
export const slotId = (s: Slot): string | null => (s.type === "player" ? s.playerId : null);

/** Kampen som skal spilles nå, med de to som møtes. */
export function nextMatch(cup: Cup | null): { match: Match; ids: [string, string] } | null {
  if (!cup?.view.next) return null;
  const match = matchOf(cup, cup.view.next);
  const [a, b] = [slotId(match.a), slotId(match.b)];
  return a && b ? { match, ids: [a, b] } : null;
}

/** Resultatet av en kamp som steg i turneringen. */
export function reportOf(match: Match, results: readonly { playerId: string; score: number }[]): CupStep {
  const score = (s: Slot) => results.find((r) => r.playerId === slotId(s))?.score ?? 0;
  return { type: "report", id: match.id, scoreA: score(match.a), scoreB: score(match.b) };
}

const STORE = "psalmstar.turnering";

export function readCup(): Cup | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Cup | null;
    return c && Array.isArray(c.entrants) && Array.isArray(c.view?.tournament?.rounds) ? c : null;
  } catch {
    return null;
  }
}

export function saveCup(c: Cup | null): void {
  try {
    if (c) sessionStorage.setItem(STORE, JSON.stringify(c));
    else sessionStorage.removeItem(STORE);
  } catch {
    /* uten lagring varer turneringen til siden lastes på nytt */
  }
}
