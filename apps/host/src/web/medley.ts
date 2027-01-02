// Kort versjon og potpurri. Begge settes sammen av lydfilene som finnes: alle versene i en sang har samme sats,
// så lyden kan klippes i pusten mellom to vers og hoppe til slutten uten at det høres.
import { bridge, type OrganNote } from "../../../../packages/noter/src/overgang.mjs";
import type { WebSong } from "./songs";

/** Kommer fra `orgel.json`, som `pnpm lag:sang` skriver. */
export interface OrganInfo {
  tempo: number;
  /** Styrken lyden ble lagt på da filen ble laget. Overgangen må ha den samme. */
  gain: number;
  key: number;
  minor: boolean;
  /** Tonene satsen slutter på. */
  last: number[];
  startMs: number;
  verses: { lines: number; endMs: number }[];
}

/** Et stykke av en lydfil. `toSec` mangler når resten av filen skal med. */
export interface Piece {
  url: string;
  fromSec: number;
  toSec?: number;
  atSec: number;
}
export interface Bridge {
  atSec: number;
  seconds: number;
  gain: number;
  notes: OrganNote[];
}
/** Lyden til en sang som ikke ligger ferdig i én fil. */
export interface SoundPlan {
  seconds: number;
  pieces: Piece[];
  bridges: Bridge[];
}

/** Hvilken sang som synges når, i et potpurri. */
export interface MedleyPart {
  id: string;
  title: string;
  /** Orgelet er på vei til denne sangen. */
  fromMs: number;
  /** Det første ordet i sangen. */
  startMs: number;
}

export const MEDLEY_ID = "potpurri";
export const MIN_MEDLEY = 2;
export const MAX_MEDLEY = 6;

/** Så mye skal det minst synges i kort versjon. */
const SHORT_MS = 40_000;
/** Orgelet har sluppet tangentene 0,16 s før verset er slutt. Klippet ligger inne i den pusten. */
const CUT_SEC = 0.05;
export const FADE_SEC = 0.03;
/** Etterklang i lydfilene etter siste tone. */
const TAIL_SEC = 3.5;
/** Stillheten før orgelet går videre, og pusten før det første ordet i neste sang. Forspillet dens er ikke med. */
const REST_SEC = 0.4;
const BREATH_SEC = 0.25;
/** Klippet før den første sungne tonen. */
const PICKUP_SEC = 0.04;
/** Rutenettet i potpurriet, fint nok til at sangene kan ha hvert sitt tempo. `#BPM:3000` gir 5 ms per slag. */
const GRID_MS = 5;

const versesSungIn = (o: OrganInfo, n: number) => o.verses[n - 1]!.endMs - o.startMs;

/** Antall vers i kort versjon, eller `null` når sangen er kort fra før. */
export function shortVerses(o: OrganInfo | undefined): number | null {
  if (!o || o.verses.length < 2) return null;
  const enough = o.verses.findIndex((_, i) => versesSungIn(o, i + 1) >= SHORT_MS) + 1;
  return Math.min(enough || Infinity, o.verses.length - 1);
}

/** Lyden til de `n` første versene, og hvor lenge den varer til siste tone er ferdig. */
function cutSound(url: string, o: OrganInfo, n: number, atSec = 0, fromSec = 0): { pieces: Piece[]; endSec: number } {
  const keep = o.verses[n - 1]!.endMs / 1000;
  const end = o.verses.at(-1)!.endMs / 1000;
  const endSec = atSec + keep - fromSec;
  if (n === o.verses.length) return { pieces: [{ url, fromSec, atSec }], endSec };
  return {
    pieces: [
      { url, fromSec, toSec: keep - CUT_SEC + FADE_SEC, atSec },
      { url, fromSec: end - CUT_SEC, atSec: endSec - CUT_SEC },
    ],
    endSec,
  };
}

/** Linjene i sangfilen. Hver linje slutter med pausen (`- slag`) før den neste. */
function songLines(txt: string): { head: string[]; lines: string[][] } {
  const rows = txt.split(/\r?\n/).filter(Boolean);
  const head = rows.filter((r) => r.startsWith("#"));
  const lines: string[][] = [[]];
  for (const r of rows) {
    if (r.startsWith("#") || r === "E") continue;
    if (r.startsWith("-")) lines.push([]);
    else lines.at(-1)!.push(r);
  }
  return { head, lines };
}
/** Linjene det er poeng å få for i stemmen alle deler, altså så mange det kan bli strekk av i stafetten. */
export function singableLines(txt: string): number {
  // I en duett veksler `P1`- og `P2`-bolker. Bare den første stemmen deles.
  const first = txt.split(/^(?=P\d)/m).filter((part) => !/^P(?!1\s)\d/.test(part)).join("");
  return songLines(first).lines.filter((line) => line.some((r) => /^[:*RG] /.test(r))).length;
}
const linesIn = (o: OrganInfo, n: number) => o.verses.slice(0, n).reduce((sum, v) => sum + v.lines, 0);

