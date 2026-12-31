// Orgelovergangen mellom to sanger i et potpurri: organisten tar opp slutten av den ene, går gjennom en akkord
// tonearten er felles om, og lander i den neste med sus4, dominant og tonika. Kjøres i nettleseren.
import { chordOn, leadVoices } from "./stemmer.mjs";

const VOICES = ["bass", "tenor", "alt", "sopran"];
const MIN_CHORD_SEC = 0.85;
const MAX_CHORD_SEC = 1.15;
/** Lengden på akkordene, i forhold til de andre. Den siste får ligge. */
const WEIGHTS = [1, 1, 1, 0.85, 0.85, 1.9];
const LIFT_SEC = 0.05;

/** Dur og moll på alle tolv tonene. */
const TRIADS = Array.from({ length: 24 }, (_, i) => chordOn(i % 12, { minor: i >= 12 }));
const common = (a, b) => a.pcs.filter((x) => b.pcs.includes(x)).length;
/** To felles toner er mykest. Den samme akkorden om igjen er bare kjedelig. */
const pair = (a, b) => [6, 1.5, 0, 6, 0][common(a, b)];

/** Trinnene som hører til i tonearten. */
function scaleChords({ key, minor }) {
  const at = (step, m) => chordOn((key + step) % 12, { minor: m });
  return minor
    ? { home: at(0, true), before: [at(5, true), at(8, false)], all: [at(0, true), at(3, false), at(5, true), at(8, false), at(10, false)] }
    : { home: at(0, false), before: [at(2, true), at(5, false)], all: [at(0, false), at(2, true), at(4, true), at(5, false), at(9, true)] };
}

/** Gjør samklangen firstemt, også når satsen slutter med tre eller fem toner. */
export function fourVoices(chord) {
  const n = [...chord].sort((a, b) => a - b);
  if (n.length < 2) throw new Error("Samklangen må ha minst to toner");
  while (n.length < 4) n.splice(1, 0, n[1]);
  return [n[0], n[1], n.at(-2), n.at(-1)];
}

/**
 * @param from `{ last, tempo }`: samklangen den første sangen slutter på
 * @param to `{ key, minor, tempo }`: tonearten til den neste
 * @returns {{ chords: number[][], notes: { voice: string, midi: number, startSec: number, endSec: number }[], seconds: number }}
 */
export function bridge(from, to) {
  const start = fourVoices(from.last);
  const scale = scaleChords(to);
  const fifth = (to.key + 7) % 12;
  const only = (chord) => ({ chords: [{ chord }] });
  const path = leadVoices(
    [
      // Vendepunktet: helst en akkord fra den nye tonearten, men en fjern toneart kan trenge en omvei.
      {
        chords: TRIADS.map((chord) => ({
          chord,
          cost: (scale.all.some((c) => c.pcs.every((x, i) => x === chord.pcs[i])) ? 0 : 3) + [9, 2, 0, 3][chord.pcs.filter((x) => start.some((n) => n % 12 === x)).length],
        })),
      },
      { chords: scale.before.map((chord) => ({ chord })) },
      only(chordOn(fifth, { sus: true })),
      only(chordOn(fifth, { seventh: true })),
      only(scale.home),
    ],
    { from: start, pair },
  );
  const chords = [start, ...path.map((p) => p.v)];
  const beat = Math.min(MAX_CHORD_SEC, Math.max(MIN_CHORD_SEC, 240 / (from.tempo + to.tempo)));
  let at = 0;
  const notes = chords.flatMap((chord, i) => {
    const [a, b] = [at, (at += WEIGHTS[i] * beat)];
    return chord.flatMap((midi, v) => (chord.indexOf(midi) < v ? [] : { voice: VOICES[v], midi, startSec: a, endSec: chords[i + 1]?.[v] === midi ? b - LIFT_SEC : b }));
  });
  return { chords, notes, seconds: at };
}
