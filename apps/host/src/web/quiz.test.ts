import { expect, it } from "vitest";
import quiz from "../../../../content/quiz.nb.json";
import { drawQuotes } from "./quiz";

it("trekker fem ulike sitater, av begge slag, og gjentar ikke før alt er brukt", () => {
  const all: string[] = [];
  for (let i = 0; i < 10; i++) {
    const q = drawQuotes();
    expect(new Set(q.map((x) => x.text)).size).toBe(5);
    const bibles = q.filter((x) => x.bible).length;
    expect(bibles === 2 || bibles === 3).toBe(true);
    all.push(...q.map((x) => x.text));
  }
  expect(new Set(all).size).toBe(50);
});

it("har ikke samme sitat på begge sider", () => {
  const b = new Set(quiz.bibel.map((q) => q.tekst));
  expect(quiz.magnet.filter((q) => b.has(q.tekst))).toEqual([]);
});
