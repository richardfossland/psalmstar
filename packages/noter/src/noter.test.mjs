import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAbc } from "./abc.mjs";
import { renderOrgan, toWav } from "./orgel.mjs";
import { bridge } from "./overgang.mjs";
import { buildSong, organInfo, syllables, toUltraStar } from "./sang.mjs";
import { harmonise, parseChord } from "./stemmer.mjs";

const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const abcOf = (music, head = "L: 1/4\nK: Eb") => parseAbc(`${head}\n[V: A] ${music}`).voices.A;

describe("ABC", () => {
  it("leser toneart, fortegn som varer takten ut, oktaver og lengder", () => {
    expect(abcOf("E B,2 =B, B, | B, e3/2").map((n) => [n.midi, n.start, n.dur])).toEqual([
      [63, 0, 1], [58, 1, 2], [59, 3, 1], [59, 4, 1], [58, 5, 1], [75, 6, 1.5],
    ]);
  });
  it("slår sammen bundne toner, og grupperer buer og bjelker til én stavelse", () => {
    expect(abcOf("E3- | E2").map((n) => n.dur)).toEqual([5]);
    expect(abcOf("E/G/ F (E3/2 F/) (G A) E/ F/").map((n) => n.group).map((g, i, a) => a.indexOf(g))).toEqual([0, 0, 2, 3, 3, 5, 5, 7, 8]);
  });
  it("deler akkorder i øverste og nederste stemme, der begge synger når de møtes", () => {
    const { voices } = parseAbc('L: 1/4\nK: Eb\n[V: S1] "^Refr." [EG] [G2B2] E/ F/ | [E=A]');
    expect(voices.S1.map((n) => [n.midi, n.start, n.dur])).toEqual([[67, 0, 1], [70, 1, 2], [63, 3, 0.5], [65, 3.5, 0.5], [69, 4, 1]]);
    expect(voices.S1b.map((n) => n.midi)).toEqual([63, 67, 63, 65, 63]);
    const one = parseAbc("L: 1/4\nK: C\n[V: S2V1] C [CE]").voices;
    expect(one.S2V1b.map((n) => n.start)).toEqual([1]);
    expect(() => abcOf("[C2E]")).toThrow(/Ulike lengder/);
    const tied = parseAbc("L: 1/4\nK: C\n[V: S1] ([CE] [DF]) [C2-E2-] | [CE]").voices;
    expect(tied.S1.map((n) => [n.midi, n.dur])).toEqual([[64, 1], [65, 1], [64, 3]]);
    expect(tied.S1[1].group).toBe(tied.S1[0].group);
    expect(tied.S1b.map((n) => n.dur)).toEqual([1, 1, 3]);
  });
  it("sier fra om tegn den ikke kan", () => {
    expect(() => abcOf("E {F}")).toThrow(/Ukjent tegn/);
  });
  it("leser alle notene fra Open Hymnal som er i bruk, med like lange stemmer", () => {
    const flokk = parseAbc(read("noter/open-hymnal/den-store-hvite-flokk.abc"));
    expect(Object.keys(flokk.voices)).toHaveLength(4);
    expect(flokk.length).toBe(144);
    expect(flokk.introFrom).toBe(132);
  });
});

