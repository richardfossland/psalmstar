import { togetherSvg, paneRings } from "@psalmstar/glass";
import type { LineView, RelayLeg } from "@psalmstar/protocol";
import { describe, expect, it } from "vitest";
import { computeLayout } from "../game/layout";
import { legIndexAt, lightsPane, paneLines } from "../game/state";
import { cueAt } from "./roomRound";
import { webSongs } from "./songs";
import { countWishes, wishedSongs } from "./wishes";

const leg = (playerId: string, startMs: number, endMs: number, noticeMs: number): RelayLeg => ({ playerId, startMs, endMs, noticeMs, firstLine: 0, lastLine: 0 });
const legs = [leg("a", 2000, 8000, 0), leg("b", 9000, 15000, 6000), leg("a", 16000, 20000, 13000)];

describe("stafett", () => {
  it("viser ett strekk om gangen", () => {
    expect([0, 2000, 8500, 9000, 16000, 99000].map((t) => legIndexAt(legs, t))).toEqual([0, 0, 0, 1, 2, 2]);
  });
  it("sier fra til mobilen før og når det er din tur", () => {
    expect([0, 3000, 7000, 10000].map((t) => cueAt(legs, "a", t))).toEqual(["ready", "sing", "sing", "rest"]);
    expect([0, 5999, 6000, 9000, 15000].map((t) => cueAt(legs, "b", t))).toEqual(["rest", "rest", "ready", "sing", "rest"]);
  });
  it("har én bane, og vinduer på hver side som ikke ligger over den", () => {
    const l = computeLayout(1280, 720, 9, 1, "passTheMic");
    expect(l.lanes).toHaveLength(1);
    const { window: w, highway: h } = l.lanes[0]!;
    expect(w.x + w.w).toBeLessThan(h.x);
    expect(h.x + h.w).toBeLessThan(l.next!.x);
  });
});

describe("rosevinduet", () => {
  it("har akkurat én rute per linje, uansett hvor lang salmen er", () => {
    for (let n = 1; n <= 60; n++) {
      expect(paneRings(n).reduce((a, b) => a + b, 0)).toBe(n);
      expect(togetherSvg(300, n).match(/data-pane=/g)).toHaveLength(n);
    }
  });
  it("frie linjer har ingen rute, og «Greit» tenner ikke", () => {
    const line = (kind: "normal" | "freestyle"): LineView => ({ startMs: 0, endMs: 1, notes: [{ startMs: 0, endMs: 1, midi: 60, kind, text: "" }] });
    expect(paneLines([line("normal"), line("freestyle"), line("normal")])).toEqual([0, 2]);
    expect((["poor", "ok", "good", "great", "perfect", undefined] as const).map(lightsPane)).toEqual([false, false, true, true, true, false]);
  });
  it("er stort, og teksten får plass under", () => {
    const l = computeLayout(1280, 720, 12, 1, "singAlong");
    expect(l.lanes[0]!.window.w).toBe(330);
    expect(l.lanes[0]!.window.x + 330).toBeLessThan(l.lanes[0]!.highway.x);
    expect(l.next).toBeNull();
  });
});

describe("ønsker", () => {
  it("mest ønsket står øverst", () => {
    const [a, b, c] = webSongs().map((s) => s.summary.id) as [string, string, string];
    const wishes = countWishes([{ wish: b }, { wish: c }, { wish: c }, { wish: null }]);
    expect(wishedSongs(webSongs(), wishes).map((s) => s.summary.id)).toEqual([c, b]);
    expect(wishes.has(a)).toBe(false);
  });
});
