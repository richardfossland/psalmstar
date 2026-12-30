import { describe, expect, it } from "vitest";
import { uiText } from "../uiText";
import { drawSong, findSongs, GROUPS, inGroup, songWindow } from "./groups";
import { songMinutes } from "./preview";
import { webSongs } from "./songs";

const songs = webSongs();
const ids = (l: { summary: { id: string } }[]) => l.map((s) => s.summary.id);
const byId = (id: string) => songs.find((s) => s.summary.id === id)!;

describe("gruppene i sangvalget", () => {
  it("har sanger og et navn i hver gruppe", () => {
    for (const g of GROUPS) {
      expect(findSongs(songs, g, "").length, g).toBeGreaterThan(3);
      expect(uiText.sangvalg.gruppe[g]).not.toBe("");
    }
  });
  it("gir hver salme akkurat én tid på året, og holder testsangene utenfor", () => {
    for (const s of songs) {
      const n = (["jul", "paaske", "aaret"] as const).filter((g) => inGroup(s, g)).length;
      expect(n, s.summary.id).toBe(s.test ? 0 : 1);
    }
    expect(ids(findSongs(songs, "alle", ""))).not.toContain("skala-test");
  });
  it("regner advent med til jul, og lar fargen følge gruppen", () => {
    expect(ids(findSongs(songs, "jul", ""))).toContain("sions-vekter-hever-roesten");
    expect(songWindow(byId("glade-jul")).id).toBe("stjerne");
    expect(songWindow(byId("paaskemorgen-slukker-sorgen")).id).toBe("flamme");
    expect(songWindow(byId("ingen-er-saa-trygg-i-fare")).id).toBe("fisk");
    expect(songWindow(byId("vaar-gud-han-er-saa-fast-en-borg")).id).toBe("klover");
  });
});

describe("søk", () => {
  it("finner på tvers av grupper, tegn og store bokstaver", () => {
    expect(ids(findSongs(songs, "barn", "HVITE flokk"))).toEqual(["den-store-hvite-flokk"]);
    expect(ids(findSongs(songs, "alle", "påskemorgen"))).toEqual(["paaskemorgen-slukker-sorgen"]);
    expect(ids(findSongs(songs, "alle", "pa\u030Askemorgen"))).toEqual(["paaskemorgen-slukker-sorgen"]);
    expect(ids(findSongs(songs, "kjent", "kingo"))).toContain("enhver-som-tror-og-blir-doept");
  });
  it("skiller å fra a, og gir tom liste uten treff", () => {
    expect(findSongs(songs, "alle", "paskemorgen")).toEqual([]);
    expect(findSongs(songs, "alle", "skalaen")).toEqual([]);
  });
});

describe("trekk en salme", () => {
  const few = songs.slice(0, 3);
  const [a, b, c] = ids(few) as [string, string, string];
  it("tar helst en sang som ikke er sunget, og aldri den som er valgt", () => {
    for (const r of [0, 0.5, 0.99]) expect(drawSong(few, new Set([b]), a, () => r)).toBe(c);
    expect(drawSong(few, new Set([a, b, c]), a, () => 0)).toBe(b);
    expect(drawSong([few[0]!], new Set(), a)).toBeNull();
    expect(drawSong([], new Set(), a)).toBeNull();
  });
});

describe("varighet", () => {
  it("er hele minutter, og minst ett", () => {
    expect(songMinutes("#BPM:60\n#GAP:0\n: 0 4 0 A\nE\n")).toBe(1);
    expect(songMinutes("#BPM:60\n#GAP:0\n: 0 480 0 A\nE\n")).toBe(2);
  });
});
