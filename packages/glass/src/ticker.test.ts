import { expect, it } from "vitest";
import { shuffleBag } from "./ticker";

it("viser alle før noen kommer igjen, og aldri den samme to ganger på rad", () => {
  const lines = ["a", "b", "c", "d"];
  const next = shuffleBag(lines);
  let last = "";
  for (let round = 0; round < 100; round++) {
    const seen = lines.map(() => next());
    expect(new Set(seen).size).toBe(4);
    expect(seen[0]).not.toBe(last);
    last = seen.at(-1)!;
  }
});
