// «Bibel eller kjøleskapsmagnet?»: fem sitater på rad. Svarene kommer fra mobilene via `Roster`.
import quiz from "../../../../content/quiz.nb.json";

export interface Quote {
  text: string;
  source: string;
  bible: boolean;
}
export const QUOTES = 5;

const POOLS = [true, false].map((bible) => (bible ? quiz.bibel : quiz.magnet).map((q): Quote => ({ text: q.tekst, source: q.kilde, bible })));
/** Det som er vist i kveld. Ingen sitater kommer igjen før alle av samme slag er brukt. */
const seen = new Set<string>();

function shuffled<T>(l: readonly T[], random: () => number): T[] {
  return l.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
}

/** To eller tre av hvert slag, i tilfeldig rekkefølge. */
export function drawQuotes(random = Math.random): Quote[] {
  const bibles = random() < 0.5 ? 2 : 3;
  const picked = POOLS.flatMap((pool, i) => {
    const n = i === 0 ? bibles : QUOTES - bibles;
    if (pool.filter((q) => !seen.has(q.text)).length < n) for (const q of pool) seen.delete(q.text);
    return shuffled(pool.filter((q) => !seen.has(q.text)), random).slice(0, n);
  });
  for (const q of picked) seen.add(q.text);
  return shuffled(picked, random);
}
