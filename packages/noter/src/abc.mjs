// Leser den delen av ABC-formatet som Open Hymnal bruker: stemmer (`[V: S1V1]`), toner med fortegn,
// lengder, buer og bindebuer. Ukjente tegn gir feil, så ingenting forsvinner stille.
// Tid regnes i fjerdedeler fra starten av satsen.

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ["F", "C", "G", "D", "A", "E", "B"];
const KEYS = { Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7 };

function keyAccidentals(key) {
  const n = KEYS[key];
  if (n === undefined) throw new Error(`Ukjent toneart: ${key}`);
  const acc = {};
  if (n > 0) for (const s of SHARPS.slice(0, n)) acc[s] = 1;
  if (n < 0) for (const s of [...SHARPS].reverse().slice(0, -n)) acc[s] = -1;
  return acc;
}

function parseLength(s) {
  // "", "2", "3/2", "/", "/2", "//"
  const m = /^(\d*)(\/*)(\d*)$/.exec(s);
  const num = m[1] ? Number(m[1]) : 1;
  const den = m[3] ? Number(m[3]) : 2 ** m[2].length;
  return num / den;
}

/**
 * Første slag i hver hele takt. Salmebøker setter også taktstrek midt i en takt, der en linje slutter, så
 * vi teller hele takter fra opptakten og krever at det står en strek på hver av dem.
 */
function downbeatsOf(lines, measure, length) {
  if (measure === null) return [];
  const first = lines[1] !== undefined && lines[1] < measure - 1e-6 ? lines[1] : 0;
  const out = [];
  for (let t = first; t < length - 1e-6; t += measure) {
    if (!lines.some((x) => Math.abs(x - t) < 1e-6)) throw new Error(`Ingen taktstrek ved ${t}`);
    out.push(t);
  }
  return out;
}

/**
 * @returns {{ voices: Record<string, {start:number,dur:number,midi:number,group:number}[]>, length: number,
 *   introFrom: number|null, measure: number|null, downbeats: number[] }} `group` er felles for toner som deler stavelse (bue eller bjelke).
 *   Bundne toner er slått sammen til én, og `written` er antallet i notene.
 */
export function parseAbc(abc) {
  const field = (k) => new RegExp(`^${k}:\\s*([^%\\n]*)`, "m").exec(abc)?.[1].trim();
  const [ln, ld] = (field("L") ?? "1/4").split("/").map(Number);
  const unit = (4 * ln) / ld;
  const key = keyAccidentals(field("K"));
  const music = {};
  for (const line of abc.split("\n")) {
    const m = /^\[V:\s*(\S+?)\]\s*(.*)$/.exec(line);
    if (m) music[m[1]] = `${music[m[1]] ?? ""} ${m[2].replace(/%.*$/, "")}`;
  }
  const [beats, beatUnit] = (field("M") ?? "").split("/").map(Number);
  const measure = beatUnit ? (4 * beats) / beatUnit : null; // uten taktart er satsen fri, og har ingen enere
  const barLines = new Set([0]);
  const voices = {};
  let length = 0;
  let introFrom = null;
  for (const [name, src] of Object.entries(music)) {
    const notes = [];
    let t = 0;
    let acc = {}; // fortegn som varer takten ut, per tone og oktav
    let group = 0;
    let slur = 0;
    let beam = false; // forrige tegn var en kort tone uten mellomrom etter
    let tie = false;
    let soft = false; // stiplet bindebue: to toner som kan synges som én eller to stavelser
    const re = /\[[A-Z]:[^\]]*\]|!([^!]*)!|\.-|([_=^]*)([A-Ga-gxz])([,']*)(\d*\/*\d*)|\|\]|\|\||\||\(|\)|-|\s+|./g;
    for (const m of src.matchAll(re)) {
      const tok = m[0];
      if (m[3]) {
        const dur = parseLength(m[5]) * unit;
        if (m[3] !== "z" && m[3] !== "x") {
          const letter = m[3].toUpperCase();
          const oct = (m[3] === letter ? 0 : 1) + [...m[4]].reduce((o, c) => o + (c === "'" ? 1 : -1), 0);
          const id = `${letter}${oct}`;
          if (m[2]) acc[id] = [...m[2]].reduce((a, c) => a + (c === "^" ? 1 : c === "_" ? -1 : 0), 0);
          const midi = 60 + oct * 12 + STEP[letter] + (acc[id] ?? key[letter] ?? 0);
          const prev = notes.at(-1);
          if (tie) {
            if (prev?.midi !== midi) throw new Error(`Bindebue til en annen tone i ${name} ved ${t}`);
            prev.dur += dur;
            prev.written++;
          } else {
            const joined = prev && (soft || (slur > 0 && prev.slur === slur) || (beam && dur < 1));
            if (!joined) group++;
            notes.push({ start: t, dur, midi, group: joined ? prev.group : group, slur, written: 1 });
          }
        }
        tie = soft = false;
        beam = dur < 1;
        t += dur;
        continue;
      }
      if (tok === "." || tok === "'") continue; // stiplet bue og artikulasjon: buen selv leses under
      if (tok === ".-") soft = true;
      else if (tok === "-") tie = true;
      else if (tok === "(") slur = ++group; // eget nummer, så to buer på rad ikke smelter sammen
      else if (tok === ")") slur = 0;
      else if (tok[0] === "|") {
        acc = {};
        barLines.add(t);
      }
      else if (m[1] === "sintro") introFrom = t;
      else if (/^\s+$/.test(tok)) beam = false;
      else if (m[1] === undefined && tok[0] !== "[") throw new Error(`Ukjent tegn «${tok}» i ${name} ved ${t}`);
      if (tok !== "-" && !/^\s+$/.test(tok)) beam = false;
    }
    voices[name] = notes.map(({ start, dur, midi, group: g, written }) => ({ start, dur, midi, group: g, written }));
    if (length && Math.abs(length - t) > 1e-6) throw new Error(`Stemmene er ulikt lange: ${name} er ${t}, ventet ${length}`);
    length = t;
  }
  return { voices, length, introFrom, measure, downbeats: downbeatsOf([...barLines].sort((a, b) => a - b), measure, length) };
}
