import { describe, expect, it } from "vitest";
import { firstWordMs, medley, partAt, surprise, shorten, shortVerses, type OrganInfo } from "./medley";
import { mixPiece } from "./planSound";
import { recordId } from "./solo";
import { webSongs } from "./songs";

const organ = (...ends: number[]): OrganInfo => ({ tempo: 100, gain: 0.1, key: 0, minor: false, last: [48, 55, 60, 64], startMs: 1000, verses: ends.map((endMs) => ({ lines: 2, endMs })) });
const notes = (txt: string) => [...txt.matchAll(/^([:*]) (-?\d+) (\d+) (-?\d+) (.*)$/gm)].map((m) => ({ kind: m[1], start: Number(m[2]), len: Number(m[3]), midi: m[4], text: m[5] }));
const songs = webSongs().filter((s) => !s.test);
const num = (txt: string, key: string) => Number(new RegExp(`^#${key}:(.*)$`, "m").exec(txt)![1]);

describe("kort versjon", () => {
  it("tar versene som trengs for å synge i 40 sekunder, men aldri hele sangen", () => {
    expect(shortVerses(organ(21_000, 41_000, 61_000, 81_000))).toBe(2);
    expect(shortVerses(organ(61_000, 121_000))).toBe(1);
    expect(shortVerses(organ(11_000, 21_000))).toBe(1);
    expect(shortVerses(organ(61_000))).toBeNull();
    expect(shortVerses(undefined)).toBeNull();
  });
  it("gjelder alle salmene: de første linjene er like, og lyden slutter der den skal", () => {
    expect(songs.length).toBeGreaterThan(50);
    for (const s of songs) {
      const k = shorten(s);
      expect(k.short, s.summary.id).toBe(true);
      const [all, few] = [notes(s.txt), notes(k.txt)];
      expect(few.length).toBeLessThan(all.length);
      expect(few).toEqual(all.slice(0, few.length));
      expect(k.txt).toMatch(/\n[:*] [^\n]*\nE\n$/); // ingen linjeskift uten linje etter
      const endMs = num(s.txt, "GAP") + ((few.at(-1)!.start + few.at(-1)!.len) * 15_000) / num(s.txt, "BPM");
      const [a, b] = k.sound!.pieces;
      // Siste tone er sluppet før klippet, og klippet og fortsettelsen møtes.
      expect(a!.toSec!).toBeGreaterThan(endMs / 1000 - 0.2);
      expect(b!.atSec).toBeCloseTo(a!.toSec! - 0.03, 6);
      expect(k.sound!.seconds).toBeGreaterThan(endMs / 1000 + 3);
      expect(recordId(k)).not.toBe(recordId(s));
    }
  });
});

describe("potpurri", () => {
  const three = ["o-jul-med-din-glede", "jesus-elsker-meg", "amazing-grace"].map((id) => songs.find((s) => s.summary.id === id)!);
  it("legger sangene etter hverandre, med orgelovergang og pause mellom", () => {
    const m = medley(three, true, "Potpurri");
    expect(m.sound!.bridges).toHaveLength(2);
    const [, second, third] = m.medley!;
    const [first, last] = m.sound!.bridges;
    expect(first!.atSec * 1000).toBeGreaterThan(second!.fromMs);
    expect(second!.startMs).toBeGreaterThan((first!.atSec + 4) * 1000);
    expect(third!.startMs).toBeGreaterThan((last!.atSec + 4) * 1000);
    // Rundt seks sekunder fra siste tone til neste ord.
    for (const p of m.medley!.slice(1)) {
      expect(p.startMs - p.fromMs).toBeGreaterThan(5400);
      expect(p.startMs - p.fromMs).toBeLessThan(6300);
    }
    const all = notes(m.txt);
    expect(all.every((n, i) => n.len > 0 && (i === 0 || n.start >= all[i - 1]!.start + all[i - 1]!.len))).toBe(true);
  });
  it("tonene treffer lyden: hver sang ligger like langt etter starten som i sin egen fil", () => {
    const m = medley(three, true, "Potpurri");
    const all = notes(m.txt);
    let i = 0;
    for (const [k, s] of three.entries()) {
      const own = notes(s.txt);
      const at = (beat: number) => num(s.txt, "GAP") + (beat * 15_000) / num(s.txt, "BPM");
      const offset = m.medley![k]!.startMs - firstWordMs(s.txt);
      const count = all.findIndex((n, j) => j > i && n.start * 5 >= (m.medley![k + 1]?.startMs ?? Infinity) - 3);
      const mine = all.slice(i, count < 0 ? undefined : count);
      expect(mine.length).toBeGreaterThan(10);
      mine.forEach((n, j) => {
        expect(n.text).toBe(own[j]!.text);
        expect(Math.abs(n.start * 5 - at(own[j]!.start) - offset)).toBeLessThanOrEqual(2.51);
      });
      i += mine.length;
    }
    expect(i).toBe(all.length);
  });
  it("to vers av hver er lengre, og én sang er ikke nok", () => {
    expect(medley(three, false, "P").sound!.seconds).toBeGreaterThan(medley(three, true, "P").sound!.seconds + 40);
    expect(() => medley(three.slice(0, 1), true, "P")).toThrow();
  });
  it("«Overrask oss» trekker tre til seks ulike sanger, helst nye", () => {
    const sizes = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const sung = new Set(songs.slice(6).map((s) => s.summary.id));
      const ids = surprise(songs, sung);
      sizes.add(ids.length);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.some((id) => sung.has(id))).toBe(false);
    }
    expect([...sizes].sort()).toEqual([3, 4, 5, 6]);
  });
  it("vet hva som synges nå, og hva som kommer", () => {
    const parts = [{ id: "a", title: "A", fromMs: 0, startMs: 1000 }, { id: "b", title: "B", fromMs: 9000, startMs: 15_000 }];
    expect(partAt(parts, -200)).toEqual({ index: 0, coming: false });
    expect(partAt(parts, 9500)).toEqual({ index: 1, coming: true });
    expect(partAt(parts, 16_000)).toEqual({ index: 1, coming: false });
  });
});

describe("klipping", () => {
  it("toner stykkene over i hverandre uten hopp i styrken", () => {
    const rate = 1000;
    const src = new Float32Array(3000).fill(0.5);
    const out = new Float32Array(2000);
    mixPiece(out, src, rate, { fromSec: 0, toSec: 1, atSec: 0 });
    mixPiece(out, src, rate, { fromSec: 2, atSec: 0.97 });
    for (let i = 0; i < 1900; i++) expect(Math.abs(out[i]! - 0.5)).toBeLessThan(0.02);
  });
});
