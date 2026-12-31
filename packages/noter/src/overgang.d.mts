export interface OrganNote {
  voice: string;
  midi: number;
  startSec: number;
  endSec: number;
}
export function fourVoices(chord: readonly number[]): number[];
export function bridge(
  from: { last: readonly number[] },
  to: { key: number; minor: boolean; tempo: number },
  random?: () => number,
): { chords: number[][]; notes: OrganNote[]; seconds: number };
