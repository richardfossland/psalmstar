// Setter sammen noter og tekst til en sang: forspill, vers, linjer med stavelser, og UltraStar-fila.

/** «Den sto-re, *flokk» → stavelser. `*` foran en stavelse gjør den gyllen. */
export function syllables(line) {
  return line
    .trim()
    .split(/\s+/)
    .flatMap((word) => {
      const parts = word.split("-");
      return parts.map((p, i) => ({ text: p.replace(/^\*/, ""), golden: p.startsWith("*"), endsWord: i === parts.length - 1 }));
    });
}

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
  for (const [v, verse] of opts.vers.entries()) {
    let i = 0;
    for (const text of verse) {
      const syl = syllables(text);
      const mine = groups.slice(i, i + syl.length);
      i += syl.length;
      if (mine.length !== syl.length) throw new Error(`Vers ${v + 1}: for få toner til «${text}»`);
      lines.push(
        mine.flatMap((g, k) =>
          g.map((n, j) => ({
            start: at + n.start,
            dur: n.dur,
            midi: n.midi,
            golden: syl[k].golden,
            text: (j === 0 ? syl[k].text : "~") + (j === g.length - 1 && syl[k].endsWord ? " " : ""),
          })),
        ),
      );
      const last = mine.at(-1).at(-1);
      phrases.push(at + last.start + last.dur);
    }
    if (i !== groups.length) throw new Error(`Vers ${v + 1}: ${groups.length} stavelser i notene, ${i} i teksten`);
    passes.push({ from: 0, at });
    at += abc.length;
  }
  const notes = Object.entries(abc.voices).flatMap(([voice, ns]) =>
    passes.flatMap((p) =>
      ns.filter((n) => n.start >= p.from - 1e-6).map((n) => ({ voice, midi: n.midi, start: p.at + n.start - p.from, dur: n.dur })),
    ),
  );
  if (passes.length > opts.vers.length) phrases.unshift(abc.length - abc.introFrom);
  return { notes, lines, phrases, length: at };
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
