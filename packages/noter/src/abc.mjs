// Leser den delen av ABC-formatet som Open Hymnal bruker: stemmer (`[V: S1V1]`), toner med fortegn,
// lengder, buer og bindebuer. Ukjente tegn gir feil, så ingenting forsvinner stille.
// Tid regnes i fjerdedeler fra starten av satsen.

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ["F", "C", "G", "D", "A", "E", "B"];
const KEYS = { Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7 };

function keyAccidentals(n) {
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
 * @returns {{ voices: Record<string, {start:number,dur:number,midi:number,group:number}[]>, length: number,
 *   introFrom: number|null, fifths: number, chords: {start:number,name:string}[] }} `group` er felles for toner som deler stavelse (bue eller bjelke).
 *   Bundne toner er slått sammen til én, og `written` er antallet i notene.
 */
export function parseAbc(abc) {
  const field = (k) => new RegExp(`^${k}:\\s*([^%\\n]*)`, "m").exec(abc)?.[1].trim();
  const [ln, ld] = (field("L") ?? "1/4").split("/").map(Number);
  const unit = (4 * ln) / ld;
  const fifths = KEYS[field("K")];
  if (fifths === undefined) throw new Error(`Ukjent toneart: ${field("K")}`);
  const key = keyAccidentals(fifths);
  const chords = []; // besifring: "D"
  const music = {};
  for (const line of abc.split("\n")) {
    const m = /^\[V:\s*(\S+?)\]\s*(.*)$/.exec(line);
    if (m) music[m[1]] = `${music[m[1]] ?? ""} ${m[2].replace(/%.*$/, "")}`;
  }
  const voices = {};
  let length = 0;
  let introFrom = null;
  for (const [name, src] of Object.entries(music)) {
    const notes = [];
    const under = []; // tonene under den øverste i akkorder: [EG]
    let t = 0;
    let acc = {}; // fortegn som varer takten ut, per tone og oktav
    let group = 0;
    let slur = 0;
    let beam = false; // forrige tegn var en kort tone uten mellomrom etter
    let tie = false;
    let soft = false; // stiplet bindebue: to toner som kan synges som én eller to stavelser
    const pitch = (marks, step, octaves) => {
      const letter = step.toUpperCase();
      const oct = (step === letter ? 0 : 1) + [...octaves].reduce((o, c) => o + (c === "'" ? 1 : -1), 0);
      const id = `${letter}${oct}`;
      if (marks) acc[id] = [...marks].reduce((a, c) => a + (c === "^" ? 1 : c === "_" ? -1 : 0), 0);
      return 60 + oct * 12 + STEP[letter] + (acc[id] ?? key[letter] ?? 0);
    };
    const re = /\[[A-Z]:[^\]]*\]|"[^"]*"|\[([^\]]+)\]|!([^!]*)!|\.-|([_=^]*)([A-Ga-gxz])([,']*)(\d*\/*\d*)|\|\]|\|\||\||\(|\)|-|\s+|./g;
    for (const m of src.matchAll(re)) {
      const tok = m[0];
      if (m[1]) {
        const held = m[1].includes("-"); // hele akkorden bindes over til den neste
        const text = m[1].replaceAll("-", "");
        const chord = [...text.matchAll(/([_=^]*)([A-Ga-g])([,']*)(\d*\/*\d*)/g)];
        if (chord.map((c) => c[0]).join("") !== text || soft) throw new Error(`Kan ikke lese akkorden ${tok} i ${name} ved ${t}`);
        const dur = parseLength(chord[0][4]) * unit;
        if (chord.some((c) => parseLength(c[4]) * unit !== dur)) throw new Error(`Ulike lengder i akkorden ${tok} i ${name} ved ${t}`);
        const midis = chord.map((c) => pitch(c[1], c[2], c[3])).sort((a, b) => a - b);
        if (tie) {
          const before = [...under.filter((n) => n.start === notes.at(-1)?.start), notes.at(-1)];
          if (before.map((n) => n?.midi).join() !== midis.join()) throw new Error(`Bindebue til en annen akkord i ${name} ved ${t}`);
          for (const n of before) (n.dur += dur), n.written++;
        } else {
          const prev = notes.at(-1);
          const joined = slur > 0 && prev?.slur === slur;
          const note = { start: t, dur, group: joined ? prev.group : ++group, slur, written: 1 };
          notes.push({ ...note, midi: midis.pop() });
          under.push(...midis.map((midi) => ({ ...note, midi })));
        }
        tie = held;
        beam = false;
        t += dur;
        continue;
      }
      if (m[4]) {
        const dur = parseLength(m[6]) * unit;
        if (m[4] !== "z" && m[4] !== "x") {
          const midi = pitch(m[3], m[4], m[5]);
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
      else if (tok[0] === '"') chords.push({ start: t, name: tok.slice(1, -1) });
      else if (tok[0] === "|") acc = {};
      else if (m[2] === "sintro") introFrom = t;
      else if (/^\s+$/.test(tok)) beam = false;
      else if (m[2] === undefined && tok[0] !== "[") throw new Error(`Ukjent tegn «${tok}» i ${name} ved ${t}`);
      if (tok !== "-" && !/^\s+$/.test(tok)) beam = false;
    }
    const plain = ({ start, dur, midi, group: g, written }) => ({ start, dur, midi, group: g, written });
    voices[name] = notes.map(plain);
    // «S2» er to stemmer på én linje: `S2` er den øverste og `S2b` den nederste. Der de møtes, synger begge.
    if (under.length > 0) {
      const alone = /V\d$/.test(name) ? [] : notes.filter((n) => !under.some((u) => u.start === n.start));
      voices[`${name}b`] = [...under, ...alone].sort((a, b) => a.start - b.start).map(plain);
    }
    if (length && Math.abs(length - t) > 1e-6) throw new Error(`Stemmene er ulikt lange: ${name} er ${t}, ventet ${length}`);
    length = t;
  }
  return { voices, length, introFrom, fifths, chords };
}
