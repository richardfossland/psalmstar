import { afterEach, describe, expect, it, vi } from "vitest";
import { addWorklet } from "./pitch-node";
import { AudioLoadError, fetchAudio } from "./player";

const body = (n: number) => new Response(new Uint8Array(n));
/** Et nett som aldri svarer, men som kan avbrytes. */
const hang = (_: unknown, o?: RequestInit) =>
  new Promise<Response>((_, no) => o?.signal?.addEventListener("abort", () => no(new DOMException("avbrutt", "AbortError"))));

afterEach(() => vi.unstubAllGlobals());

describe("fetchAudio", () => {
  it("prøver én gang til når nettet svikter", async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError("nett")).mockResolvedValueOnce(body(7));
    vi.stubGlobal("fetch", f);
    expect((await fetchAudio("/a.mp3")).byteLength).toBe(7);
  });
  it("gir opp når nettet står stille, i stedet for å vente for alltid", async () => {
    const f = vi.fn(hang);
    vi.stubGlobal("fetch", f);
    await expect(fetchAudio("/a.mp3", undefined, 10)).rejects.toBeInstanceOf(AudioLoadError);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("prøver ikke igjen når den er avbrutt", async () => {
    const f = vi.fn(hang);
    vi.stubGlobal("fetch", f);
    const stop = new AbortController();
    const p = fetchAudio("/a.mp3", stop.signal);
    stop.abort();
    await expect(p).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("addWorklet", () => {
  const ctx = (addModule: () => Promise<void>) => ({ audioWorklet: { addModule } as unknown as AudioWorklet });
  it("prøver én gang til, og skylder aldri på mikrofonen når nettet svikter", async () => {
    const once = vi.fn().mockRejectedValueOnce(new DOMException("x", "AbortError")).mockResolvedValue(undefined);
    await addWorklet(ctx(once), "/w.js");
    expect(once).toHaveBeenCalledTimes(2);
    await expect(addWorklet(ctx(() => Promise.reject(new DOMException("x", "AbortError"))), "/w.js")).rejects.toBeInstanceOf(AudioLoadError);
  });
  it("venter ikke for alltid", async () => {
    await expect(addWorklet(ctx(() => new Promise(() => {})), "/w.js", 10)).rejects.toBeInstanceOf(AudioLoadError);
  });
});
