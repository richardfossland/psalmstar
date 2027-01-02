import { expect, it } from "vitest";
import commentary from "../../../../content/commentary.nb.json";
import dom from "../../../../content/dom.nb.json";
import kunngjoringer from "../../../../content/kunngjoringer.nb.json";
import quiz from "../../../../content/quiz.nb.json";
import { pickLine, remarkOn } from "./commentator";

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
  for (const v of commentary.vers) expect(v.tekst.length, v.tekst).toBeLessThanOrEqual(58);
  for (const j of dom.dommere) for (const l of [j.stum, j.svak, j.ok, j.god, j.topp].flat()) expect(l.length, l).toBeLessThanOrEqual(64);
  for (const l of kunngjoringer.kunngjoringer) expect(l.length, l).toBeLessThanOrEqual(100);
  for (const q of [...quiz.bibel, ...quiz.magnet]) expect(q.tekst.length, q.tekst).toBeLessThanOrEqual(90);
});

it("viser alltid hvor bibelverset står, og aldri noe sted for tøys", () => {
  expect(remarkOn("verse")!.source).toMatch(/\d+,\d+$/);
  expect(remarkOn("combo10")!.source).toBe("");
});

it("sier ikke «dere» til den som synger alene", () => {
  for (const [event, lines] of Object.entries(commentary.replikker)) {
    const said = lines.map(() => pickLine(event, Math.random, true)).filter((l) => l !== null);
    for (const l of said) expect(l).not.toMatch(/\bdere(s)?\b/i);
  }
  for (const l of commentary.tilFlere) expect(Object.values(commentary.replikker).flat(), l).toContain(l);
  expect(remarkOn("silence", true)).not.toBeNull();
});
