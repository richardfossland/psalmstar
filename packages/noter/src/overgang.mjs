// Orgelovergangen mellom to sanger i et potpurri: organisten går fra slutten av den ene gjennom en akkord toneartene
// er felles om, og lander i den neste. Akkordene og pynten improviseres, så ingen overgang er lik den forrige.
// Kjøres i nettleseren.
import { chordOn, leadVoices } from "./stemmer.mjs";

const VOICES = ["bass", "tenor", "alt", "sopran"];
/** Omtrent så lenge varer overgangen. Den går i takten til den neste sangen, så lengden rundes av til hele åttedeler. */
const ABOUT_SEC = 5.2;
/** Hver akkords andel av tida. Den siste får ligge. */
const WEIGHTS = [1, 1, 0.8, 0.9, 1.4];
const LIFT_SEC = 0.05;
/** Raskere enn dette blir løpene rotete. */
const MIN_RUN_SEC = 0.15;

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

/** Tonene som ligger mellom to toner i skalaen, i rekkefølge. */
function between(a, b, scale) {
  const out = [];
  const dir = Math.sign(b - a);
  for (let n = a + dir; dir && n !== b; n += dir) if (scale.includes(n % 12)) out.push(n);
  return out;
}

/** Pynten på vei fra en tone til den neste: gjennomgang, løp eller en vending om nabotonen. */
function ornament(a, b, scale, random) {
  const walk = between(a, b, scale);
  if (walk.length) return walk.slice(-3);
  let up = a + 1;
  while (!scale.includes(up % 12)) up++;
  let down = a - 1;
  while (!scale.includes(down % 12)) down--;
  if (a === b) return random() < 0.5 ? [up, a] : [down, a];
  return b < a ? [up] : [down];
}

/**
 * @param from `{ last }`: samklangen den første sangen slutter på
 * @param to `{ key, minor, tempo }`: tonearten og tempoet til den neste
 * @param {() => number} random
 * @returns {{ chords: number[][], notes: { voice: string, midi: number, startSec: number, endSec: number }[], seconds: number }}
 */
export function bridge(from, to, random = Math.random) {
  const start = fourVoices(from.last);
  const scale = scaleChords(to);
  const fifth = (to.key + 7) % 12;
  const whim = (chord, cost = 0) => ({ chord, cost: cost + random() * 3 });
  const delay = [chordOn(fifth, { sus: true }), chordOn(to.key, { minor: to.minor, bass: fifth }), ...scale.before];
  const path = leadVoices(
    [
      // Vendepunktet: helst en akkord fra den nye tonearten, men en fjern toneart kan trenge en omvei.
      {
        chords: TRIADS.map((chord) =>
          whim(chord, (scale.all.some((c) => c.pcs.every((x, i) => x === chord.pcs[i])) ? 0 : 3) + [9, 2, 0, 3][chord.pcs.filter((x) => start.some((n) => n % 12 === x)).length]),
        ),
      },
      { chords: scale.before.map((chord) => whim(chord)) },
      { chords: [{ chord: delay[Math.floor(random() * delay.length)] }] },
      { chords: [{ chord: chordOn(fifth, { seventh: true }) }] },
      { chords: [{ chord: scale.home }] },
    ],
    { from: start, pair },
  );
  const chords = path.map((p) => p.v);

  const unit = 30 / to.tempo;
  const units = Math.max(WEIGHTS.length, Math.round(ABOUT_SEC / unit));
  const sum = WEIGHTS.reduce((a, b) => a + b);
  let part = 0;
  const at = [0, ...WEIGHTS.map((w) => Math.round(((part += w) / sum) * units) * unit)];
  const steps = (to.minor ? [0, 2, 3, 5, 7, 8, 11] : [0, 2, 4, 5, 7, 9, 11]).map((x) => (to.key + x) % 12);

  const notes = [];
  // Den siste akkorden kan brytes nedenfra.
  const roll = random() < 0.5 ? 0.09 : 0;
  const decorated = chords.map(() => (random() < 0.8 ? 3 : random() < 0.6 ? 2 : -1));
  chords.forEach((chord, i) =>
    chord.forEach((midi, v) => {
      if (chord.indexOf(midi) < v) return;
      const a = at[i] + (i === chords.length - 1 ? roll * v : 0);
      const next = chords[i + 1]?.[v];
      const end = next === midi ? at[i + 1] - LIFT_SEC : at[i + 1];
      const add = (m, startSec, endSec) => notes.push({ voice: VOICES[v], midi: m, startSec, endSec });
      const run = next !== undefined && decorated[i] === v ? ornament(midi, next, steps, random) : [];
      // Pynten holder seg over stemmen under og under stemmen over.
      const free = run.every((m) => m > Math.max(chord[v - 1] ?? 0, chords[i + 1][v - 1] ?? 0) && m < Math.min(chord[v + 1] ?? 200, chords[i + 1][v + 1] ?? 200));
      const each = Math.min(unit, ((at[i + 1] - at[i]) * 0.6) / Math.max(1, run.length));
      if (!run.length || !free || each < MIN_RUN_SEC) return add(midi, a, end);
      const from = at[i + 1] - each * run.length;
      add(midi, a, from);
      run.forEach((m, k) => add(m, from + each * k, from + each * (k + 1) - (k === run.length - 1 && m === next ? LIFT_SEC : 0)));
    }),
  );
  return { chords, notes, seconds: at.at(-1) };
}
