// Kontrakten for utskiftbare temaer. Scenen (GameScene) kjenner bare disse grensesnittene;
// W5 lager flere temaer ved å implementere `SceneTheme`.
import type { Container, Graphics } from "pixi.js";
import type { NoteKind } from "@salmestar/protocol";

/** Farger som tall (0xRRGGBB). Leses fra CSS-variablene i @salmestar/glass. */
export interface Palette {
  blue: number;
  ruby: number;
  emerald: number;
  gold: number;
  bg: number;
  text: number;
  /** Dempet tekst. */
  dim: number;
  /** Mørk panelfarge bak notebaner og spillerfelt. */
  panel: number;
}

export interface NoteDraw {
  g: Graphics;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: NoteKind;
  /** Spillerfargen. */
  color: number;
  /** Noten ligger over «nå»-streken. */
  active: boolean;
  palette: Palette;
}

/** Hvordan en note og den truffede delen av den tegnes. */
export interface NoteStyle {
  drawNote(d: NoteDraw): void;
  /** Tegner den lyse, truffede delen. `x` og `w` er bare den truffede delen av noten. */
  drawHit(d: NoteDraw): void;
  /** Tegnes oppå hele noten, etter de truffede delene (blylinjer, ramme). */
  drawOver?(d: NoteDraw): void;
}

/** Animert bakgrunn. Eies av scenen, som kaller `resize` og `update`. */
export interface Background {
  readonly container: Container;
  resize(width: number, height: number): void;
  update(songMs: number, dtMs: number): void;
  destroy(): void;
}

export interface SceneTheme {
  id: string;
  createBackground(palette: Palette): Background;
  noteStyle: NoteStyle;
}

const FALLBACK: Record<string, string> = {
  "--glass-blue": "#2f6fe0",
  "--glass-ruby": "#d42a48",
  "--glass-emerald": "#1ea36b",
  "--glass-gold": "#f2b632",
  "--bg": "#0f0d18",
  "--text": "#f7f1e3",
  "--text-dim": "#b9b2c6",
  "--panel": "#191628",
};

/** Henter paletten fra CSS, med reserveverdier når vi kjører uten DOM. */
export function readPalette(el: Element | null = typeof document === "undefined" ? null : document.documentElement): Palette {
  const css = el && typeof getComputedStyle !== "undefined" ? getComputedStyle(el) : null;
  const v = (name: string): number => parseColor(css?.getPropertyValue(name).trim() ?? "") ?? parseColor(FALLBACK[name]!)!;
  return {
    blue: v("--glass-blue"),
    ruby: v("--glass-ruby"),
    emerald: v("--glass-emerald"),
    gold: v("--glass-gold"),
    bg: v("--bg"),
    text: v("--text"),
    dim: v("--text-dim"),
    panel: v("--panel"),
  };
}

/** «#rgb» eller «#rrggbb» → 0xRRGGBB. Andre former gir null. */
export function parseColor(css: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  return parseInt(h, 16);
}

/** Blander to farger (t = 0 gir a, 1 gir b). */
export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export const FONT_STACK = '"Alegreya Sans", "Gill Sans", "Trebuchet MS", sans-serif';
