// Farger og de fire spillervinduene. CSS-variablene i tokens.css har samme verdier.
export const LEAD = "#07060c";
export const BG = "#0f0d18";
export const GOLD = "#f2b632";
export const GOLDS = ["#f2b632", "#ffcf5c", "#d9921a", "#f7c04a"] as const;
/** Lyset i symbolene når glasset er tent. */
export const FLAME = "#ffd873";

export type SymbolId = "stjerne" | "fisk" | "klover" | "flamme";

/** Ett spillervindu: farge og symbol hører alltid sammen, så ingen trenger å skille på farge alene. */
export interface GlassWindow {
  /** Brukes som `Player.avatar`. */
  id: SymbolId;
  /** Hovedfargen, brukes som `Player.color`. */
  color: string;
  /** Fire nyanser til rutene. */
  shades: readonly [string, string, string, string];
  /** Lys variant til tekst på mørk bunn. */
  text: string;
}

export const WINDOWS: readonly GlassWindow[] = [
  { id: "stjerne", color: "#2f6fe0", shades: ["#2f6fe0", "#3f86f0", "#2459c2", "#5a9bf7"], text: "#8fbcff" },
  { id: "fisk", color: "#d42a48", shades: ["#d42a48", "#e8405a", "#b01c3a", "#f0607a"], text: "#ff9aac" },
  { id: "klover", color: "#1ea36b", shades: ["#1ea36b", "#2fbd80", "#178a5c", "#55d29b"], text: "#7fe6b7" },
  { id: "flamme", color: "#8d55d6", shades: ["#8d55d6", "#a26de6", "#7440b8", "#b98bf0"], text: "#d0b0ff" },
];

/** Vinduet til en spiller. Ukjent avatar (eldre data) finner vinduet på fargen, ellers det første. */
export function windowOf(p: { avatar: string; color?: string }): GlassWindow {
  return WINDOWS.find((w) => w.id === p.avatar) ?? WINDOWS.find((w) => w.color === p.color) ?? WINDOWS[0]!;
}

/** Blander to «#rrggbb»-farger (t = 0 gir a, 1 gir b). */
export function mixHex(a: string, b: string, t: number): string {
  const ch = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
