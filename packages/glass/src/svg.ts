// Glassmaleriene som SVG-tekst: spissbuet vindu, rosevindu, symboler og hele glassflater.
// Ren tekst uten DOM, så storskjermen (Preact og Pixi) og mobilen kan bruke det samme.
import { BG, FLAME, GOLD, GOLDS, LEAD, mixHex, WINDOWS, type GlassWindow, type SymbolId } from "./tokens";

type Pt = readonly [number, number];

const f = (x: number): string => String(Math.round(x * 10) / 10);
const pts = (l: readonly Pt[]): string => l.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");

let nextId = 0;
/** Unike id-er til clipPath, siden flere SVG-er ligger i samme dokument. */
const uid = (): string => `gl${++nextId}`;

/** Liten deterministisk tilfeldighet, så samme vindu alltid får samme ruter. */
function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rnd: () => number, l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;

/** Symbolet til et vindu, midtstilt i (cx, cy) med radius r. */
export function symbolSvg(id: SymbolId, cx: number, cy: number, r: number, fill: string, strokeWidth = 2): string {
  const a = `fill="${fill}" stroke="${LEAD}" stroke-width="${f(strokeWidth)}" stroke-linejoin="round"`;
  switch (id) {
    case "stjerne": {
      const l = Array.from({ length: 8 }, (_, i): Pt => {
        const q = i % 2 === 0 ? r : r * 0.4;
        return [cx + Math.sin((i * Math.PI) / 4) * q, cy - Math.cos((i * Math.PI) / 4) * q];
      });
      return `<polygon points="${pts(l)}" ${a}/>`;
    }
    case "fisk": {
      const h = r * 0.62;
      return `<path d="M${f(cx - r)} ${f(cy)}Q${f(cx - r * 0.2)} ${f(cy - h * 1.5)} ${f(cx + r * 0.5)} ${f(cy)}L${f(cx + r)} ${f(cy - h * 0.8)}L${f(cx + r)} ${f(cy + h * 0.8)}L${f(cx + r * 0.5)} ${f(cy)}Q${f(cx - r * 0.2)} ${f(cy + h * 1.5)} ${f(cx - r)} ${f(cy)}Z" ${a}/>`;
    }
    case "klover": {
      const leaves = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(
        ([dx, dy]) => `<circle cx="${f(cx + dx * r * 0.45)}" cy="${f(cy + dy * r * 0.45)}" r="${f(r * 0.47)}" ${a}/>`,
      );
      return `${leaves.join("")}<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.42)}" fill="${fill}"/>`;
    }
    case "flamme":
      return `<path d="M${f(cx)} ${f(cy - r)}C${f(cx + r * 0.25)} ${f(cy - r * 0.4)} ${f(cx + r * 0.75)} ${f(cy - r * 0.1)} ${f(cx + r * 0.62)} ${f(cy + r * 0.45)}C${f(cx + r * 0.5)} ${f(cy + r)} ${f(cx - r * 0.5)} ${f(cy + r)} ${f(cx - r * 0.62)} ${f(cy + r * 0.45)}C${f(cx - r * 0.75)} ${f(cy - r * 0.1)} ${f(cx - r * 0.25)} ${f(cy - r * 0.4)} ${f(cx)} ${f(cy - r)}Z" ${a}/>`;
  }
}

/** Symbolet som egen liten SVG. */
export function iconSvg(w: GlassWindow, size: number, fill = w.text): string {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 36 36" style="display:block">${symbolSvg(w.id, 18, 18, 15, fill, 1.5)}</svg>`;
}

function archPath(x: number, y: number, w: number, h: number): string {
  const s = w * 0.95;
  return `M${f(x)} ${f(y + h)}L${f(x)} ${f(y + s)}Q${f(x + w * 0.04)} ${f(y + s * 0.38)} ${f(x + w / 2)} ${f(y)}Q${f(x + w * 0.96)} ${f(y + s * 0.38)} ${f(x + w)} ${f(y + s)}L${f(x + w)} ${f(y + h)}Z`;
}

