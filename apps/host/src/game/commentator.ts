// Replikkene til kommentatoren. Rust sier når noe skjer (`commentary`), og her velges hva som sies.
import commentary from "../../../../content/commentary.nb.json";

const LINES: Readonly<Record<string, readonly string[]>> = commentary.replikker;
const VERSES = new Map(commentary.vers.map((v) => [v.tekst, v.sted]));
/** Hendelsen som ber om et bibelvers. Må være lik VERSE i Rust. */
const VERSE = "verse";
/** Replikker som tiltaler et helt rom, og ikke passer til én. */
const CROWD = new Set<string>(commentary.tilFlere);
/** Så lenge står en replikk på skjermen. */
export const SAY_MS = 5000;

/** Det som er sagt i kveld. Ingen replikk kommer igjen før alle for samme hendelse er brukt. */
const said = new Set<string>();

export function pickLine(event: string, random = Math.random, alone = false): string | null {
  const every = event === VERSE ? [...VERSES.keys()] : (LINES[event] ?? []);
  const all = alone ? every.filter((l) => !CROWD.has(l)) : every;
  if (all.every((l) => said.has(l))) for (const l of all) said.delete(l);
  const left = all.filter((l) => !said.has(l));
  const line = left[Math.floor(random() * left.length)] ?? null;
  if (line) said.add(line);
  return line;
}

export interface Remark {
  text: string;
  /** Hvor i Bibelen verset står. Tomt for tøys. */
  source: string;
}

/** `alone`: det er én som synger (solo). */
export function remarkOn(event: string, alone = false): Remark | null {
  const text = pickLine(event, Math.random, alone);
  return text === null ? null : { text, source: event === VERSE ? VERSES.get(text)! : "" };
}
