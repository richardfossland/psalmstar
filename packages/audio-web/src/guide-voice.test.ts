import { describe, expect, it } from "vitest";
import { guideSteps } from "./guide-voice";

describe("melodistemmen", () => {
  it("følger tonene, i rekkefølge og uten overlapp", () => {
    const s = guideSteps([
      { startMs: 1000, endMs: 1600, midi: 81 },
      { startMs: 0, endMs: 1200, midi: 69 },
      { startMs: 2000, endMs: 2000, midi: 60 },
    ]);
    expect(s).toEqual([
      { from: 0, to: 1, hz: 440 },
      { from: 1, to: 1.6, hz: 880 },
    ]);
  });
});
