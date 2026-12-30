// Kvelden samlet: toppliste, lag og hva som er sunget. Lever bare i denne fanen, og sendes aldri noe sted.
// Poengene kommer ferdige fra Rust; her legges de bare sammen.
import type { GameMode, Player, PlayerResult } from "@psalmstar/protocol";

export type TeamId = 0 | 1;

export interface EveningSinger {
  id: string;
  name: string;
  avatar: string;
  color: string;
  points: number;
  songs: number;
}

export interface Evening {
  /** Alle som har sunget, også de som er gått hjem. */
  singers: readonly EveningSinger[];
  /** Sangene som er sunget. */
  sung: readonly string[];
  teams: readonly [TeamTotal, TeamTotal];
  teamOf: Readonly<Record<string, TeamId>>;
}

export interface TeamTotal {
  points: number;
  songs: number;
}

const NO_POINTS: TeamTotal = { points: 0, songs: 0 };
export const NEW_EVENING: Evening = { singers: [], sung: [], teams: [NO_POINTS, NO_POINTS], teamOf: {} };

export interface FinishedRound {
  songId: string;
  mode: GameMode;
  players: readonly Player[];
  results: readonly PlayerResult[];
  together: number | null;
  /** Laget som sang (`mode` er «teams»). */
  team: TeamId;
}

/** Legger en ferdig salme til kvelden: alle poeng sammen. */
export function addRound(e: Evening, r: FinishedRound): Evening {
  const singers = [...e.singers];
  for (const { playerId, score } of r.results) {
    const p = r.players.find((q) => q.id === playerId);
    if (!p) continue;
    const i = singers.findIndex((s) => s.id === playerId);
    const was = singers[i];
    const now = {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      points: (was?.points ?? 0) + score,
      songs: (was?.songs ?? 0) + 1,
    };
    if (was) singers[i] = now;
    else singers.push(now);
  }
  const add = (t: TeamTotal, id: TeamId): TeamTotal =>
    r.mode === "teams" && r.team === id ? { points: t.points + (r.together ?? 0), songs: t.songs + 1 } : t;
  return {
    ...e,
    singers,
    sung: e.sung.includes(r.songId) ? e.sung : [...e.sung, r.songId],
    teams: [add(e.teams[0], 0), add(e.teams[1], 1)],
  };
}

export type Standing = EveningSinger & { place: number };

/** Toppliste. Like poeng gir samme plass. */
export function standings(e: Evening): Standing[] {
  return [...e.singers]
    .sort((a, b) => b.points - a.points)
    .map((s) => ({ ...s, place: 1 + e.singers.filter((o) => o.points > s.points).length }));
}

/** Hvor mange sanger hver har sunget, så turen går på omgang. */
export const turnsOf = (e: Evening): Map<string, number> => new Map(e.singers.map((s) => [s.id, s.songs]));

/** De som ikke har lag, havner på det minste av lagene som er her. */
export function assignTeams(e: Evening, here: readonly string[]): Evening {
  const missing = here.filter((id) => !(id in e.teamOf));
  if (!missing.length) return e;
  const teamOf = { ...e.teamOf };
  for (const id of missing) {
    const size = (t: TeamId) => here.filter((x) => teamOf[x] === t).length;
    teamOf[id] = size(1) < size(0) ? 1 : 0;
  }
  return { ...e, teamOf };
}

/** Trekker lagene på nytt. */
export function shuffleTeams(e: Evening, here: readonly string[], random = Math.random): Evening {
  const order = here.map((id) => [random(), id] as const).sort((a, b) => a[0] - b[0]);
  return { ...e, teamOf: { ...e.teamOf, ...Object.fromEntries(order.map(([, id], i) => [id, (i % 2) as TeamId])) } };
}

export const moveToOtherTeam = (e: Evening, id: string): Evening => ({ ...e, teamOf: { ...e.teamOf, [id]: e.teamOf[id] === 0 ? 1 : 0 } });

/** Laget som har sunget færrest salmer, står for tur, hvis noen fra det er her. */
export function teamTurn(e: Evening, here: readonly string[]): TeamId {
  const first: TeamId = e.teams[1].songs < e.teams[0].songs ? 1 : 0;
  return here.some((id) => e.teamOf[id] === first) ? first : first === 0 ? 1 : 0;
}

// ---------- Lagring, så en omlasting ikke sletter kvelden ----------

const STORE = "psalmstar.kveld";

export function readEvening(): Evening {
  try {
    const e = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Evening | null;
    return e && Array.isArray(e.singers) && Array.isArray(e.sung) && e.teams?.length === 2 && e.teamOf ? e : NEW_EVENING;
  } catch {
    return NEW_EVENING;
  }
}

export function saveEvening(e: Evening): void {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(e));
  } catch {
    /* uten lagring varer kvelden til siden lastes på nytt */
  }
}
