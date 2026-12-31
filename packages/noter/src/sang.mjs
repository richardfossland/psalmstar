// Setter sammen noter og tekst til en sang: forspill, vers, linjer med stavelser, og UltraStar-fila.

/**
 * «Den sto-re, *flokk» → stavelser. `*` foran en stavelse gjør den gyllen. `+` foran en stavelse lar den dele
 * tone med stavelsen før, for tekst med flere stavelser enn notene har: «hel-+li-ge». En
 * enslig `=` er en tone orgelet spiller alene, for eksempel en opptakt verset ikke har ord til.
 */
export function syllables(line) {
  return line
    .trim()
    .split(/\s+/)
    .flatMap((word) => {
      const parts = word.split("-");
      return parts.map((p, i) => {
        const [, marks, text] = /^([*+]*)(.*)$/.exec(p);
        return { text, golden: marks.includes("*"), shares: marks.includes("+"), endsWord: i === parts.length - 1 };
      });
    });
}

/** Første del når én tone deles på to stavelser: punktert, eller 2 + 1 i tredelt takt. */
const firstPart = (dur) => (dur === 1.5 ? 1 : dur === 1 ? 0.75 : dur / 2);

/** Fordeler tonene i en gruppe på stavelsene som deler den. */
function shareOut(group, count) {
  if (count === 1) return [group];
  if (group.length >= count) return [...group.slice(0, count - 1).map((n) => [n]), group.slice(count - 1)];
  if (group.length === 1 && count === 2) {
    const [n] = group;
    const d = firstPart(n.dur);
    return [[{ ...n, dur: d }], [{ ...n, start: n.start + d, dur: n.dur - d }]];
  }
  throw new Error(`Kan ikke dele ${group.length} toner på ${count} stavelser`);
}

/** Samme tone to ganger på én stavelse synges som én lang. */
const joinRepeats = (group) =>
  group.reduce((out, n) => {
    const prev = out.at(-1);
    if (prev?.midi === n.midi) out[out.length - 1] = { ...prev, dur: prev.dur + n.dur };
    else out.push(n);
    return out;
  }, []);

/**
 * @param {ReturnType<import("./abc.mjs").parseAbc>} abc
 * @param {{ melodi: string, tempo: number, forspill?: boolean, vers: string[][] }} opts
 * @returns tider i fjerdedeler. `phrases` er pustene, der orgelet slipper tangentene.
 */
export function buildSong(abc, opts) {
  const melody = abc.voices[opts.melodi];
  if (!melody) throw new Error(`Fant ikke stemmen ${opts.melodi}`);
  const groups = [...new Set(melody.map((n) => n.group))].map((g) => melody.filter((n) => n.group === g));

  const passes = []; // hver gjennomspilling: fra, til (i satsen) og hvor den starter i sangen
  let at = 0;
  if (opts.forspill !== false && abc.introFrom !== null) {
    passes.push({ from: abc.introFrom, at });
    at += abc.length - abc.introFrom;
  }
  const lines = [];
  const phrases = [];
  const unsung = []; // melodinoter uten tekst
  const verses = []; // antall linjer, og hvor verset slutter
  for (const [v, verse] of opts.vers.entries()) {
    let i = 0;
    for (const text of verse) {
      const syl = syllables(text);
      if (syl[0].shares) throw new Error(`Vers ${v + 1}: «${text}» kan ikke starte med +`);
      const heads = syl.flatMap((x, k) => (x.shares ? [] : [k]));
      const own = groups.slice(i, i + heads.length);
      i += heads.length;
      if (own.length !== heads.length) throw new Error(`Vers ${v + 1}: for få toner til «${text}»`);
      const shared = own.flatMap((g, h) => shareOut(g, (heads[h + 1] ?? syl.length) - heads[h]));
      const mine = shared.filter((_, k) => syl[k].text !== "=");
      const sung = syl.filter((x) => x.text !== "=");
      unsung.push(...shared.flatMap((g, k) => (syl[k].text === "=" ? g.map((n) => ({ ...n, start: at + n.start })) : [])));
      lines.push(
        mine.map(joinRepeats).flatMap((g, k) =>
          g.map((n, j) => ({
            start: at + n.start,
            dur: n.dur,
            midi: n.midi,
            golden: sung[k].golden,
            text: (j === 0 ? sung[k].text : "~") + (j === g.length - 1 && sung[k].endsWord ? " " : ""),
          })),
        ),
      );
      const last = mine.at(-1).at(-1);
      phrases.push(at + last.start + last.dur);
    }
    if (i !== groups.length) throw new Error(`Vers ${v + 1}: ${groups.length} stavelser i notene, ${i} i teksten`);
    passes.push({ from: 0, at });
    at += abc.length;
    verses.push({ lines: verse.length, end: at });
  }
  const sungFrom = lines.length > 0 ? passes.find((p) => p.from === 0).at : Infinity;
  const notes = Object.entries(abc.voices).flatMap(([voice, ns]) =>
    passes
      // Melodien i versene hentes fra linjene, så orgelet spiller akkurat det som skal synges.
      .filter((p) => voice !== opts.melodi || p.at < sungFrom)
      .flatMap((p) =>
        ns.filter((n) => n.start >= p.from - 1e-6).map((n) => ({ voice, midi: n.midi, start: p.at + n.start - p.from, dur: n.dur })),
      ),
  );
  notes.push(...[...lines.flat(), ...unsung].map((n) => ({ voice: opts.melodi, midi: n.midi, start: n.start, dur: n.dur })));
  if (passes.length > opts.vers.length) phrases.unshift(abc.length - abc.introFrom);
  return { notes, lines, phrases, verses, length: at };
}

/** Det nettleseren trenger for å korte ned sangen og lage overganger til den neste. `ms` gjør fjerdedeler om til tid. */
export function organInfo(abc, song, ms) {
  // Den siste tonen i hver stemme. Melodien kan slutte litt før de andre.
  const last = Object.values(abc.voices).map((v) => v.at(-1).midi).sort((a, b) => a - b);
  const major = (((abc.fifths * 7) % 12) + 12) % 12;
  const minor = last[0] % 12 === (major + 9) % 12;
  return {
    key: minor ? (major + 9) % 12 : major,
    minor,
    last,
    startMs: ms(0),
    verses: song.verses.map((v) => ({ lines: v.lines, endMs: ms(v.end) })),
  };
}

/** UltraStar-tekst. Ett slag er en firedel av en fjerdedel, så `#BPM` er tempoet i fjerdedeler. */
export function toUltraStar(song, { tittel, artist, lyd, tempo, startMs }) {
  const beat = (q) => {
    const b = q * 4;
    if (Math.abs(b - Math.round(b)) > 1e-6) throw new Error(`Noten ved ${q} passer ikke i rutenettet`);
    return Math.round(b);
  };
  const out = ["#VERSION:1.0.0", `#TITLE:${tittel}`, `#ARTIST:${artist}`, `#MP3:${lyd}`, `#BPM:${tempo}`, `#GAP:${startMs}`];
  song.lines.forEach((line, i) => {
    line.forEach((n, k) => {
      // Slipp litt før pusten, så sangeren rekker å trekke pusten uten å tape poeng.
      const len = beat(n.dur) - (k === line.length - 1 && beat(n.dur) > 2 ? 1 : 0);
      out.push(`${n.golden ? "*" : ":"} ${beat(n.start)} ${len} ${n.midi - 60} ${n.text}`);
    });
    const last = line.at(-1);
    if (i < song.lines.length - 1) out.push(`- ${beat(last.start + last.dur)}`);
  });
  out.push("E");
  return `${out.join("\n")}\n`;
}
