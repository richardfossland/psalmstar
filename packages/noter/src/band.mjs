// Piano, bassgitar og trommer, laget av sinuskurver og sus. Ingen samplinger, så lyden er vår egen.
import { hz, random, RATE, room } from "./orgel.mjs";

const TAU = 2 * Math.PI;

/**
 * Legger en dempet sinus til i `buf`. `amp` faller til en tusendel på `t60` sekunder, og `release` brukes
 * etter `end`. Regnes med en roterende viser, som er mye raskere enn Math.sin.
 */
function partial(buf, { f, amp, t60, start, end, release, gl, gr, phase = 0, attack = 0.002 }) {
  if (f > RATE * 0.42) return;
  const a = Math.round(start * RATE);
  const b = Math.round(end * RATE);
  const n = Math.min(buf[0].length, b + Math.round(release * RATE));
  const w = (TAU * f) / RATE;
  const d = 10 ** (-3 / (t60 * RATE));
  const r = 10 ** (-3 / (release * RATE));
  const up = Math.max(1, attack * RATE);
  let c = Math.cos(w) * d;
  let s = Math.sin(w) * d;
  let x = Math.cos(phase) * amp;
  let y = Math.sin(phase) * amp;
  for (let i = a; i < n; i++) {
    if (i === b) {
      c *= r;
      s *= r;
    }
    const v = i - a < up ? (y * (i - a)) / up : y;
    buf[0][i] += v * gl;
    buf[1][i] += v * gr;
    const nx = x * c - y * s;
    y = x * s + y * c;
    x = nx;
  }
}

function pianoNote(buf, n, noise) {
  // Melodien skal ligge foran bass og trommer, så den er lett å synge etter.
  const level = n.role === "melody" ? 1.35 : 1;
  const f0 = hz(n.midi);
  // Strengene er litt stive, så overtonene ligger litt høyt. Hardere anslag gir lysere klang.
  const stiff = 0.00035 * 2 ** ((n.midi - 60) / 14);
  const ring = 8 * 2 ** ((60 - n.midi) / 20);
  const pan = 0.5 + Math.max(-0.22, Math.min(0.22, (n.midi - 60) / 90));
  const count = Math.min(16, Math.floor(9000 / f0));
  const dull = 0.34 - 0.2 * n.vel + (n.midi - 60) * 0.004;
  for (let k = 1; k <= count; k++) {
    const f = k * f0 * Math.sqrt(1 + stiff * k * k);
    const strike = 0.25 + 0.75 * Math.abs(Math.sin((Math.PI * k) / 8.3));
    const amp = 0.7 * level * n.vel * strike * k ** -0.7 * Math.exp(-dull * (k - 1));
    const o = { f, amp, start: n.startSec, end: n.endSec, release: 0.22, gl: 1 - pan, gr: pan };
    // Tonen dør i to trinn: et raskt fall, og så en rolig etterklang.
    partial(buf, { ...o, amp: amp * 0.6, t60: (ring * 0.45) / (1 + 0.3 * (k - 1)) });
    partial(buf, { ...o, amp: amp * 0.4, t60: (ring * 1.5) / (1 + 0.2 * (k - 1)) });
  }
  // Hammeren mot strengen.
  const a = Math.round(n.startSec * RATE);
  let low = 0;
  for (let i = 0; i < 0.018 * RATE && a + i < buf[0].length; i++) {
    low += (noise() - low) * 0.18;
    const v = low * 0.3 * n.vel * (1 - i / (0.018 * RATE));
    buf[0][a + i] += v;
    buf[1][a + i] += v;
  }
}

function bassNote(buf, n) {
  const f0 = hz(n.midi);
  for (let k = 1; k <= 9; k++) {
    const amp = 0.52 * n.vel * k ** -0.9 * Math.exp(-0.16 * (k - 1)) * (0.3 + 0.7 * Math.abs(Math.sin(Math.PI * k * 0.21)));
    partial(buf, { f: f0 * k, amp, t60: 4.5 / (1 + 0.55 * (k - 1)), start: n.startSec, end: n.endSec, release: 0.07, gl: 0.5, gr: 0.5, attack: 0.005 });
  }
}

