import type { VNode } from "preact";
import { describe, expect, it, vi } from "vitest";
import { StatusBar } from "./App";
import type { PhoneSession } from "./session";
import { text } from "./text";

vi.mock("./session", () => ({}));

/** Teksten i treet, med egne komponenter kjørt. */
function read(node: unknown): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(read).join(" ");
  if (typeof node !== "object") return String(node);
  const { type, props } = node as VNode<{ children?: unknown }>;
  return read(typeof type === "function" ? (type as (p: object) => unknown)(props) : props.children);
}

const status = (micError: string | null) =>
  read(
    StatusBar({
      s: { micLost: { value: true }, micError: { value: micError }, link: { value: "open" }, hostHere: { value: true } } as unknown as PhoneSession,
    }),
  );

describe("mikrofonen stoppet", () => {
  it("sier bare at den stoppet før vi har prøvd igjen", () => {
    expect(status(null)).toContain(text.status.mikrofonPaa);
    expect(status(null)).not.toContain(text.mikrofonhjelp.opptatt);
  });

  it.each(["opptatt", "mangler", "ustottet", "feil"] as const)("forklarer hvorfor den ikke starter igjen: %s", (err) => {
    expect(status(err)).toContain(text.mikrofonhjelp[err]);
    expect(status(err)).toContain(err === "feil" ? text.lastPaaNytt : text.provIgjen);
  });

  it("viser stegene når mikrofonen er nektet", () => {
    vi.stubGlobal("navigator", { userAgent: "iPhone", maxTouchPoints: 5 });
    for (const line of text.mikrofonhjelp.iphone) expect(status("nektet")).toContain(line);
    vi.unstubAllGlobals();
  });
});
