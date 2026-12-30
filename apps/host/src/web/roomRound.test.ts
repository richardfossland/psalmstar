import { describe, expect, it } from "vitest";
import { qrSvg } from "../screens/lobby/Lobby";
import { pickSingers } from "../screens/songs/singers";
import { placesOf } from "./roomRound";

describe("runde med mobiler", () => {
  it("like poeng gir samme plass, og alene gir ingen plass", () => {
    const r = (playerId: string, score: number) => ({ playerId, score, title: "" });
    expect([...placesOf([r("a", 50), r("b", 90), r("c", 50), r("d", 10)]).values()]).toEqual([2, 1, 2, 4]);
    expect(placesOf([r("a", 50)]).get("a")).toBeNull();
  });
  it("velger de fire første når ingen er valgt, og aldri flere enn fire", () => {
    const here = ["a", "b", "c", "d", "e"];
    expect(pickSingers(here, null, new Map())).toEqual(["a", "b", "c", "d"]);
    expect(pickSingers(here, ["e", "b", "borte"], new Map())).toEqual(["b", "e"]);
    expect(pickSingers(here, here, new Map())).toHaveLength(4);
  });
  it("QR-koden har hvit kant på fire ruter", () => {
    const svg = qrSvg("https://psalmstar.sundaysuite.app/m/#KXBR");
    const xs = [...svg.matchAll(/M(\d+) (\d+)h1/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBe(4);
  });
});
