import { afterEach, expect, it, vi } from "vitest";
import { createWebBackend } from "./backend";
import { webSongs } from "./songs";

afterEach(() => vi.unstubAllGlobals());

it("en runde uten mobil som forlates med en gang, starter ikke og slipper lyden", async () => {
  const close = vi.fn(async () => {});
  vi.stubGlobal("AudioContext", class { state = "running"; close = close; });
  vi.stubGlobal("fetch", (_: string, o?: { signal?: AbortSignal }) => (o?.signal?.aborted ? Promise.reject(o.signal.reason) : new Promise(() => {})));
  const life = new AbortController();
  const begin = vi.fn(() => ({ signal: life.signal }));
  const onRound = vi.fn(() => true);
  const started = createWebBackend(begin, onRound).start({ songDir: webSongs()[0]!.summary.dir, difficulty: "easy", mode: "duel", players: [] });
  // Må finnes før første venting, ellers er det ingenting å avbryte.
  expect(begin).toHaveBeenCalledOnce();
  life.abort();
  await expect(started).rejects.toThrow();
  expect(onRound).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
});
