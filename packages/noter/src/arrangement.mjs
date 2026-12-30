// Arrangerer satsen for piano og band. Alle toner er toner som allerede klinger i satsen, så harmonien er
// alltid komponistens. Tider er i fjerdedeler, som i sang.mjs. `vel` er anslaget, 0–1.

const EPS = 1e-6;
const at = (a, b) => Math.abs(a - b) < EPS;

/** Tonen en stemme holder ved `t`. */
const sounding = (notes, t) => notes.find((n) => n.start <= t + EPS && n.start + n.dur > t + EPS);

/**
 * Pianoet spiller de fire stemmene, med melodien tydeligst. Der alle holder, brytes akkorden i
 * mellomstemmene, for en pianotone dør ut mens orgeltonen blir stående.
 */
export function pianoPart(song, { melodi, bass, tempo }, { withBass }) {
  const out = [];
  for (const n of song.notes) {
    if (n.voice === melodi) out.push({ ...n, vel: 0.95, role: "melody" });
    else if (n.voice === bass) {
      // Bandet har bassgitar. Da spiller venstre hånd svakere, og uten oktaven under.
      out.push({ ...n, vel: withBass ? 0.35 : 0.55, role: "bass" });
      if (!withBass && n.dur >= 1 && n.midi - 12 >= 28) out.push({ ...n, midi: n.midi - 12, vel: 0.45, role: "bass" });
    } else out.push({ ...n, vel: 0.42, role: "inner" });
  }
  const inner = Object.values(Object.groupBy(song.notes.filter((n) => n.voice !== melodi && n.voice !== bass), (n) => n.voice));
  const step = tempo >= 100 ? 1 : 0.5;
  const starts = song.notes.map((n) => n.start);
  let turn = 0;
  for (let t = 0; t < song.length - song.measure; t += step) {
    if (starts.some((s) => at(s, t)) || song.phrases.some((p) => p > t - EPS && p < t + step - EPS)) continue;
    const held = inner.map((v) => sounding(v, t)).filter(Boolean);
    if (held.length === 0) continue;
    const n = held[turn++ % held.length];
    out.push({ voice: "brutt", midi: n.midi, start: t, dur: Math.min(step * 2, n.start + n.dur - t), vel: 0.27, role: "inner" });
  }
  // To stemmer på samme tangent er ett anslag: det sterkeste og lengste.
  const keys = new Map();
  for (const n of out) {
    const k = `${n.midi}@${n.start.toFixed(4)}`;
    const old = keys.get(k);
    keys.set(k, old ? { ...(n.vel > old.vel ? n : old), dur: Math.max(n.dur, old.dur) } : n);
  }
  return [...keys.values()].sort((a, b) => a.start - b.start);
}

/** Hvor i takten bassen og trommene slår. `light` og `full` er hi-hat, `again` er nye bassanslag og `push` ekstra stortromme. */
function groove(measure) {
  if (measure === 6) return { kick: [0], snare: [3], light: [0, 1, 2, 3, 4, 5], full: [0, 1, 2, 3, 4, 5], again: [3, 5], push: [] };
  if (measure === 3) return { kick: [0], snare: [2], light: [0, 1, 2], full: [0, 1, 2], again: [2], push: [] };
  if (measure === 2) return { kick: [0], snare: [1], light: [0, 1], full: [0, 0.5, 1, 1.5], again: [1], push: [] };
  if (measure === 4) return { kick: [0, 2], snare: [1, 3], light: [0, 1, 2, 3], full: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], again: [2, 3.5], push: [2.5] };
  throw new Error(`Har ikke noe komp for ${measure} fjerdedeler i takten`);
}

const barsOf = (song) => song.downbeats.map((from, i) => ({ from, to: song.downbeats[i + 1] ?? song.length }));

/** 0 = forspill, 1 = rolig vers, 2 = fullt, 3 = siste vers. */
export function intensity(song, t) {
  const v = song.verses.findLastIndex((s) => s <= t + EPS);
  if (v < 0) return 0;
  if (v === song.verses.length - 1) return 3;
  return v === 0 ? 1 : 2;
}

/** Bassgitaren følger bassstemmen, en oktav ned når den ligger høyt, og slår an på nytt på tunge slag. */
export function bassPart(song, { bass }) {
  const line = song.notes.filter((n) => n.voice === bass);
  const g = groove(song.measure);
  const out = [];
  for (const n of line) if (intensity(song, n.start) > 0) out.push({ midi: n.midi, start: n.start, vel: 0.85 });
  for (const b of barsOf(song)) {
    if (intensity(song, b.from) === 0 || b.to >= song.length - EPS) continue;
    for (const p of g.again) {
      const t = b.from + p;
      const n = sounding(line, t);
      if (t < b.to - EPS && n && !at(n.start, t) && t - n.start >= 1 - EPS) out.push({ midi: n.midi, start: t, vel: 0.6 });
    }
  }
  out.sort((a, b) => a.start - b.start);
  return out.map((n, i) => {
    const own = sounding(line, n.start);
    return { ...n, midi: n.midi > 45 ? n.midi - 12 : n.midi, dur: Math.min((out[i + 1]?.start ?? Infinity) - n.start, own.start + own.dur - n.start) };
  });
}

/** Trommene: lett hi-hat og kantslag i første vers, fullt komp siden, og et brekk inn mot hvert nytt vers. */
export function drumPart(song) {
  const g = groove(song.measure);
  const hits = [];
  const hit = (kind, start, vel) => hits.push({ kind, start, vel });
  const bars = barsOf(song);
  bars.forEach((b, i) => {
    const level = intensity(song, b.from);
    const last = i === bars.length - 1;
    if (level === 0) return;
    if (last) {
      // Siste takt: ett slag, og så får akkorden klinge.
      hit("kick", b.from, 0.8);
      hit("crash", b.from, 0.5);
      return;
    }
    const inBar = (p) => b.from + p < b.to - EPS;
    const next = bars[i + 1];
    const fill = intensity(song, next.from) !== level || song.verses.some((v) => v > b.from + EPS && v <= next.from + EPS);
    const fillFrom = fill ? song.measure - 1 : Infinity;
    const newVerse = i > 0 && level > 1 && song.verses.some((v) => v > bars[i - 1].from + EPS && v <= b.from + EPS);
    if (newVerse) hit("crash", b.from, level === 3 ? 0.6 : 0.45);
    for (const p of g.kick) if (inBar(p)) hit("kick", b.from + p, level === 1 ? 0.6 : 0.85);
    if (level === 3) for (const p of g.push) if (inBar(p)) hit("kick", b.from + p, 0.55);
    for (const p of g.snare) if (inBar(p) && p < fillFrom) hit(level === 1 ? "rim" : "snare", b.from + p, level === 1 ? 0.5 : level === 2 ? 0.6 : 0.75);
    for (const p of level === 1 ? g.light : g.full) {
      if (inBar(p) && p < fillFrom) hit("hat", b.from + p, (Number.isInteger(p) ? 0.5 : 0.32) * (level === 1 ? 0.7 : 1));
    }
    if (fill) [0, 0.25, 0.5, 0.75].forEach((p, k) => inBar(fillFrom + p) && hit(k < 2 ? "snare" : "tom", b.from + fillFrom + p, 0.35 + 0.1 * k));
  });
  return hits.sort((a, b) => a.start - b.start);
}
