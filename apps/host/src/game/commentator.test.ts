import { expect, it } from "vitest";
import commentary from "../../../../content/commentary.nb.json";
import { pickLine } from "./commentator";

it("sier alt én gang før noe gjentas", () => {
  for (const [event, lines] of Object.entries(commentary.replikker)) {
    expect(lines.length, event).toBeGreaterThan(2);
    const said = lines.map(() => pickLine(event));
    expect(new Set(said).size, event).toBe(lines.length);
    expect(lines).toContain(pickLine(event));
  }
  expect(pickLine("finnes-ikke")).toBeNull();
});

it("har bare replikker som får plass på én linje", () => {
  for (const l of Object.values(commentary.replikker).flat()) expect(l.length, l).toBeLessThanOrEqual(58);
});
