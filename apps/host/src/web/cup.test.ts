import { expect, it } from "vitest";
import { nextMatch, reportOf, type Cup, type Match } from "./cup";

const match = (over: Partial<Match> = {}): Match => ({
  id: { round: 0, index: 0 },
  a: { type: "player", playerId: "ada" },
  b: { type: "player", playerId: "bo" },
  resolved: false,
  winner: null,
  walkover: false,
  scoreA: null,
  scoreB: null,
  replays: 0,
  ...over,
});
const cup = (m: Match, next: Cup["view"]["next"]): Cup => ({
  entrants: [],
  view: { kinds: ["final"], next, champion: null, placements: [], tournament: { rounds: [[m]] } },
});

it("finner neste kamp, og gir poengene til riktig side uansett rekkefølge", () => {
  const m = match();
  expect(nextMatch(cup(m, m.id))?.ids).toEqual(["ada", "bo"]);
  expect(nextMatch(cup(m, null))).toBeNull();
  expect(nextMatch(null)).toBeNull();
  expect(reportOf(m, [{ playerId: "bo", score: 7 }, { playerId: "ada", score: 3 }])).toMatchObject({ scoreA: 3, scoreB: 7 });
});
