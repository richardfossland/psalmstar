import type { GameMode, Player } from "@psalmstar/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import { addQuiz, addRound, assignTeams, awards, finaleScreens, moveToOtherTeam, NEW_EVENING, readEvening, redoRound, saveEvening, shuffleTeams, standings, teamTurn, turnsOf, undoRound, type Evening, type TeamId } from "./evening";

const player = (id: string): Player => ({ id, name: id.toUpperCase(), color: "#fff", avatar: "fisk", source: { kind: "phone" }, latencyMs: 0, connected: true });
const sing = (e: Evening, scores: Record<string, number>, o: { mode?: GameMode; team?: TeamId; together?: number; songIds?: string[] } = {}) =>
  addRound(e, {
    songIds: o.songIds ?? ["s"],
    mode: o.mode ?? "duel",
    team: o.team ?? 0,
    together: o.together ?? null,
    players: Object.keys(scores).map(player),
    results: Object.entries(scores).map(([playerId, score]) => ({ playerId, score, title: "" })),
  });

describe("toppliste", () => {
  it("legger alle poeng sammen, og like poeng gir samme plass", () => {
    let e = sing(NEW_EVENING, { a: 5000, b: 7000 });
    e = sing(e, { a: 4000, c: 9000 }, { songIds: ["t"] });
    expect(standings(e).map((s) => [s.id, s.points, s.songs, s.place])).toEqual([
      ["a", 9000, 2, 1],
      ["c", 9000, 1, 1],
      ["b", 7000, 1, 3],
    ]);
    expect(e.sung).toEqual(["s", "t"]);
    expect(turnsOf(e).get("a")).toBe(2);
  });
  it("samme salme to ganger gir poeng begge ganger, men står én gang som sunget", () => {
    const e = sing(sing(NEW_EVENING, { a: 10 }), { a: 20 });
    expect(standings(e)[0]!.points).toBe(30);
    expect(e.sung).toEqual(["s"]);
  });
  it("lagpoeng samles bare i lagspill", () => {
    let e = sing(NEW_EVENING, { a: 100, b: 300 }, { mode: "teams", team: 0, together: 200 });
    e = sing(e, { c: 500 }, { mode: "teams", team: 1, together: 500 });
    e = sing(e, { a: 900 }, { mode: "singAlong", together: 900 });
    expect(e.teams).toEqual([
      { points: 200, songs: 1 },
      { points: 500, songs: 1 },
    ]);
  });
});

describe("lag", () => {
  it("fordeler jevnt, lar de som har lag være, og setter nye på det minste", () => {
    const e = assignTeams(NEW_EVENING, ["a", "b", "c"]);
    expect(e.teamOf).toEqual({ a: 0, b: 1, c: 0 });
    expect(assignTeams(e, ["a", "c", "d"]).teamOf.d).toBe(1);
    expect(assignTeams(e, ["a", "b"])).toBe(e);
    expect(moveToOtherTeam(e, "a").teamOf.a).toBe(1);
  });
  it("trekning gir like store lag", () => {
    const here = ["a", "b", "c", "d", "e"];
    const of = shuffleTeams(NEW_EVENING, here).teamOf;
    expect(here.filter((id) => of[id] === 0)).toHaveLength(3);
  });
  it("lagene synger annenhver gang, men et lag uten folk hoppes over", () => {
    let e = assignTeams(NEW_EVENING, ["a", "b"]);
    expect(teamTurn(e, ["a", "b"])).toBe(0);
    e = sing(e, { a: 1 }, { mode: "teams", team: 0, together: 1 });
    expect(teamTurn(e, ["a", "b"])).toBe(1);
    expect(teamTurn(e, ["a"])).toBe(0);
  });
});

describe("lagring", () => {
  beforeAll(() => {
    const m = new Map<string, string>();
    Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) } });
  });
  it("overlever en omlasting, og tåler ødelagt lagring", () => {
    const e = sing(NEW_EVENING, { a: 5 });
    saveEvening(e);
    expect(readEvening()).toEqual(e);
    sessionStorage.setItem("psalmstar.kveld", "{");
    expect(readEvening()).toEqual(NEW_EVENING);
  });
});

describe("tullepriser", () => {
  it("går til den det gjelder, og quizen gir litt bonus på topplista", () => {
    let e = sing(NEW_EVENING, { a: 9000, b: 300, c: 4000 });
    e = sing(e, { a: 2000 }, { songIds: ["t"] });
    e = addQuiz(addQuiz(e, [player("c")]), [player("c"), player("b")]);
    expect(standings(e).map((s) => s.points)).toEqual([11000, 4500, 550]);
    expect(awards(e).map((x) => [x.id, x.winners.map((w) => w.id).join(), x.n])).toEqual([
      ["skriftlaerd", "c", 2],
      ["halleluja", "a", 9000],
      ["roykmaskin", "a", 2],
      ["berg", "a", 7000],
    ]);
    const short = awards(sing(NEW_EVENING, { a: 9000, b: 300 }));
    expect(short.at(-1)).toMatchObject({ id: "bom", n: 300 });
  });
  it("har med dem som bare har svart på quizen, uten at de har sunget", () => {
    const e = addQuiz(sing(NEW_EVENING, { a: 100 }), [player("b")]);
    expect(standings(e).map((s) => [s.id, s.points, s.songs, s.place])).toEqual([["b", 250, 0, 1], ["a", 100, 1, 2]]);
    expect(turnsOf(e).has("b")).toBe(false);
  });
  it("deler ikke ut noe når alle er like gode, eller ingen har sunget", () => {
    expect(awards(NEW_EVENING)).toEqual([]);
    expect(awards(sing(NEW_EVENING, { a: 500, b: 500, c: 500 }))).toEqual([]);
  });
});

it("omkampen erstatter salmen i kvelden, og beholder quizen", () => {
  const before = sing(NEW_EVENING, { a: 100 });
  const now = addQuiz(sing(before, { a: 900, b: 100 }), [player("b")]);
  const again = redoRound(now, before, { songIds: ["s"], mode: "duel", team: 0, together: null, players: [player("a"), player("b")], results: [{ playerId: "a", score: 10, title: "" }, { playerId: "b", score: 20, title: "" }] });
  expect(again.singers.map((s) => [s.id, s.points, s.songs])).toEqual([["a", 110, 2], ["b", 20, 1]]);
  expect(again.quiz).toEqual(now.quiz);
});

it("mobilene i avslutningen får poengene med det som er talt opp", () => {
  const e = sing(NEW_EVENING, { a: 100, b: 300 });
  expect(finaleScreens(e, "t")[0]).toEqual(["b", { screen: "result", score: 300, title: "t", place: 1 }]);
  expect(finaleScreens(addQuiz(e, [player("a")]), "t")[0]![1]).toMatchObject({ score: 350, place: 1 });
});

describe("omkamp som avbrytes", () => {
  it("tar poengene fra kampen ut igjen, men beholder quizen", () => {
    const before = sing(NEW_EVENING, { c: 1000 });
    const after = addQuiz(sing(before, { a: 5000, b: 7000 }, { songIds: ["t"] }), [{ id: "a", name: "A", avatar: "fisk", color: "#fff" }]);
    const undone = undoRound(after, before);
    expect(undone.singers).toEqual(before.singers);
    expect(undone.sung).toEqual(["s"]);
    expect(undone.quiz).toEqual(after.quiz);
    expect(turnsOf(sing(undone, { a: 1, b: 2 })).get("a")).toBe(1);
  });
});
