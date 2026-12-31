// Et lite pipeorgel, laget av sinuskurver. Ingen samplinger, så lyden er vår egen.
// Hver tone er summen av noen piperekker (8', 4', 2' …) som er litt ustemte mot hverandre, med et lite
// pust i ansatsen. Til slutt legges rommet på.

const DEFAULT_RATE = 44_100;
const TABLE = 4096;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function table(partials) {
  const t = new Float32Array(TABLE + 1);
  partials.forEach((a, k) => {
    for (let i = 0; i <= TABLE; i++) t[i] += a * Math.sin((2 * Math.PI * (k + 1) * i) / TABLE + k * 1.3);
  });
  return t;
}
const PRINCIPAL = table([1, 0.5, 0.32, 0.18, 0.12, 0.07, 0.04, 0.025]);
const FLUTE = table([1, 0.08, 0.16, 0.02, 0.04]);
const DARK = table([1, 0.35, 0.12, 0.05]);

/**
 * ratio = forhold til 8', cents = ustemthet. Piper i samme leie skal ha 0 og starte i takt (se `ph`), ellers
 * slår de hverandre ut, og melodien forsvinner. Bevegelsen i klangen kommer fra de lysere pipene.
 */
const MANUAL = [
  { wave: PRINCIPAL, ratio: 1, gain: 0.5, cents: 0 },
  { wave: FLUTE, ratio: 1, gain: 0.35, cents: 0 },
  { wave: PRINCIPAL, ratio: 2, gain: 0.24, cents: -1.5 },
  { wave: FLUTE, ratio: 4, gain: 0.08, cents: 1 },
];
/** Melodien får en ekstra stemme, så den er lett å følge. */
const SOLO = [...MANUAL, { wave: PRINCIPAL, ratio: 1, gain: 0.45, cents: 0 }, { wave: FLUTE, ratio: 2, gain: 0.28, cents: 2 }];
const PEDAL = [...MANUAL.slice(0, 2), { wave: DARK, ratio: 0.5, gain: 0.6, cents: 0 }];

/** Rolig pseudotilfeldighet, så samme kjøring gir samme fil. */
function random(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

/**
 * @param notes `{ voice, midi, startSec, endSec }`
 * `rate` må være den samme som lyden skal spilles i.
 * @returns {{ left: Float32Array, right: Float32Array, rate: number }}
 */
export function renderOrgan(notes, { seconds, melody, bass, wet, rate: RATE = DEFAULT_RATE }) {
  const n = Math.ceil(seconds * RATE);
  const dry = [new Float32Array(n), new Float32Array(n)];
  const noise = random(7);
  for (const note of notes) {
    const ranks = note.voice === melody ? SOLO : note.voice === bass ? PEDAL : MANUAL;
    const a = Math.round(note.startSec * RATE);
    const b = Math.round(note.endSec * RATE);
    const attack = 0.045 * RATE;
    const release = 0.09 * RATE;
    const end = Math.min(n, b + Math.round(release));
    // Pipene står fordelt i bredden: annenhver halvtone på hver side.
    const pan = 0.5 + (note.midi % 2 ? 0.18 : -0.18);
    const level = note.midi < 48 ? 1.15 : 1;
    let breath = 0;
    for (const r of ranks) {
      const f = hz(note.midi) * r.ratio * 2 ** (r.cents / 1200);
      const step = (f / RATE) * TABLE;
      let ph = (note.midi * 977 + r.ratio * 313) % TABLE;
      for (let i = a; i < end; i++) {
        const j = ph | 0;
        const s = r.wave[j] + (r.wave[j + 1] - r.wave[j]) * (ph - j);
        ph += step;
        if (ph >= TABLE) ph -= TABLE;
        const up = Math.min(1, (i - a) / attack);
        const env = up * up * (3 - 2 * up) * (i < b ? 1 : 1 - (i - b) / release);
        const v = s * env * r.gain * level;
        dry[0][i] += v * (1 - pan);
        dry[1][i] += v * pan;
      }
    }
    for (let i = a; i < Math.min(end, a + 0.07 * RATE); i++) {
      breath += (noise() - breath) * 0.25;
      const v = breath * 0.1 * (1 - (i - a) / (0.07 * RATE));
      dry[0][i] += v * (1 - pan);
      dry[1][i] += v * pan;
    }
  }
  return { left: room(dry[0], dry[1], 0, { wet, rate: RATE }), right: room(dry[1], dry[0], 23, { wet, rate: RATE }), rate: RATE };
}

/** Kirkerommet: åtte ekkolinjer som mates inn i hverandre (FDN), med demping av de lyse tonene. */
function room(near, far, offset, { seconds = 2.2, wet = 0.22, rate: RATE }) {
  const sizes = [1559, 1801, 2081, 2389, 2713, 3061, 3467, 3911].map((x) => Math.round(((x + offset) * RATE) / DEFAULT_RATE));
  const lines = sizes.map((s) => new Float32Array(s));
  const pos = sizes.map(() => 0);
  const low = sizes.map(() => 0);
  const gains = sizes.map((s) => 10 ** ((-3 * s) / (seconds * RATE)));
  const out = new Float32Array(near.length);
  const pre = Math.round(0.018 * RATE);
  for (let i = 0; i < near.length; i++) {
    const input = i >= pre ? (near[i - pre] * 0.7 + far[i - pre] * 0.3) * 0.35 : 0;
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      low[k] += (lines[k][pos[k]] - low[k]) * 0.45;
      sum += low[k];
    }
    for (let k = 0; k < 8; k++) {
      lines[k][pos[k]] = input + (low[k] - sum / 4) * gains[k];
      if (++pos[k] === sizes[k]) pos[k] = 0;
    }
    out[i] = near[i] + sum * wet;
  }
  return out;
}

/** Styrken som legger toppen på `peak`. */
export function gainOf({ left, right }, peak = 0.7) {
  let max = 0;
  for (let i = 0; i < left.length; i++) max = Math.max(max, Math.abs(left[i]), Math.abs(right[i]));
  return max > 0 ? peak / max : 0;
}

/** 16-bits stereo-WAV, jevnet ut så toppen ligger på `peak`. */
export function toWav(sound, peak = 0.7) {
  const { left, right, rate } = sound;
  const g = gainOf(sound, peak);
  const buf = Buffer.alloc(44 + left.length * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + left.length * 4, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(left.length * 4, 40);
  for (let i = 0; i < left.length; i++) {
    buf.writeInt16LE(Math.round(left[i] * g * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(right[i] * g * 32767), 46 + i * 4);
  }
  return buf;
}
