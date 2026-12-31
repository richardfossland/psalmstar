// Setter sammen lyden til en kort sang eller et potpurri til én buffer, så resten av runden ikke merker forskjell.
import { decodeAudio, fetchAudio } from "@psalmstar/audio-web";
import { renderOrgan } from "../../../../packages/noter/src/orgel.mjs";
import { FADE_SEC, type Piece, type SoundPlan } from "./medley";

/** Legger et stykke lyd oppå det som er der. Klippene tones over i hverandre. */
export function mixPiece(out: Float32Array, src: Float32Array, rate: number, p: Pick<Piece, "fromSec" | "toSec" | "atSec">): void {
  const from = Math.round(p.fromSec * rate);
  const to = Math.min(src.length, p.toSec === undefined ? src.length : Math.round(p.toSec * rate));
  const at = Math.round(p.atSec * rate);
  const fade = Math.round(FADE_SEC * rate);
  const n = Math.min(to - from, out.length - at);
  for (let i = 0; i < n; i++) {
    const up = from > 0 ? Math.min(1, i / fade) : 1;
    const down = p.toSec === undefined ? 1 : Math.min(1, (to - from - i) / fade);
    out[at + i]! += src[from + i]! * up * down;
  }
}

export async function buildSound(ctx: BaseAudioContext, plan: SoundPlan, signal?: AbortSignal): Promise<AudioBuffer> {
  const urls = [...new Set(plan.pieces.map((p) => p.url))];
  const files = urls.map((url) => fetchAudio(url, signal));
  for (const f of files) f.catch(() => {}); // den første feilen kastes under
  const rate = ctx.sampleRate;
  const out = ctx.createBuffer(2, Math.ceil(plan.seconds * rate), rate);
  const ears = [out.getChannelData(0), out.getChannelData(1)] as const;
  // Én fil dekodes om gangen, så minnet holder også med seks sanger.
  for (const [i, url] of urls.entries()) {
    const audio = await decodeAudio(ctx, await files[i]!);
    signal?.throwIfAborted();
    ears.forEach((ear, c) => {
      const src = audio.getChannelData(Math.min(c, audio.numberOfChannels - 1));
      for (const p of plan.pieces) if (p.url === url) mixPiece(ear, src, rate, p);
    });
  }
  for (const b of plan.bridges) {
    await new Promise((r) => setTimeout(r)); // la skjermen tegne mellom overgangene
    signal?.throwIfAborted();
    const organ = renderOrgan(b.notes, { seconds: b.seconds, melody: "sopran", bass: "bass", rate });
    [organ.left, organ.right].forEach((src, c) => {
      const at = Math.round(b.atSec * rate);
      const ear = ears[c]!;
      for (let k = 0; k < src.length && at + k < ear.length; k++) ear[at + k]! += src[k]! * b.gain;
    });
  }
  // To etterklanger oppå hverandre skal aldri sprenge lyden.
  for (const ear of ears) for (let k = 0; k < ear.length; k++) ear[k] = Math.max(-1, Math.min(1, ear[k]!));
  return out;
}
