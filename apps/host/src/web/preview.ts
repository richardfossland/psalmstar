// Et utdrag av sangen i sangvalget, så man kan høre den før man synger.
import { loadAudio } from "@psalmstar/audio-web";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { audioSession } from "./audioSession";
import { parseHeader, type WebSong } from "./songs";

const MIN_SEC = 9;
const MAX_SEC = 18;
const LEAD_SEC = 0.4;
const FADE_IN_SEC = 0.15;
const FADE_OUT_SEC = 1.2;
/** Når en ny sang velges midt i, tones den gamle fort ut, så det ikke smeller. */
const CUT_SEC = 0.12;

/** Når første tone starter og hver linje slutter, i sekunder. */
function lineTimes(txt: string): { start: number; ends: number[] } {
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
  return { start: sec(first ?? 0), ends: ends.map(sec) };
}

/** Hele minutter fra lyden starter til siste tone, minst ett. */
export const songMinutes = (txt: string): number => Math.max(1, Math.round(lineTimes(txt).ends.at(-1)! / 60));

/** Fra rett før første sungne tone, til slutten av en linje når utdraget er langt nok. */
export function excerpt(txt: string): { fromSec: number; toSec: number } {
  const { start, ends } = lineTimes(txt);
  const stop = ends.find((e) => e - start >= MIN_SEC) ?? ends.at(-1)!;
  return { fromSec: Math.max(0, start - LEAD_SEC), toSec: Math.min(stop, start + MAX_SEC) };
}

export interface Preview {
  /** Sangen som spilles, eller hentes. */
  id: string | null;
  /** Det siste utdraget kom aldri i gang. */
  failed: boolean;
  play: (song: WebSong) => void;
  stop: () => void;
}

/** `play` kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
export function usePreview(): Preview {
  const [id, setId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const current = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    current.current?.();
    current.current = null;
    setId(null);
    setFailed(false);
  }, []);

  const play = useCallback((song: WebSong) => {
    current.current?.();
    audioSession();
    const ctx = new AudioContext();
    const abort = new AbortController();
    const out = new GainNode(ctx);
    out.connect(ctx.destination);
    const end = () => {
      if (abort.signal.aborted) return;
      abort.abort();
      out.gain.setTargetAtTime(0, ctx.currentTime, CUT_SEC / 4);
      setTimeout(() => void ctx.close(), CUT_SEC * 1000);
    };
    current.current = end;
    setId(song.summary.id);
    setFailed(false);
    const run = async () => {
      const audio = await loadAudio(ctx, song.audioUrl, abort.signal);
      if (abort.signal.aborted) return;
      const { fromSec, toSec } = excerpt(song.txt);
      const source = new AudioBufferSourceNode(ctx, { buffer: audio });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(out);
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
      if (current.current !== end) return;
      stop();
      setFailed(true);
    });
  }, []);

  useEffect(() => stop, []);
  return { id, failed, play, stop };
}