/** Rutemønsteret: diamanter i nyansene til vinduet, med enkelte gylne. */
function diamonds(w: number, h: number, cw: number, rnd: () => number, shades: readonly string[], shade: (c: string) => string, goldShare: number): string {
  const ch = cw * 1.45;
  const cols = Math.ceil(w / cw) + 2;
  const rows = Math.ceil(h / (ch / 2)) + 1;
  let out = "";
  for (let r = -1; r < rows; r++) {
    for (let k = -1; k < cols; k++) {
      const x = w / 2 + (k - Math.floor(cols / 2)) * cw + (r % 2 ? cw / 2 : 0);
      const y = (r * ch) / 2;
      if (x < -cw || x > w + cw) continue;
      const base = rnd() < goldShare ? pick(rnd, GOLDS) : pick(rnd, shades);
      out += `<polygon points="${pts([[x, y - ch / 2], [x + cw / 2, y], [x, y + ch / 2], [x - cw / 2, y]])}" fill="${shade(base)}"/>`;
    }
  }
  return out;
}

export interface LancetOptions {
  lit: boolean;
  seed?: number;
  /** Bredden på en rute. */
  cell?: number;
}

/**
 * Spissbuet kirkevindu, helt tent eller helt mørkt. Delvis tent lages ved å legge et tent vindu oppå
 * et mørkt med samme `seed` og klippe det nedenfra.
 */
export function lancetSvg(width: number, height: number, win: GlassWindow, { lit, seed = 1, cell = width / 5 }: LancetOptions): string {
  const rnd = rng(seed * 7919 + win.id.length);
  const outer = uid();
  const inner = uid();
  const bw = Math.max(5, width * 0.085);
  const shade = (c: string): string => (lit ? c : mixHex(c, BG, 0.74));
  const innerPath = archPath(bw, bw * 1.5, width - 2 * bw, height - bw * 2.5);

  const n = Math.max(1, Math.round(height / (bw * 2.6)));
  const sh = height / n;
  let frame = "";
  for (let i = 0; i < n; i++) {
    frame += `<rect x="0" y="${f(i * sh)}" width="${f(width)}" height="${f(sh)}" fill="${shade(i % 2 ? GOLDS[i % 4]! : win.shades[2])}"/>`;
  }
  const R = width * 0.27;
  const my = height * 0.44;
  const lw = Math.max(1.4, width * 0.015);
  return (
    `<svg aria-hidden="true" viewBox="0 0 ${f(width)} ${f(height)}" style="display:block;width:100%;height:100%">` +
    `<clipPath id="${outer}"><path d="${archPath(0, 0, width, height)}"/></clipPath><clipPath id="${inner}"><path d="${innerPath}"/></clipPath>` +
    `<g clip-path="url(#${outer})" stroke="${LEAD}" stroke-width="${f(lw)}"><rect width="${f(width)}" height="${f(height)}" fill="${LEAD}"/>${frame}</g>` +
    `<g clip-path="url(#${inner})" stroke="${LEAD}" stroke-width="${f(lw)}">${diamonds(width, height, cell, rnd, win.shades, shade, 0.07)}</g>` +
    `<path d="${innerPath}" fill="none" stroke="${LEAD}" stroke-width="${f(lw * 1.8)}"/>` +
    `<circle cx="${f(width / 2)}" cy="${f(my)}" r="${f(R)}" fill="${shade(win.shades[2])}" stroke="${LEAD}" stroke-width="${f(lw * 1.8)}"/>` +
    `<circle cx="${f(width / 2)}" cy="${f(my)}" r="${f(R * 0.84)}" fill="${shade(mixHex(win.shades[2], "#000000", 0.45))}" stroke="${LEAD}" stroke-width="${f(lw)}"/>` +
    symbolSvg(win.id, width / 2, my, R * 0.62, lit ? FLAME : mixHex(FLAME, BG, 0.45), lw) +
    `<path d="${archPath(0, 0, width, height)}" fill="none" stroke="${LEAD}" stroke-width="${f(lw * 2.6)}"/></svg>`
  );
}

/** En hel glassflate uten ramme (mobilen mens man synger). */
export function paneSvg(width: number, height: number, win: GlassWindow, seed = 4): string {
  return (
    `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice" style="display:block;width:100%;height:100%">` +
    `<g stroke="${LEAD}" stroke-width="5">${diamonds(width, height, width / 5, rng(seed), win.shades, (c) => c, 0.05)}</g></svg>`
  );
}

function sector(c: number, r0: number, r1: number, a0: number, a1: number): string {
  const q = (r: number, a: number): string => `${f(c + r * Math.sin(a))} ${f(c - r * Math.cos(a))}`;
  return `M${q(r0, a0)}L${q(r1, a0)}A${f(r1)} ${f(r1)} 0 0 1 ${q(r1, a1)}L${q(r0, a1)}A${f(r0)} ${f(r0)} 0 0 0 ${q(r0, a0)}Z`;
}

