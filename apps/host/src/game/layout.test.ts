import { describe, expect, it } from "vitest";
import { computeLayout, type Rect } from "./layout";

const inside = (r: Rect, w: number, h: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 0.01 && r.y + r.h <= h;
const disjoint = (a: Rect, b: Rect) =>
  a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01 || a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01;

describe("computeLayout", () => {
  for (const [w, h] of [
    [1920, 1080],
    [1280, 720],
    [960, 540],
    [1024, 768],
    [2560, 1080],
  ] as const) {
    for (const n of [1, 2, 3, 4]) {
      for (const blocks of [1, 2]) {
        it(`${w}×${h}, ${n} baner, ${blocks} tekstblokker: alt ligger på skjermen uten overlapp`, () => {
          const L = computeLayout(w, h, n, blocks);
          expect(L.lanes).toHaveLength(n);
          expect(L.lyrics).toHaveLength(blocks);
          // Navn og poeng står under vinduet og må også få plass.
          const windows = L.lanes.map(({ window: r }) => ({ ...r, h: r.h + 92 * L.scale }));
          const rects = [L.header, ...L.lanes.map((l) => l.highway), ...windows, ...L.lyrics];
          for (const r of rects) expect(inside(r, w, h)).toBe(true);
          for (let i = 0; i < rects.length; i++) {
            for (let j = i + 1; j < rects.length; j++) expect(disjoint(rects[i]!, rects[j]!)).toBe(true);
          }
          for (const l of L.lanes) {
            expect(l.highway.w).toBeGreaterThan(l.highway.h);
            expect(l.highway.h).toBeGreaterThan(40);
          }
        });
      }
    }
  }
  it("fire vinduer står to og to, i samme rekkefølge som banene", () => {
    const x = computeLayout(1280, 720, 4, 1).lanes.map((l) => l.window.x);
    expect([...x].sort((a, b) => a - b)).toEqual(x);
    expect(x[1]!).toBeLessThan(640);
    expect(x[2]!).toBeGreaterThan(640);
  });
});
