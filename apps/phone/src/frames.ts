// Pakker frames til verten: samler, runder av, og tar vare på litt når nettet er borte.
import type { PitchFrame } from "@psalmstar/protocol";

/** Rundt 3 sekunder med frames. Eldre enn det er uten verdi når nettet kommer tilbake. */
export const MAX_BUFFER = 150;
/** Holder hver pakke godt under grensen i reléet (16 KiB). */
export const MAX_PER_PACKET = 50;

const round = (x: number, k: number): number => Math.round(x * k) / k;

export class FrameBuffer {
  private buf: PitchFrame[] = [];

  push(f: PitchFrame): void {
    this.buf.push({
      playerId: "", // verten setter den selv
      t: round(f.t, 10),
      midi: f.midi === null ? null : round(f.midi, 100),
      clarity: round(f.clarity, 1000),
      rms: round(f.rms, 10_000),
    });
    if (this.buf.length > MAX_BUFFER) this.buf.shift();
  }

  /** Tømmer bufferen i pakker som er små nok. */
  take(): PitchFrame[][] {
    const out: PitchFrame[][] = [];
    while (this.buf.length) out.push(this.buf.splice(0, MAX_PER_PACKET));
    return out;
  }

  clear(): void {
    this.buf = [];
  }
}

/** Hvor mye av vinduet som lyser (0–1) for et volum (RMS). Kvadratrot, så vanlig sang gir godt utslag. */
export const levelOf = (rms: number): number => Math.min(1, Math.sqrt(Math.max(0, rms)) * 1.7);

/** Lydprøven: sann når det er sunget en tone en liten stund. Et enkelt smell er ikke nok. */
export class VoiceCheck {
  private score = 0;
  constructor(private readonly needed = 20) {}
  push(hasPitch: boolean): boolean {
    this.score = hasPitch ? this.score + 1 : Math.max(0, this.score - 1);
    return this.score >= this.needed;
  }
}