/** Rekkefølgen kronbladene tennes i, så de første fire havner spredt rundt vinduet. */
export const PETAL_ORDER = [0, 3, 5, 8, 10, 2, 6, 11, 4, 9, 1, 7] as const;

/** Feltet nummer `seat` tenner i et vindu med `n` felt. Også med mange felt spres de første rundt. */
export const petalAt = (seat: number, n: number): number => (n === 12 ? PETAL_ORDER[seat % 12]! : (seat * 11) % n);

export interface RoseOptions {
  /** Ett felt per plass (12, eller 30 i en stor gruppe). `null` er mørkt. */
  petals: readonly (GlassWindow | null)[];
  /** Radius på navet som andel av radien. */
  inner?: number;
  /** Demper alt (0–1), til bakgrunn. */
  dim?: number;
}

const PETAL_COLORS = [WINDOWS[0]!.shades[2], WINDOWS[1]!.shades[2], WINDOWS[0]!.shades[0], WINDOWS[2]!.shades[2]];

/** Felt `i` av `n` i rosevinduet, tent med vinduet `p` eller mørkt. */
function petal(size: number, i: number, n: number, p: GlassWindow | null, inner: number, dim: number): string {
  const R = size / 2;
  const w = (2 * Math.PI) / n;
  const a = (i - 0.5) * w;
  const m = a + w / 2;
  const t = Math.max(dim, p ? 0 : 0.78);
  const st = `stroke="${LEAD}" stroke-width="${f(size * 0.0046)}"`;
  const L = (x: number): number => inner + (0.87 - inner) * x;
  const q = (r: number, an: number): string => `${f(R + R * r * Math.sin(an))} ${f(R - R * r * Math.cos(an))}`;
  const [s1, s2] = p ? [p.shades[1], p.shades[2]] : [PETAL_COLORS[(i + 1) % 4]!, PETAL_COLORS[(i + 2) % 4]!];
  const sx = R + R * L(0.66) * Math.sin(m);
  const sy = R - R * L(0.66) * Math.cos(m);
  const small = Math.min(1, 12 / n + 0.2); // mange felt gir smale felt
  return (
    `<path d="${sector(R, R * inner, R * 0.9, a, a + w)}" fill="${mixHex(s2, BG, t)}" ${st}/>` +
    `<path d="M${q(inner + 0.03, m)}Q${q(L(0.3), m + w * 0.3)} ${q(L(0.6), m + w * 0.42)}Q${q(L(0.9), m + w * 0.42)} ${q(0.87, m)}` +
    `Q${q(L(0.9), m - w * 0.42)} ${q(L(0.6), m - w * 0.42)}Q${q(L(0.3), m - w * 0.3)} ${q(inner + 0.03, m)}Z" fill="${mixHex(s1, BG, t)}" ${st}/>` +
    (p
      ? symbolSvg(p.id, sx, sy, R * 0.085 * small, FLAME, size * 0.003)
      : `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(R * 0.05 * small)}" fill="${mixHex(GOLD, BG, Math.max(dim, 0.75))}" ${st}/>`)
  );
}

/** Bare det ene tente feltet, til å legge oppå et mørkt rosevindu av samme størrelse. */
export const petalSvg = (size: number, i: number, n: number, win: GlassWindow, inner = 0.5): string =>
  `<svg aria-hidden="true" viewBox="0 0 ${f(size)} ${f(size)}" style="display:block;width:100%;height:100%">${petal(size, i, n, win, inner, 0)}</svg>`;

/** Rosevinduet. Navet er en ensfarget sirkel; QR-koden legges oppå av den som bruker det. */
export function roseSvg(size: number, { petals, inner = 0.5, dim = 0 }: RoseOptions): string {
  const R = size / 2;
  const n = petals.length;
  const T = 2 * Math.PI;
  const st = `stroke="${LEAD}" stroke-width="${f(size * 0.0046)}"`;
  const D = (c: string, t = 0): string => mixHex(c, BG, Math.max(dim, t));
  let o = `<circle cx="${f(R)}" cy="${f(R)}" r="${f(R)}" fill="${LEAD}"/>`;
  for (let i = 0; i < n * 3; i++) {
    o += `<path d="${sector(R, R * 0.9, R * 0.985, (i * T) / n / 3, ((i + 1) * T) / n / 3)}" fill="${D(i % 3 === 1 ? GOLDS[i % 4]! : PETAL_COLORS[i % 4]!, 0.45)}" ${st}/>`;
  }
  petals.forEach((p, i) => (o += petal(size, i, n, p, inner, dim)));
  o += `<circle cx="${f(R)}" cy="${f(R)}" r="${f(R * inner)}" fill="${D(GOLD, 0.1)}" stroke="${LEAD}" stroke-width="${f(size * 0.006)}"/>`;
  return `<svg aria-hidden="true" viewBox="0 0 ${f(size)} ${f(size)}" style="display:block;width:100%;height:100%">${o}</svg>`;
}

