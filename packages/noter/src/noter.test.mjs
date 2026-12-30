import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAbc } from "./abc.mjs";
import { bassPart, drumPart, intensity, pianoPart } from "./arrangement.mjs";
import { renderBand } from "./band.mjs";
import { renderOrgan, toWav } from "./orgel.mjs";
import { buildSong, syllables, toUltraStar } from "./sang.mjs";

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

describe("arrangement", () => {
  const ids = readdirSync(new URL("../../../noter/sanger", import.meta.url)).map((f) => f.replace(".json", ""));
  it.each(ids)("%s: piano og bass spiller bare toner som er i satsen, og hele melodien", (id) => {
    const sp = JSON.parse(read(`noter/sanger/${id}.json`));
    const song = buildSong(parseAbc(read(`noter/${sp.noter}`)), sp);
    const sounds = (n) => song.notes.some((m) => (m.midi - n.midi) % 12 === 0 && m.start <= n.start + 1e-6 && m.start + m.dur > n.start + 1e-6);
    const piano = pianoPart(song, sp, { withBass: true });
    const bass = bassPart(song, sp);
    expect([...piano, ...bass].filter((n) => !sounds(n))).toEqual([]);
    expect([...piano, ...bass].every((n) => n.dur > 0)).toBe(true);
    for (const n of song.lines.flat()) expect(piano.some((p) => p.midi === n.midi && Math.abs(p.start - n.start) < 1e-6 && p.vel > 0.9)).toBe(true);
    // Bassen spiller én tone om gangen.
    expect(bass.slice(1).every((n, i) => bass[i].start + bass[i].dur <= n.start + 1e-6)).toBe(true);
  });
  it.each(ids)("%s: trommene venter til verset, treffer eneren og stopper før siste akkord", (id) => {
    const sp = JSON.parse(read(`noter/sanger/${id}.json`));
    const song = buildSong(parseAbc(read(`noter/${sp.noter}`)), sp);
    const drums = drumPart(song);
    const last = song.downbeats.at(-1);
    expect(drums.every((h) => intensity(song, h.start) > 0 && h.start <= last)).toBe(true);
    const kicks = new Set(drums.filter((h) => h.kind === "kick").map((h) => h.start));
    expect(song.downbeats.filter((d) => intensity(song, d) > 0 && !kicks.has(d))).toEqual([]);
    expect(song.downbeats.slice(1).every((d, i) => Math.abs(d - song.downbeats[i] - song.measure) < 1e-6)).toBe(true);
  });
  it("sier fra om taktstrekene ikke går opp", () => {
    expect(parseAbc("M: 3/4\nL: 1/4\nK: C\n[V: A] C | D E || F | G3").downbeats).toEqual([1, 4]);
    expect(() => parseAbc("M: 3/4\nL: 1/4\nK: C\n[V: A] C D E F | G3")).toThrow(/taktstrek/);
  });
  it.each(ids)("songs/%s har alle tre lydbildene", (id) => {
    for (const f of ["audio", "piano", "band"]) expect(existsSync(new URL(`../../../songs/${id}/${f}.mp3`, import.meta.url))).toBe(true);
  });
});

describe("band", () => {
  it("er stille før første tone, klinger etterpå, og holder seg under full styrke", () => {
    const { left, rate } = renderBand(
      { piano: [{ midi: 60, vel: 1, startSec: 0.2, endSec: 0.8 }], bass: [{ midi: 36, vel: 1, startSec: 0.2, endSec: 0.8 }], drums: [{ kind: "kick", vel: 1, startSec: 0.2 }] },
      { seconds: 1 },
    );
    expect(left.slice(0, 0.19 * rate).every((x) => x === 0)).toBe(true);
    expect(left.slice(0.25 * rate, 0.6 * rate).some((x) => Math.abs(x) > 0.1)).toBe(true);
    expect(left.every((x) => Math.abs(x) <= 1)).toBe(true);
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
