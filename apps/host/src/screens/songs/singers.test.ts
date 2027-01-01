import { describe, expect, it } from "vitest";
import { drawSingers, maxSingers, MODES, nextSingers, pickSingers } from "./singers";

const here = ["a", "b", "c", "d", "e", "f"];

describe("hvem som synger", () => {
  it("lar turen gå på omgang, og holder rekkefølgen de ble med i", () => {
    const turns = new Map<string, number>();
    const sing = (ids: string[]) => ids.forEach((id) => turns.set(id, (turns.get(id) ?? 0) + 1));
    expect(nextSingers(here, turns)).toEqual(["a", "b", "c", "d"]);
    sing(["a", "b", "c", "d"]);
    expect(nextSingers(here, turns)).toEqual(["a", "b", "e", "f"]);
    sing(["a", "b", "e", "f"]);
    expect(nextSingers(here, turns)).toEqual(["c", "d", "e", "f"]);
  });
  it("bruker dem som er valgt, men bare hvis de er her", () => {
    expect(pickSingers(here, ["f", "x", "a"], new Map())).toEqual(["a", "f"]);
    expect(pickSingers(here, [], new Map())).toEqual([]);
    expect(pickSingers(["a", "b"], null, new Map())).toEqual(["a", "b"]);
  });
  it("lar turen gå på omgang igjen når alle de valgte er gått hjem", () => {
    expect(pickSingers(here, ["x", "y"], new Map())).toEqual(["a", "b", "c", "d"]);
  });
  it("trekker fire ulike, eller alle når de er færre", () => {
    for (const r of [0, 0.4, 0.999]) expect(new Set(drawSingers(here, () => r)).size).toBe(4);
    expect(drawSingers(["a", "b"])).toEqual(["a", "b"]);
  });
});

describe("spillemåter", () => {
  it("alle i rommet får være med når de deler vindu eller linjer", () => {
    expect(MODES.map((m) => maxSingers(m))).toEqual([4, 12, 30, 4, 4]);
    expect(maxSingers("party", true)).toBe(30);
    expect(pickSingers(here, null, new Map(), maxSingers("passTheMic"))).toEqual(here);
  });
});