describe("sang", () => {
  const spec = JSON.parse(read("noter/sanger/den-store-hvite-flokk.json"));
  const song = buildSong(parseAbc(read(`noter/${spec.noter}`)), spec);
  it("deler teksten i stavelser", () => {
    expect(syllables("Hvem er *de? sto-re")).toEqual([
      { text: "Hvem", golden: false, shares: false, endsWord: true }, { text: "er", golden: false, shares: false, endsWord: true },
      { text: "de?", golden: true, shares: false, endsWord: true }, { text: "sto", golden: false, shares: false, endsWord: false },
      { text: "re", golden: false, shares: false, endsWord: true },
    ]);
  });
  it("legger forspillet først, og versene etter hverandre", () => {
    expect(song.length).toBe(12 + 2 * 144);
    expect(song.lines).toHaveLength(24);
    expect(song.lines[0][0].start).toBe(12);
    expect(song.lines[12][0].start).toBe(12 + 144);
  });
  it("stopper når teksten ikke passer til notene", () => {
    expect(() => buildSong(parseAbc(read(`noter/${spec.noter}`)), { ...spec, vers: [["for kort"]] })).toThrow(/stavelser/);
  });
  it("+ lar to stavelser dele tone", () => {
    const abc = parseAbc("L: 1/4\nK: C\n[V: A] C3/4D// E A3/2 C");
    const out = buildSong(abc, { melodi: "A", vers: [["hel-+li-ge da-+ler ned"]] }).lines[0];
    expect(out.map((n) => [n.text, n.midi, n.start, n.dur])).toEqual([
      ["hel", 60, 0, 0.75], ["li", 62, 0.75, 0.25], ["ge ", 64, 1, 1], ["da", 69, 2, 1], ["ler ", 69, 3, 0.5], ["ned ", 60, 3.5, 1],
    ]);
  });
  it("= er en tone bare orgelet spiller, og stiplet bindebue kan synges som én eller to", () => {
    const abc = parseAbc("L: 1/4\nK: C\n[V: A] !()!C D2 E.-|E F");
    const long = buildSong(abc, { melodi: "A", vers: [["= Sing choirs of"]] });
    expect(long.lines[0].map((n) => [n.text, n.start, n.dur])).toEqual([["Sing ", 1, 2], ["choirs ", 3, 2], ["of ", 5, 1]]);
    expect(long.notes).toHaveLength(4);
    expect(long.notes.some((n) => n.start === 0 && n.midi === 60)).toBe(true);
    const split = buildSong(abc, { melodi: "A", vers: [["O come all +ye faith"]] }).lines[0];
    expect(split.map((n) => n.start)).toEqual([0, 1, 3, 4, 5]);
  });
  it("orgelet spiller hver melodinote én gang", () => {
    const sung = song.lines.flat();
    const played = song.notes.filter((n) => n.voice === spec.melodi && n.start >= 12);
    expect(played.map((n) => [n.start, n.dur, n.midi])).toEqual(sung.map((n) => [n.start, n.dur, n.midi]));
  });
  const ids = readdirSync(new URL("../../../noter/sanger", import.meta.url)).map((f) => f.replace(".json", ""));
  it.each(ids)("songs/%s er laget av notene, og er oppdatert", (id) => {
    const sp = JSON.parse(read(`noter/sanger/${id}.json`));
    const built = buildSong(parseAbc(read(`noter/${sp.noter}`)), sp);
    const txt = toUltraStar(built, { tittel: sp.tittel, artist: sp.artist, lyd: "audio.mp3", tempo: sp.tempo, startMs: 1000 });
    expect(read(`songs/${id}/song.txt`)).toBe(txt);
    expect(JSON.parse(read(`songs/${id}/psalmstar.json`))).toEqual({ id, ...sp.meta });
  });
});

describe("orgel", () => {
  it("melodien er like sterk gjennom hele tonen: pipene slår ikke hverandre ut", () => {
    for (const midi of [60, 67, 74]) {
      const o = renderOrgan([{ voice: "m", midi, startSec: 0, endSec: 1.5 }], { seconds: 1.5, melody: "m", bass: "b" });
      const f = 440 * 2 ** ((midi - 69) / 12);
      const level = (from) => {
        let re = 0;
        let im = 0;
        const n = Math.round(0.2 * o.rate);
        for (let i = 0; i < n; i++) {
          const x = o.left[Math.round(from * o.rate) + i];
          re += x * Math.cos((2 * Math.PI * f * i) / o.rate);
          im += x * Math.sin((2 * Math.PI * f * i) / o.rate);
        }
        return Math.hypot(re, im) / n;
      };
      const levels = [0.1, 0.3, 0.5, 0.7, 0.9, 1.1].map(level);
      expect(Math.min(...levels)).toBeGreaterThan(0.5 * Math.max(...levels));
    }
  });
  it("er stille før tonen, klinger under, og klipper ikke", () => {
    const o = renderOrgan([{ voice: "m", midi: 69, startSec: 0.2, endSec: 0.6 }], { seconds: 1, melody: "m", bass: "b" });
    const rms = (a, b) => Math.sqrt(o.left.slice(a * o.rate, b * o.rate).reduce((s, x) => s + x * x, 0) / ((b - a) * o.rate));
    expect(rms(0, 0.19)).toBe(0);
    expect(rms(0.3, 0.5)).toBeGreaterThan(0.1);
    const wav = toWav(o, 0.7);
    let max = 0;
    for (let i = 44; i < wav.length; i += 2) max = Math.max(max, Math.abs(wav.readInt16LE(i)));
    expect(max).toBeGreaterThan(22900);
    expect(max).toBeLessThan(22950);
  });
});

