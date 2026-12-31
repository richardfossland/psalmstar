// Firstemt stemmeføring: finner den mykeste veien gjennom en rekke akkorder. Brukes til å sette akkorder til
// melodier som bare har besifring, og til orgelovergangene i potpurriet (`overgang.mjs`).

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (name) => (STEP[name[0]] + (name[1] === "#" ? 1 : name[1] === "b" ? 11 : 0)) % 12;

/** Akkorden på en grunntone. `pcs` er grunntone, ters (eller kvart), kvint og eventuell septim. */
export function chordOn(root, { minor = false, seventh = false, sus = false, bass = root } = {}) {
  const pcs = [0, sus ? 5 : minor ? 3 : 4, 7, ...(seventh ? [10] : [])].map((x) => (root + x) % 12);
  return { pcs, bass, minor, seventh };
}

/** «D», «Em», «A7», «A7/C#», «Gsus4» */
export function parseChord(name) {
  const m = /^([A-G][#b]?)(m)?(7)?(sus4)?(?:\/([A-G][#b]?))?$/.exec(name);
  if (!m) throw new Error(`Ukjent akkord: ${name}`);
  const root = pcOf(m[1]);
  return chordOn(root, { minor: !!m[2], seventh: !!m[3], sus: !!m[4], bass: m[5] ? pcOf(m[5]) : root });
}

const RANGE = [[38, 59], [47, 67], [52, 74], [59, 81]]; // bass, tenor, alt, sopran
const COMFORT = [[41, 55], [51, 65], [57, 71], [60, 79]];
const inRange = (pcs, [lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((n) => pcs.includes(n % 12));

/** Alle måter å legge akkorden på. `sop` er låst når melodien bestemmer, og alten holder seg under `roof`. */
function voicings(chord, { sop, roof = Infinity } = {}) {
  const out = [];
  const [root, third, fifth, seventh] = chord.pcs;
  for (const s of sop === undefined ? inRange(chord.pcs, RANGE[3]) : [sop])
    for (const a of inRange(chord.pcs, RANGE[2])) {
      if (a >= s || a >= roof || s - a > 12) continue;
      for (const t of inRange(chord.pcs, RANGE[1])) {
        if (t >= a || a - t > 12) continue;
        for (const b of inRange([chord.bass], RANGE[0])) {
          if (b >= t) continue;
          const v = [b, t, a, s];
          const count = (pc) => v.filter((n) => n % 12 === pc).length;
          if (!count(third) || !count(root) || (seventh !== undefined && !count(seventh))) continue;
          let cost = count(fifth) ? 0 : 1.5;
          cost += (count(third) - 1) * (seventh !== undefined ? 8 : 2);
          if (seventh !== undefined) cost += (count(seventh) - 1) * 8;
          v.forEach((n, i) => (cost += 0.4 * Math.max(0, COMFORT[i][0] - n, n - COMFORT[i][1])));
          out.push({ v, chord, cost });
        }
      }
    }
  return out;
}

/** Hvor hardt det er å gå fra én samklang til den neste. */
function moveCost(p, n) {
  let cost = 0;
  for (let i = 0; i < 4; i++) {
    const d = Math.abs(n.v[i] - p.v[i]);
    cost += i === 0 ? d * 0.3 + (d > 7 ? 3 : 0) + (d > 12 ? 8 : 0) : i === 3 ? d * 0.3 : d + (d > 5 ? 4 : 0);
    if (i > 0 && (n.v[i] < p.v[i - 1] || n.v[i - 1] > p.v[i])) cost += 3; // stemmene krysser hverandre
    // Septimen vil ned, og ledetonen opp.
    if (p.chord?.seventh && p.v[i] % 12 === p.chord.pcs[3] && ![0, 1, 2].includes(p.v[i] - n.v[i])) cost += 6;
    if (p.chord?.seventh && i < 3 && p.v[i] % 12 === p.chord.pcs[1] && ![0, 1].includes(n.v[i] - p.v[i])) cost += 2;
    // Parallelle oktaver og kvinter
    for (let j = 0; j < i; j++) {
      const was = (p.v[i] - p.v[j]) % 12;
      if ((was === 0 || was === 7) && was === (n.v[i] - n.v[j]) % 12 && p.v[i] !== n.v[i] && p.v[j] !== n.v[j]) cost += 25;
    }
  }
  return cost;
}

/**
 * Billigste vei gjennom alle stegene.
 * @param steps `{ chords: { chord, cost? }[], sop?, roof? }` per steg. Flere akkorder betyr at veien velger.
 * @param {{ from?: number[], pair?: (a, b) => number }} opts `from` er samklangen før, `pair` et tillegg for to akkorder på rad
 * @returns {{ v: number[], chord: object }[]} bass, tenor, alt og sopran per steg
 */
export function leadVoices(steps, { from, pair } = {}) {
  let front = from ? [{ v: from, chord: null, cost: 0, total: 0, prev: null }] : null;
  for (const [i, step] of steps.entries()) {
    const next = step.chords.flatMap(({ chord, cost = 0 }) => voicings(chord, step).map((x) => ({ ...x, cost: x.cost + cost })));
    if (next.length === 0) throw new Error(`Ingen samklang passer i steg ${i + 1}`);
    for (const n of next) {
      n.total = Infinity;
      if (!front) n.total = n.cost;
      for (const p of front ?? []) {
        const total = p.total + n.cost + moveCost(p, n) + (pair && p.chord ? pair(p.chord, n.chord) : 0);
        if (total < n.total) [n.total, n.prev] = [total, p];
      }
    }
    front = next;
  }
  const path = [];
  for (let at = front.reduce((a, b) => (b.total < a.total ? b : a)); at && at.chord; at = at.prev) path.unshift({ v: at.v, chord: at.chord });
  return path;
}

/** Legger alt, tenor og bass til en melodi med besifring. Hver besifring er ett nytt anslag. */
export function harmonise(abc, melody) {
  const notes = abc.voices[melody];
  const spans = abc.chords.map((c, i) => ({ ...c, end: abc.chords[i + 1]?.start ?? abc.length }));
  if (abc.introFrom !== null && !spans.some((s) => s.start === abc.introFrom)) throw new Error("Forspillet må starte på en besifring");
  const path = leadVoices(
    spans.map((s) => {
      const over = notes.filter((n) => n.start < s.end - 1e-6 && n.start + n.dur > s.start + 1e-6).map((n) => n.midi);
      if (over.length === 0) throw new Error(`Ingen melodi over ${s.name} ved ${s.start}`);
      return { chords: [{ chord: parseChord(s.name) }], sop: over[0], roof: Math.min(...over) };
    }),
  );
  const voice = (i) => spans.map((s, k) => ({ start: s.start, dur: s.end - s.start, midi: path[k].v[i], group: k + 1, written: 1 }));
  return { ...abc, voices: { ...abc.voices, S1V2: voice(2), S2V1: voice(1), S2V2: voice(0) } };
}
