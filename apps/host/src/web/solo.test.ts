import type { HostEvent } from "@psalmstar/protocol";
import { expect, it } from "vitest";
import { bestOf, NEW_SOLO, parseSolo, trackRun, withRun } from "./solo";

const rated = (lineIndex: number): HostEvent => ({ type: "lineRated", playerId: "solo", lineIndex, rating: "good" });
const score = (n: number): HostEvent => ({ type: "score", playerId: "solo", score: n, combo: 0 });
const tick: HostEvent = { type: "tick", songMs: 0 };

it("beholder bare det beste forsøket, og hvert nivå for seg", () => {
  let s = withRun(NEW_SOLO, "a", "easy", { score: 0, marks: [] });
  expect(bestOf(s, "a", "easy")).toBeNull();
  s = withRun(s, "a", "easy", { score: 500, marks: [500] });
  s = withRun(s, "a", "easy", { score: 400, marks: [400] });
  expect(bestOf(s, "a", "easy")?.score).toBe(500);
  expect(bestOf(s, "a", "hard")).toBeNull();
  expect(parseSolo(JSON.stringify(s))).toEqual(s);
});

it("tåler ødelagt lagring", () => {
  expect(parseSolo(null)).toEqual(NEW_SOLO);
  expect(parseSolo("{")).toEqual(NEW_SOLO);
  expect(parseSolo('{"avatar":"tull","mic":3,"latencyMs":"x","best":{"a/easy":{"score":"1"},"b/easy":null}}')).toEqual(NEW_SOLO);
});

it("måler mot rekorden etter hver linje, også når en linje ikke gir poeng", () => {
  const pace: number[] = [];
  const t = trackRun({ score: 900, marks: [100, 100, 600] }, (d) => pace.push(d));
  for (const e of [score(50), rated(0), score(150), tick, score(300), rated(2), score(550), { type: "finished", results: [], together: 550 } as HostEvent]) t.event(e);
  expect(pace).toEqual([50, -50]);
  expect(t.run()).toEqual({ score: 550, marks: [150, 150, 550] });
});
