import { SongClock } from "./clock";

/** Dekoder lyd (wav, mp3, m4a) til en `AudioBuffer`. */
export async function decodeAudio(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  // Safari eldre enn 14.1 støtter bare callback-formen; Promise-formen er ok nå.
  return await ctx.decodeAudioData(data);
}

/** Lyden kunne ikke hentes. */
export class AudioLoadError extends Error {
  override name = "AudioLoadError";
}

/** Så lenge kan nettet stå helt stille før vi gir opp. Et tregt nett som fortsatt leverer, får holde på. */
export const STALL_MS = 15_000;

async function fetchBytes(url: string, outer: AbortSignal | undefined, stallMs: number): Promise<ArrayBuffer> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  outer?.addEventListener("abort", abort);
  if (outer?.aborted) abort();
  let timer = setTimeout(abort, stallMs);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!res.body) return await res.arrayBuffer();
    const parts: BlobPart[] = [];
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return await new Blob(parts).arrayBuffer();
      parts.push(value);
      clearTimeout(timer);
      timer = setTimeout(abort, stallMs);
    }
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abort);
  }
}

/** Henter en lydfil eller WASM, med ett nytt forsøk. */
export async function fetchAudio(url: string, signal?: AbortSignal, stallMs = STALL_MS): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchBytes(url, signal, stallMs);
    } catch (e) {
      if (signal?.aborted) throw e;
      if (attempt) throw new AudioLoadError(`${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

export async function loadAudio(ctx: BaseAudioContext, url: string, signal?: AbortSignal): Promise<AudioBuffer> {
  return decodeAudio(ctx, await fetchAudio(url, signal));
}

/** Spiller en sang og holder `SongClock` i takt med lydutgangen. */
export class SongPlayer {
  private node: AudioBufferSourceNode | null = null;
  private readonly out: GainNode;
  onEnded: (() => void) | null = null;

  constructor(
    readonly ctx: AudioContext,
    readonly clock: SongClock,
    private readonly buffer: AudioBuffer,
  ) {
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
  }

  get durationMs(): number {
    return this.buffer.duration * 1000;
  }

  setVolume(v: number): void {
    this.out.gain.value = v;
  }

  /** Starter fra `fromMs`. `leadSec` er en kort forsinkelse så starten er nøyaktig planlagt.
   *  Gir lydtiden (s) da sangtid 0 høres. */
  async play(fromMs = 0, leadSec = 0.15): Promise<number> {
    this.stopNode();
    if (this.ctx.state !== "running") {
      await this.ctx.resume();
      this.stopNode(); // et annet trykk kan ha startet den imens
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.out);
    const when = this.ctx.currentTime + leadSec;
    src.start(when, fromMs / 1000);
    src.onended = () => {
      if (this.node === src) {
        this.node = null;
        this.clock.stop(this.durationMs);
        this.onEnded?.();
      }
    };
    this.node = src;
    this.clock.poll();
    this.clock.start(when, fromMs);
    return when - fromMs / 1000;
  }

  stop(): void {
    this.stopNode();
    this.clock.stop(0);
  }

  pause(): number {
    const ms = this.clock.songMs();
    this.stopNode();
    this.clock.stop(ms);
    return ms;
  }

  private stopNode(): void {
    const n = this.node;
    this.node = null;
    if (n) {
      n.onended = null;
      try {
        n.stop();
      } catch {
        /* allerede stoppet */
      }
      n.disconnect();
    }
  }
}
