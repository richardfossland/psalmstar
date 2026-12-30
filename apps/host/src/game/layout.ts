// Ren logikk: hvor ting står på skjermen for 1–4 spillere og 1–2 tekstblokker.
// Målene er fra designet (1280 × 720) og skaleres med skjermen.

import type { GameMode } from "@psalmstar/protocol";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaneLayout {
  /** Kirkevinduet til spilleren. Navn og poeng står rett under. */
  window: Rect;
  /** Notebanen i midten. */
  highway: Rect;
}

export interface ScreenLayout {
  width: number;
  height: number;
  /** Skala mot designet på 1280 × 720. */
  scale: number;
  header: Rect;
  lanes: LaneLayout[];
  /** Stafett: vinduet til den som står for tur, på motsatt side av den som synger. */
  next: Rect | null;
  /** Én tekstblokk per stemme som er i bruk (1 eller 2). */
  lyrics: Rect[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Hvilken side vinduet til spiller `i` står på: to spillere hver sin side, fire to på hver. */
function sideOf(i: number, n: number): "left" | "right" {
  if (n <= 2) return i === 0 ? "left" : "right";
  return i < 2 ? "left" : "right";
}

/** Høyden navnet og poengene trenger under vinduet (designmål). */
const CAPTION = 92;

export function computeLayout(width: number, height: number, laneCount: number, lyricBlocks: number, mode: GameMode = "duel"): ScreenLayout {
  const relay = mode === "passTheMic";
  const together = mode === "singAlong";
  // Synger de samme linjer, er det nok med én bane.
  const n = relay || together ? 1 : clamp(Math.round(laneCount), 1, 4);
  const blocks = clamp(Math.round(lyricBlocks), 1, 2);
  const s = Math.min(width / 1280, height / 720);
  const header: Rect = { x: 32 * s, y: 18 * s, w: width - 64 * s, h: 48 * s };

  // Vinduene langs sidene.
  const winW = (together ? 330 : n <= 2 ? 150 : 96) * s;
  const gap = 10 * s;
  const edge = 28 * s;
  const count = { left: 0, right: 0 };
  for (let i = 0; i < n; i++) count[sideOf(i, n)]++;
  const sideW = (c: number): number => (c === 0 ? edge : edge + c * winW + (c - 1) * gap + 24 * s);
  const left = sideW(count.left);
  const right = sideW(relay ? 1 : count.right);

  const lyricsH = (blocks === 2 ? 232 : 184) * s;
  const lyricsTop = height - 16 * s - lyricsH;
  // Med to tekstblokker når teksten opp mellom vinduene, ellers står den under dem.
  const lx = blocks === 2 ? left : 32 * s;
  const lw = blocks === 2 ? width - left - right : width - 64 * s;
  const lyrics = Array.from({ length: blocks }, (_, i): Rect => ({
    x: lx,
    y: lyricsTop + (i * lyricsH) / blocks,
    w: lw,
    h: lyricsH / blocks,
  }));

  const top = 84 * s;
  const winH = Math.min((n <= 2 ? 330 : 300) * s, height - 184 * s - 16 * s - top - CAPTION * s);

  const area = lyricsTop - 20 * s - top;
  const laneGap = (n > 2 ? 8 : 16) * s;
  const laneH = Math.min((area - laneGap * (n - 1)) / n, (n === 1 ? 260 : 200) * s);
  const used = laneH * n + laneGap * (n - 1);
  const top0 = top + (area - used) / 2;

  const placed = { left: 0, right: 0 };
  const lanes = Array.from({ length: n }, (_, i): LaneLayout => {
    const side = sideOf(i, n);
    const k = placed[side]++;
    const x =
      side === "left"
        ? edge + k * (winW + gap)
        : width - edge - (count.right - k) * winW - (count.right - k - 1) * gap;
    return {
      window: { x, y: top, w: winW, h: winH },
      highway: { x: left, y: top0 + i * (laneH + laneGap), w: width - left - right, h: laneH },
    };
  });
  const next = relay ? { x: width - edge - winW, y: top, w: winW, h: winH } : null;
  return { width, height, scale: s, header, lanes, next, lyrics };
}
