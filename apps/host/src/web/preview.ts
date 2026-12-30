// Et utdrag av sangen i sangvalget, så man kan høre den før man synger.
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { parseHeader, type WebSong } from "./songs";

const MIN_SEC = 9;
const MAX_SEC = 18;
const LEAD_SEC = 0.4;
const FADE_IN_SEC = 0.15;
const FADE_OUT_SEC = 1.2;

/** Fra rett før første sungne tone, til slutten av en linje når utdraget er langt nok. */
export function excerpt(txt: string): { fromSec: number; toSec: number } {
  const num = (s: string | undefined) => Number((s ?? "0").replace(",", "."));
  const gap = num(parseHeader(txt).get("GAP"));
  // `#BPM:120` gjelder fra starten, og `#BPM: 40 90` skifter til 90 ved slag 40.
  const tempos = [...txt.matchAll(/^#BPM:\s*(?:(\d+) +)?([\d.,]+)\s*$/gm)].map((m) => ({ beat: Number(m[1] ?? 0), bpm: num(m[2]) }));
  const sec = (beat: number) =>
    tempos.reduce((t, { beat: from, bpm }, i) => t + (Math.max(0, Math.min(beat, tempos[i + 1]?.beat ?? Infinity) - from) * 15) / bpm, gap / 1000);
  const ends: number[] = []; // slutten på hver linje
  let first: number | null = null;
  let end = 0;
  for (const line of txt.split(/\r?\n/)) {
    if (/^(E|P2)\s*$/.test(line)) break;
    const n = /^[:*FRG] (-?\d+) (\d+)/.exec(line);
    if (n) {
      first ??= Number(n[1]);
      end = Number(n[1]) + Number(n[2]);
    } else if (line.startsWith("-") && first !== null) ends.push(end);
  }
  ends.push(end);
  const start = sec(first ?? 0);
  const stop = ends.map(sec).find((e) => e - start >= MIN_SEC) ?? sec(end);
  return { fromSec: Math.max(0, start - LEAD_SEC), toSec: Math.min(stop, start + MAX_SEC) };
}

export interface Preview {
  /** Sangen som spilles, eller hentes. */
  id: string | null;
  play: (song: WebSong) => void;
  stop: () => void;
}

/** `play` kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
export function usePreview(): Preview {
  const [id, setId] = useState<string | null>(null);
  const current = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    current.current?.();
    current.current = null;
    setId(null);
  }, []);

  const play = useCallback((song: WebSong) => {
    current.current?.();
    const ctx = new AudioContext();
    const abort = new AbortController();
    const end = () => {
      abort.abort();
      if (ctx.state !== "closed") void ctx.close();
    };
    current.current = end;
    setId(song.summary.id);
    const run = async () => {
      const bytes = await (await fetch(song.audioUrl, { signal: abort.signal })).arrayBuffer();
      const audio = await ctx.decodeAudioData(bytes);
      if (abort.signal.aborted) return;
      const { fromSec, toSec } = excerpt(song.txt);
      const source = new AudioBufferSourceNode(ctx, { buffer: audio });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(ctx.destination);
      const at = ctx.currentTime + 0.05;
      const over = at + toSec - fromSec;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(1, at + FADE_IN_SEC);
      gain.gain.setValueAtTime(1, over);
      gain.gain.linearRampToValueAtTime(0, over + FADE_OUT_SEC);
      source.onended = () => current.current === end && stop();
      source.start(at, fromSec, toSec - fromSec + FADE_OUT_SEC);
    };
    run().catch((e) => {
      if (abort.signal.aborted) return;
      console.error(e);
      if (current.current === end) stop();
    });
  }, []);

  useEffect(() => stop, []);
  return { id, play, stop };
}
