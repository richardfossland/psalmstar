// Kvelden samlet: toppliste, lag og hva som er sunget. Lagres bare i denne nettleseren (se `kept.ts`), og
// sendes aldri noe sted.
// Poengene kommer ferdige fra Rust; her legges de bare sammen.
import type { GameMode, PhoneScreen, Player, PlayerResult } from "@psalmstar/protocol";
import { keep, kept } from "./kept";

export type TeamId = 0 | 1;

export interface EveningSinger {
  id: string;
  name: string;
  avatar: string;
  color: string;
  points: number;
  songs: number;
  /** Beste og dårligste enkeltsalme. */
  best?: number;
  worst?: number;
}

export type QuizPlayer = Pick<EveningSinger, "id" | "name" | "avatar" | "color">;

export interface Evening {
  /** Riktige svar i «Bibel eller kjøleskapsmagnet?». Gir egen pris og litt bonus på topplista. */
  quiz?: readonly (QuizPlayer & { right: number })[];
  /** Hvor mange ganger hver har vunnet avstemningen i party. Gir også litt bonus. */
  votes?: readonly (QuizPlayer & { right: number })[];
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
  /** Flere enn én i et potpurri. */
  songIds: readonly string[];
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
      best: Math.max(was?.best ?? score, score),
      worst: Math.min(was?.worst ?? score, score),
    };
    if (was) singers[i] = now;
    else singers.push(now);
  }
  const add = (t: TeamTotal, id: TeamId): TeamTotal =>
    r.mode === "teams" && r.team === id ? { points: t.points + (r.together ?? 0), songs: t.songs + 1 } : t;
  return {
    ...e,
    singers,
    sung: [...new Set([...e.sung, ...r.songIds])],
    teams: [add(e.teams[0], 0), add(e.teams[1], 1)],
  };
}

/** Tar den siste salmen ut igjen. Quizen og avstemningene etter den står. */
export const undoRound = (now: Evening, { singers, sung, teams }: Evening): Evening => ({ ...now, singers, sung, teams });

/** Omkamp i turneringen: den nye salmen erstatter den forrige, så poengene ikke telles to ganger. */
export const redoRound = (now: Evening, before: Evening, r: FinishedRound): Evening => addRound(undoRound(now, before), r);

/** Så mye gir et riktig svar på topplista. Litt, for en god salme gir flere tusen. */
export const QUIZ_BONUS = 250;

/** Teller riktige svar i quizen. Sangpoengene røres ikke; bonusen legges til i `standings`. */
export const addQuiz = (e: Evening, right: readonly QuizPlayer[]): Evening => ({ ...e, quiz: count(e.quiz, right) });
/** Vinnerne av en avstemning i party. */
export const addVote = (e: Evening, winners: readonly QuizPlayer[]): Evening => ({ ...e, votes: count(e.votes, winners) });

function count(was: Evening["quiz"] = [], right: readonly QuizPlayer[]): NonNullable<Evening["quiz"]> {
  const quiz = [...was];
  for (const { id, name, avatar, color } of right) {
    const i = quiz.findIndex((q) => q.id === id);
    const now = { id, name, avatar, color, right: (quiz[i]?.right ?? 0) + 1 };
    if (i < 0) quiz.push(now);
    else quiz[i] = now;
  }
  return quiz;
}

export type AwardId = "skriftlaerd" | "roykmaskin" | "halleluja" | "bom" | "berg";
export interface Award {
  id: AwardId;
  winners: readonly QuizPlayer[];
  n: number;
}
/** Er flere enn dette like gode, er det ingen pris å gi. */
const MAX_SHARED = 2;
const MAX_AWARDS = 4;

/** Tulleprisene på slutten av kvelden. */
export function awards(e: Evening): Award[] {
  const out: Award[] = [];
  const give = <T extends QuizPlayer>(id: AwardId, from: readonly T[], value: (x: T) => number, least: number, sign = 1) => {
    const top = Math.max(...from.map((x) => sign * value(x)));
    const winners = from.filter((x) => sign * value(x) === top);
    if (!winners.length || winners.length > MAX_SHARED || sign * top < least) return;
    // Alle som var med, vant ikke noe.
    if (id !== "skriftlaerd" && winners.length === from.length) return;
    out.push({ id, winners, n: sign * top });
  };
  const many = e.singers.filter((s) => s.songs > 1);
  give("skriftlaerd", e.quiz ?? [], (q) => q.right, 1);
  give("halleluja", e.singers, (s) => s.best ?? 0, 1);
  give("roykmaskin", e.singers, (s) => s.songs, 2);
  if (many.length) {
    const jump = (s: EveningSinger) => (s.best ?? 0) - (s.worst ?? 0);
    const top = Math.max(...many.map(jump));
    const winners = many.filter((s) => jump(s) === top);
    if (top >= 500 && winners.length === 1) out.push({ id: "berg", winners, n: top });
  }
  give("bom", e.singers, (s) => s.worst ?? 0, 0, -1);
  return out.slice(0, MAX_AWARDS);
}

export type Standing = EveningSinger & { place: number };

/** Toppliste: sangpoeng og bonus fra quizen og avstemningene. Like poeng gir samme plass. */
export function standings(e: Evening): Standing[] {
  const quiz = e.quiz ?? [];
  const right = (from: Evening["quiz"], id: string) => from?.find((q) => q.id === id)?.right ?? 0;
  const bonus = (id: string) => (right(quiz, id) + right(e.votes, id)) * QUIZ_BONUS;
  const all: EveningSinger[] = [
    ...e.singers.map((s) => ({ ...s, points: s.points + bonus(s.id) })),
    ...quiz.filter((q) => !e.singers.some((s) => s.id === q.id)).map(({ id, name, avatar, color }) => ({ id, name, avatar, color, points: bonus(id), songs: 0 })),
  ];
  return all.sort((a, b) => b.points - a.points).map((s) => ({ ...s, place: 1 + all.filter((o) => o.points > s.points).length }));
}

/** Avslutningen på mobilene: hver sin samlede poengsum. Sang alle sammen, er det ingen plasser. */
export function finaleScreens(e: Evening, title: string): [string, PhoneScreen][] {
  const rows = standings(e);
  const equal = rows.every((s) => s.place === 1);
  return rows.map((s) => [s.id, { screen: "result", score: s.points, title, place: equal ? null : s.place }]);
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

// ---------- Lagring, så en omlasting eller en lukket fane ikke sletter kvelden ----------

const STORE = "psalmstar.kveld" as const;

export function readEvening(): Evening {
  try {
    const e = JSON.parse(kept(STORE) ?? "null") as Evening | null;
    return e && Array.isArray(e.singers) && Array.isArray(e.sung) && e.teams?.length === 2 && e.teamOf ? e : NEW_EVENING;
  } catch {
    return NEW_EVENING;
  }
}

export function saveEvening(e: Evening): void {
  keep(STORE, JSON.stringify(e));
}
