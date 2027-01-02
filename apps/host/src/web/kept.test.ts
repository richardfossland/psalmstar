// Kvelden og turneringen skal overleve en lukket fane, men ikke dukke opp igjen neste dag.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCup, saveCup, type Cup } from "./cup";
import { NEW_EVENING, readEvening, saveEvening } from "./evening";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) };
};
const newTab = () => vi.stubGlobal("sessionStorage", store());
const evening = { ...NEW_EVENING, sung: ["a"] };
const cup = { entrants: [], view: { tournament: { rounds: [] } } } as unknown as Cup;

describe("kvelden i en ny fane", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    newTab();
    vi.stubGlobal("localStorage", store());
    saveEvening(evening);
    saveCup(cup);
    newTab();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("har poengene og turneringen innen tre timer", () => {
    vi.advanceTimersByTime(60 * 60_000);
    expect(readEvening()).toEqual(evening);
    expect(readCup()).toEqual(cup);
  });

  it("begynner på nytt etter tre timer, også når noe annet er lagret imens", () => {
    vi.advanceTimersByTime(3 * 60 * 60_000 + 1);
    expect(readEvening()).toEqual(NEW_EVENING);
    saveEvening(NEW_EVENING);
    expect(readCup()).toBeNull();
  });

  it("en avsluttet turnering kommer ikke tilbake", () => {
    saveCup(null);
    expect(readCup()).toBeNull();
  });
});