describe("stemmeføring", () => {
  it("leser besifring", () => {
    expect(parseChord("D").pcs).toEqual([2, 6, 9]);
    expect(parseChord("Bbm7").pcs).toEqual([10, 1, 5, 8]);
    expect(parseChord("Asus4").pcs).toEqual([9, 2, 4]);
    expect(parseChord("C/G").bass).toBe(7);
    expect(() => parseChord("H7")).toThrow(/Ukjent akkord/);
  });
  it("legger tre stemmer under en melodi, i orden og med rett grunntone", () => {
    const abc = harmonise(parseAbc('L: 1/4\nK: D\n[V: S1V1] "D"A2 A B | !sintro!"A7"G2 E2 | "D"D4'), "S1V1");
    const at = (v) => abc.voices[v].map((n) => n.midi);
    expect(at("S2V2").map((m) => m % 12)).toEqual([2, 9, 2]);
    at("S2V2").forEach((b, i) => {
      expect(b).toBeLessThan(at("S2V1")[i]);
      expect(at("S2V1")[i]).toBeLessThan(at("S1V2")[i]);
      expect(at("S1V2")[i]).toBeLessThan([69, 64, 62][i]); // alltid under melodien, også når den går ned
    });
    expect(abc.voices.S1V2.map((n) => n.dur)).toEqual([4, 4, 4]);
  });
});

describe("overgang", () => {
  it("lander i den nye tonearten etter dominanten, fra alle steder til alle steder", () => {
    for (const root of [48, 51, 54, 57])
      for (let key = 0; key < 12; key++)
        for (const minor of [false, true]) {
          const { chords, notes, seconds } = bridge({ last: [root, root + 7, root + 12, root + 16] }, { key, minor, tempo: 60 + key * 9 });
          const pcs = chords.map((c) => new Set(c.map((m) => m % 12)));
          expect(chords.at(-1)[0] % 12).toBe(key);
          expect(pcs.at(-1).has((key + (minor ? 3 : 4)) % 12)).toBe(true);
          expect(pcs.at(-2).has((key + 11) % 12)).toBe(true); // ledetonen
          expect(chords.at(-2)[0] % 12).toBe((key + 7) % 12);
          expect(seconds).toBeGreaterThan(4.8);
          expect(seconds).toBeLessThan(5.6);
          for (const v of ["bass", "tenor", "alt", "sopran"]) {
            const line = notes.filter((n) => n.voice === v).sort((a, b) => a.startSec - b.startSec);
            line.forEach((n, i) => i && expect(n.startSec).toBeGreaterThanOrEqual(line[i - 1].endSec - 1e-9));
          }
          expect(notes.every((n) => n.endSec > n.startSec && n.endSec <= seconds + 1e-9)).toBe(true);
        }
  });
  it("tåler samklanger med tre og fem toner", () => {
    for (const last of [[48, 55, 64], [41, 53, 57, 60, 65], [51, 55, 63, 63]]) expect(bridge({ last }, { key: 2, minor: false, tempo: 60 }).chords[0]).toHaveLength(4);
  });
  it("improviserer: ti overganger mellom de samme sangene er nesten alltid ulike", () => {
    const ten = Array.from({ length: 10 }, () => JSON.stringify(bridge({ last: [48, 55, 60, 64] }, { key: 5, minor: false, tempo: 96 }).notes));
    expect(new Set(ten).size).toBeGreaterThan(6);
  });
  it("orgel.json forteller hvor versene slutter og hvilken toneart satsen har", () => {
    const abc = parseAbc("L: 1/4\nK: C\n[V: S1] A2 E2\n[V: S2] A,,2 A,,2");
    const song = buildSong(abc, { melodi: "S1", vers: [["la la"], ["la la"]] });
    expect(organInfo(abc, song, (q) => q * 1000)).toEqual({ key: 9, minor: true, last: [45, 64], startMs: 0, verses: [{ lines: 1, endMs: 4000 }, { lines: 1, endMs: 8000 }] });
  });
});
