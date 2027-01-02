// Standardtema: noter som glassruter med blyinnfatning. Mørke til noen synger, tente når de treffes.
// Rosevinduet bak ligger i HTML; Pixi tegner bare støvet i lyset.
import { GOLD, windowOf } from "@psalmstar/glass";
import { Container, Graphics } from "pixi.js";
import { mix, parseColor, type Background, type NoteDraw, type NoteStyle, type Palette, type SceneTheme } from "../theme";

const LEAD = 0x07060c;
const isGolden = (k: NoteDraw["kind"]): boolean => k === "golden" || k === "goldenRap";
const isRap = (k: NoteDraw["kind"]): boolean => k === "rap" || k === "goldenRap";

/** De skrå blylinjene som deler noten i ruter. */
function leadLines({ x, w, h }: NoteDraw): { xs: number[]; slant: number } {
  const panes = Math.max(1, Math.round(w / (h * 1.7)));
  const xs = Array.from({ length: panes - 1 }, (_, i) => x + ((i + 1) * w) / panes);
  return { xs, slant: Math.min(h * 0.28, w / panes / 3) };
}

function star(g: Graphics, cx: number, cy: number, r: number): void {
  const pts = Array.from({ length: 8 }, (_, i) => {
    const q = i % 2 === 0 ? r : r * 0.4;
    return [cx + Math.sin((i * Math.PI) / 4) * q, cy - Math.cos((i * Math.PI) / 4) * q];
  }).flat();
  g.poly(pts).fill(0xfff3cf).stroke({ width: 1.5, color: LEAD });
}

const glassNoteStyle: NoteStyle = {
  drawNote({ g, x, y, w, h, kind, color, active, palette }) {
    const base = isGolden(kind) ? palette.gold : color;
    if (kind === "freestyle") {
      // Frie noter gir ingen poeng: bare en tynn ramme.
      g.roundRect(x, y, w, h, 3).fill({ color: base, alpha: 0.08 }).stroke({ width: 1.5, color: mix(base, 0xffffff, 0.35), alpha: 0.5 });
      return;
    }
    if (active) g.roundRect(x - 3, y - 3, w + 6, h + 6, 5).fill({ color: base, alpha: 0.28 });
    g.roundRect(x, y, w, h, 3).fill(mix(base, palette.bg, 0.62));
  },

  drawHit({ g, x, y, w, h, kind, color, palette }) {
    if (kind === "freestyle") return;
    const base = isGolden(kind) ? palette.gold : color;
    g.roundRect(x - 2, y - 4, w + 4, h + 8, 5).fill({ color: base, alpha: 0.25 });
    g.roundRect(x, y, w, h, 3).fill(mix(base, 0xffffff, 0.12));
  },

  drawOver(d) {
    const { g, x, y, w, h, kind, color, active, palette } = d;
    if (kind === "freestyle") return;
    const gold = isGolden(kind);
    const { xs, slant } = leadLines(d);
    for (const lx of xs) g.moveTo(lx + slant, y).lineTo(lx - slant, y + h);
    if (xs.length) g.stroke({ width: 2.5, color: LEAD });
    if (isRap(kind)) {
      // Rap: bare stemme teller, så noten får vannrette streker i stedet for en tone å treffe.
      g.moveTo(x + 3, y + h / 3).lineTo(x + w - 3, y + h / 3).moveTo(x + 3, y + (2 * h) / 3).lineTo(x + w - 3, y + (2 * h) / 3);
      g.stroke({ width: 1.5, color: 0xffffff, alpha: 0.35 });
    }
    g.roundRect(x, y, w, h, 3).stroke({
      width: 2.5,
      color: gold ? palette.gold : mix(mix(color, 0xffffff, 0.45), palette.bg, active ? 0 : 0.35),
    });
    if (gold && w > h) star(g, x + w / 2, y + h / 2, h * 0.42);
  },
};

function createDust(p: Palette): Background {
  const container = new Container();
  const dust = new Graphics();
  container.addChild(dust);
  const specks = Array.from({ length: 36 }, (_, i) => ({
    x: (i * 0.6180339) % 1,
    y: (i * 0.7548776) % 1,
    r: 0.8 + ((i * 7) % 5) * 0.4,
    speed: 0.004 + ((i * 13) % 7) * 0.0015,
  }));
  let w = 1;
  let h = 1;
  let time = 0;
  // Støvet står stille for dem som har bedt om mindre bevegelse.
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return {
    container,
    resize(width, height) {
      w = width;
      h = height;
    },
    update(_songMs, dtMs) {
      const dt = still ? 0 : dtMs / 1000;
      time += dt;
      dust.clear();
      for (const s of specks) {
        s.y -= s.speed * dt;
        if (s.y < -0.02) s.y = 1.02;
        dust.circle(s.x * w + Math.sin(time * 0.4 + s.x * 20) * 6, s.y * h, s.r);
      }
      dust.fill({ color: mix(p.gold, 0xffffff, 0.4), alpha: 0.2 });
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}

/** Lys tekstfarge til en spiller, som tall. */
const textColorOf = (p: { avatar: string; color: string }): number => parseColor(windowOf(p).text) ?? parseColor(GOLD)!;

export const kirkeglassTheme: SceneTheme = {
  id: "kirkeglass",
  createBackground: createDust,
  noteStyle: glassNoteStyle,
};