/** Sangen med bare de første versene. Er den kort fra før, er det den samme sangen. */
export function shorten(song: WebSong): WebSong {
  const o = song.organ;
  const n = shortVerses(o);
  if (!o || n === null) return song;
  const keep = linesIn(o, n);
  let at = 0;
  const rows = song.txt.split(/\r?\n/).filter((r) => {
    if (r.startsWith("#") || r === "E") return true;
    const mine = at < keep && !(r.startsWith("-") && at === keep - 1);
    if (r.startsWith("-")) at++;
    return mine && r !== "";
  });
  const { pieces, endSec } = cutSound(song.audioUrl, o, n);
  return { ...song, txt: `${rows.join("\n")}\n`, sound: { seconds: endSec + TAIL_SEC, pieces, bridges: [] }, short: true };
}

/** Tida (ms) i lydfilen da første ord synges. */
export function firstWordMs(txt: string): number {
  const num = (key: string) => Number(new RegExp(`^#${key}:(.*)$`, "m").exec(txt)![1]);
  return num("GAP") + (Number(/^[:*] (-?\d+)/m.exec(txt)![1]) * 15_000) / num("BPM");
}

/** Setter sammen sangene til ett stykke. `short` gir ett vers av hver, ellers to. Overgangene improviseres på nytt hver gang. */
export function medley(songs: readonly WebSong[], short: boolean, title: string): WebSong {
  if (songs.length < MIN_MEDLEY) throw new Error("Et potpurri trenger minst to sanger");
  const plan: SoundPlan = { seconds: 0, pieces: [], bridges: [] };
  const parts: MedleyPart[] = [];
  const body: string[] = [];
  let endSec = 0;
  let prev: OrganInfo | null = null;
  for (const song of songs) {
    const o = song.organ;
    if (!o) throw new Error(`${song.summary.id} mangler orgel.json`);
    let atSec = 0;
    let fromSec = 0;
    const firstMs = firstWordMs(song.txt);
    const cameSec = endSec;
    if (prev) {
      const b = bridge(prev, o);
      plan.bridges.push({ atSec: endSec + REST_SEC, seconds: b.seconds + TAIL_SEC, gain: (prev.gain + o.gain) / 2, notes: b.notes });
      fromSec = firstMs / 1000 - PICKUP_SEC;
      atSec = endSec + REST_SEC + b.seconds + BREATH_SEC - PICKUP_SEC;
    }
    const n = Math.min(short ? 1 : 2, o.verses.length);
    const cut = cutSound(song.audioUrl, o, n, atSec, fromSec);
    plan.pieces.push(...cut.pieces);
    parts.push({ id: song.summary.id, title: song.summary.title, fromMs: cameSec * 1000, startMs: (atSec - fromSec) * 1000 + firstMs });

    const { head, lines } = songLines(song.txt);
    const num = (key: string) => Number(head.find((h) => h.startsWith(`#${key}:`))!.slice(key.length + 2));
    const grid = (beat: number) => Math.round((num("GAP") + (beat * 15_000) / num("BPM") + (atSec - fromSec) * 1000) / GRID_MS);
    for (const line of lines.slice(0, linesIn(o, n))) {
      let last = 0;
      const notes = line.map((r) => {
        const [, kind, start, len, rest] = /^(\S) (-?\d+) (\d+) (.*)$/s.exec(r)!;
        const a = grid(Number(start));
        last = grid(Number(start) + Number(len));
        return `${kind} ${a} ${last - a} ${rest}`;
      });
      body.push(notes.join("\n"), `- ${last}`);
    }
    endSec = cut.endSec;
    prev = o;
  }
  body.pop();
  plan.seconds = endSec + TAIL_SEC;
  const txt = ["#VERSION:1.0.0", `#TITLE:${title}`, "#ARTIST:PsalmStar", "#MP3:potpurri", `#BPM:${15_000 / GRID_MS}`, "#GAP:0", ...body, "E", ""].join("\n");
  const meta = { ...(JSON.parse(songs[0]!.metaJson) as object), id: MEDLEY_ID };
  return {
    summary: { dir: MEDLEY_ID, id: MEDLEY_ID, title, artist: "", durationMs: 0, parts: [""] },
    txt,
    metaJson: JSON.stringify(meta),
    audioUrl: "",
    tags: [],
    test: false,
    sound: plan,
    short,
    medley: parts,
  };
}

/** Trekker tre til seks sanger i tilfeldig rekkefølge. De som ikke er sunget i kveld, går foran. */
export function surprise(songs: readonly WebSong[], sung: ReadonlySet<string>, random = Math.random): string[] {
  const n = 3 + Math.floor(random() * (MAX_MEDLEY - 2));
  return songs
    .filter((s) => s.organ)
    .map((s) => ({ id: s.summary.id, order: (sung.has(s.summary.id) ? 1 : 0) + random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, n)
    .map((s, _, all) => ({ ...s, order: all.length * random() }))
    .sort((a, b) => a.order - b.order)
    .map((s) => s.id);
}

/** Den som synges nå, og om orgelet fortsatt er på vei dit. */
export function partAt(parts: readonly MedleyPart[], songMs: number): { index: number; coming: boolean } {
  const index = Math.max(0, parts.filter((p) => p.fromMs <= songMs).length - 1);
  return { index, coming: index > 0 && songMs < parts[index]!.startMs };
}
