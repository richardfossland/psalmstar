import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("eldre Safari uten dvh", () => {
  it("hver dvh-linje har en vh-reserve rett foran", () => {
    const missing: string[] = [];
    for (const [, block] of css.matchAll(/\{([^{}]*)\}/g)) {
      const decls = block!.split(";").map((d) => d.trim());
      decls.forEach((d, i) => {
        if (d.includes("dvh") && decls[i - 1] !== d.replaceAll("dvh", "vh")) missing.push(d);
      });
    }
    expect(missing).toEqual([]);
  });
});