/** Én tromme: `body` er en tone som synker, `hiss` er sus der de mørke tonene er tatt bort. */
const DRUMS = {
  kick: { from: 125, to: 47, sweep: 0.035, decay: 0.28, body: 0.72, hiss: 0.05, hissDecay: 0.012, cut: 0.2, pan: 0.5 },
  snare: { from: 235, to: 182, sweep: 0.02, decay: 0.13, body: 0.4, hiss: 0.6, hissDecay: 0.17, cut: 0.35, pan: 0.52 },
  rim: { from: 1750, to: 1650, sweep: 0.01, decay: 0.035, body: 0.3, hiss: 0.12, hissDecay: 0.02, cut: 0.5, pan: 0.56 },
  tom: { from: 165, to: 98, sweep: 0.06, decay: 0.3, body: 0.6, hiss: 0.06, hissDecay: 0.03, cut: 0.2, pan: 0.36 },
  hat: { from: 0, to: 0, sweep: 1, decay: 0.01, body: 0, hiss: 0.24, hissDecay: 0.055, cut: 0.85, pan: 0.66 },
  crash: { from: 0, to: 0, sweep: 1, decay: 0.01, body: 0, hiss: 0.24, hissDecay: 1.7, cut: 0.7, pan: 0.4 },
};

function drumHit(buf, h, noise) {
  const d = DRUMS[h.kind];
  const a = Math.round(h.startSec * RATE);
  const len = Math.min(buf[0].length - a, Math.round(Math.max(d.decay, d.hissDecay) * 1.6 * RATE));
  let ph = 0;
  let low = 0;
  let low2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / RATE;
    ph += (TAU * (d.to + (d.from - d.to) * Math.exp(-t / d.sweep))) / RATE;
    const x = noise();
    low += (x - low) * d.cut;
    low2 += (x - low - low2) * d.cut;
    const v = h.vel * (Math.sin(ph) * d.body * Math.exp((-5 * t) / d.decay) + (x - low - low2) * d.hiss * Math.exp((-5 * t) / d.hissDecay)) * Math.min(1, i / 30);
    buf[0][a + i] += v * (1 - d.pan) * 2;
    buf[1][a + i] += v * d.pan * 2;
  }
}

/** Snittstyrke (RMS), valgt så piano og band er omtrent like sterke som orgelet. */
const LOUDNESS = 0.185;
/** Lyden er urørt opp til 0,6. Toppene over det rundes av mot 1. */
const soft = (x) => (Math.abs(x) <= 0.6 ? x : Math.sign(x) * (0.6 + 0.4 * Math.tanh((Math.abs(x) - 0.6) / 0.4)));

const buffers = (n) => [new Float32Array(n), new Float32Array(n)];

/**
 * Tider i sekunder. Uten bass og trommer er dette pianoet alene.
 * @param parts `{ piano: {midi, vel, startSec, endSec}[], bass?: (samme), drums?: {kind, vel, startSec}[] }`
 */
export function renderBand({ piano, bass = [], drums = [] }, { seconds }) {
  const n = Math.ceil(seconds * RATE);
  const keys = buffers(n);
  const rest = buffers(n);
  const noise = random(11);
  for (const x of piano) pianoNote(keys, x, noise);
  for (const x of bass) bassNote(rest, x);
  for (const x of drums) drumHit(rest, x, noise);
  // Pianoet står i rommet. Bass og trommer er nesten tørre, så rytmen er lett å følge.
  const hall = { seconds: 1.5, wet: 0.13 };
  const left = room(keys[0], keys[1], 0, hall);
  const right = room(keys[1], keys[0], 23, hall);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    left[i] += rest[0][i];
    right[i] += rest[1][i];
    sum += left[i] ** 2 + right[i] ** 2;
  }
  // Samme styrke i alle sanger, omtrent som orgelet. Toppene fra anslagene rundes av.
  const drive = sum > 0 ? LOUDNESS / Math.sqrt(sum / (2 * n)) : 0;
  for (let i = 0; i < n; i++) {
    left[i] = soft(left[i] * drive);
    right[i] = soft(right[i] * drive);
  }
  return { left, right, rate: RATE };
}