/** Hvor mange ruter det er i hver ring, innerst først. Rutene blir omtrent like store. */
export function paneRings(n: number): number[] {
  const rings = n <= 8 ? 1 : n <= 24 ? 2 : 3;
  if (rings === 1) return [n];
  const weight = Array.from({ length: rings }, (_, i) => i + 1.4);
  const sum = weight.reduce((a, b) => a + b, 0);
  const out = weight.map((w) => Math.floor((n * w) / sum));
  out[rings - 1]! += n - out.reduce((a, b) => a + b, 0);
  return out;
}

/**
 * Fellesvinduet: ett rosevindu med `n` ruter og et nav. Hver rute er en gruppe med `data-pane`, navet har
 * `data-hub`. Laget `.lit` ligger oppå det mørke og vises av den som bruker det (klassen `on` på gruppen).
 */
export function togetherSvg(size: number, n: number): string {
  const R = size / 2;
  const T = 2 * Math.PI;
  const st = `stroke="${LEAD}" stroke-width="${f(size * 0.007)}" stroke-linejoin="round"`;
  const dark = (c: string): string => mixHex(c, BG, 0.78);
  const both = (d: string, c: string): string => `<path d="${d}" fill="${dark(c)}" ${st}/><path class="lit" d="${d}" fill="${c}" ${st}/>`;
  const hub = 0.2;
  const rings = paneRings(n);
  const step = (0.9 - hub) / rings.length;
  let o = `<circle cx="${f(R)}" cy="${f(R)}" r="${f(R)}" fill="${LEAD}"/>`;
  for (let i = 0; i < 36; i++) {
    o += `<path d="${sector(R, R * 0.915, R * 0.985, (i * T) / 36, ((i + 1) * T) / 36)}" fill="${mixHex(i % 3 === 1 ? GOLDS[i % 4]! : WINDOWS[i % 4]!.shades[2], BG, 0.4)}" ${st}/>`;
  }
  let pane = 0;
  rings.forEach((count, ring) => {
    const [r0, r1] = [hub + ring * step, hub + (ring + 1) * step];
    const w = T / count;
    for (let k = 0; k < count; k++) {
      const a = (k - 0.5) * w;
      const m = a + w / 2;
      const win = WINDOWS[(k + ring) % 4]!;
      const at = (r: number, an: number): string => `${f(R + R * r * Math.sin(an))} ${f(R - R * r * Math.cos(an))}`;
      const L = (t: number): number => r0 + (r1 - r0) * t;
      const leaf = `M${at(L(0.1), m)}Q${at(L(0.35), m + w * 0.42)} ${at(L(0.66), m + w * 0.36)}Q${at(L(0.92), m + w * 0.26)} ${at(L(0.92), m)}Q${at(L(0.92), m - w * 0.26)} ${at(L(0.66), m - w * 0.36)}Q${at(L(0.35), m - w * 0.42)} ${at(L(0.1), m)}Z`;
      o += `<g data-pane="${pane}" style="--i:${pane++}">${both(sector(R, R * r0, R * r1, a, a + w), win.shades[2])}${both(leaf, (k + ring) % 5 === 2 ? GOLD : win.shades[0])}</g>`;
    }
  });
  const c = `cx="${f(R)}" cy="${f(R)}" r="${f(R * hub)}"`;
  o += `<g data-hub=""><circle ${c} fill="${dark(GOLD)}" ${st}/><g class="lit"><circle ${c} fill="${GOLD}" ${st}/>${symbolSvg("stjerne", R, R, R * hub * 0.72, FLAME, size * 0.005)}</g></g>`;
  return `<svg aria-hidden="true" viewBox="0 0 ${f(size)} ${f(size)}" style="display:block;width:100%;height:100%">${o}</svg>`;
}
