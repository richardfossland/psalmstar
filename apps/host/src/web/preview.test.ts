import { describe, expect, it } from "vitest";
import { excerpt } from "./preview";
import { webSongs } from "./songs";

describe("utdrag", () => {
  it("starter rett før første tone og slutter der en linje er ferdig", () => {
    // 60 slag i minuttet = 4 tider i sekundet
    const txt = "#BPM:60\n#GAP:1000\n: 8 4 0 A\n- 12\n: 40 8 0 B\n- 48\n: 60 4 0 C\nE\n";
    expect(excerpt(txt)).toEqual({ fromSec: 2.6, toSec: 13 });
  });
  it("følger tempoet når det skifter", () => {
    expect(excerpt("#BPM:60\n#BPM: 8 120\n#GAP:0\n: 8 96 0 A\nE\n")).toEqual({ fromSec: 1.6, toSec: 14 });
  });
  it("blir aldri lenger enn 18 sekunder sang", () => {
    expect(excerpt("#BPM:60\n#GAP:0\n: 0 400 0 A\nE\n")).toEqual({ fromSec: 0, toSec: 18 });
  });
  it.each(webSongs().filter((s) => s.txt.includes("audio.mp3")).map((s) => [s.summary.id, s.txt] as const))("%s får et utdrag med hele linjer", (_, txt) => {
    const { fromSec, toSec } = excerpt(txt);
    expect(toSec).toBeGreaterThan(fromSec + 9);
    expect(toSec - fromSec).toBeLessThan(18.5);
  });
});
