import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BG, GOLD, iconSvg, lancetSvg, LEAD, mixHex, petalAt, roseSvg, WINDOWS, windowOf } from "./index";

describe("vinduene", () => {
  it("har fire ulike farger og symboler", () => {
    expect(new Set(WINDOWS.map((w) => w.color)).size).toBe(4);
    expect(new Set(WINDOWS.map((w) => w.id)).size).toBe(4);
  });
  it("finner vinduet på avatar, så farge, ellers det første", () => {
    expect(windowOf({ avatar: "fisk" }).id).toBe("fisk");
    expect(windowOf({ avatar: "orgel", color: "#1ea36b" }).id).toBe("klover");
    expect(windowOf({ avatar: "orgel" }).id).toBe("stjerne");
  });
  it("CSS og TS har samme farger", () => {
    const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
    for (const c of [BG, GOLD, LEAD, ...WINDOWS.map((w) => w.color)]) expect(css).toContain(c);
  });
});

describe("SVG", () => {
  it("gir hvert vindu egne clipPath-id-er, og samme ruter for samme seed", () => {
    const a = lancetSvg(100, 200, WINDOWS[0]!, { lit: true, seed: 3 });
    const b = lancetSvg(100, 200, WINDOWS[0]!, { lit: true, seed: 3 });
    const id = (s: string) => /clipPath id="(\w+)"/.exec(s)![1];
    expect(id(a)).not.toBe(id(b));
    expect(a.replace(/gl\d+/g, "")).toBe(b.replace(/gl\d+/g, ""));
  });
  it("tegner uten NaN", () => {
    for (const w of WINDOWS) {
      expect(lancetSvg(62, 118, w, { lit: false }) + iconSvg(w, 36)).not.toMatch(/NaN|undefined/);
    }
    expect(roseSvg(600, { petals: [WINDOWS[0]!, ...Array(11).fill(null)] })).not.toMatch(/NaN|undefined/);
  });
  it("kronbladrekkefølgen bruker hver plass én gang", () => {
    for (const n of [12, 30]) {
      const all = Array.from({ length: n }, (_, i) => i);
      expect(all.map((i) => petalAt(i, n)).sort((a, b) => a - b)).toEqual(all);
    }
  });
  it("mixHex blander", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });
});
