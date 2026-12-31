// Dommen etter sangen: tre fra panelet får ordet.
import dom from "../../../../content/dom.nb.json";

export interface Verdict {
  judge: string;
  text: string;
}
const JUDGES = 3;

const pick = <T,>(l: readonly T[], random: () => number): T => l[Math.floor(random() * l.length)]!;

/** `score` er snittet av dem som sang, så ingen får dommen alene. */
export function verdicts(scores: readonly number[], random = Math.random): Verdict[] {
  const score = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
  const band = score === 0 ? "stum" : score < 2000 ? "svak" : score < 5000 ? "ok" : score < 8000 ? "god" : "topp";
  return dom.dommere
    .map((j) => [random(), j] as const)
    .sort((a, b) => a[0] - b[0])
    .slice(0, JUDGES)
    .map(([, j]) => ({ judge: j.navn, text: pick(j[band], random) }));
}
