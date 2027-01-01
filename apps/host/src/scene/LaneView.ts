// En rullende notebane: for én spiller, eller for alle når de synger de samme linjene (felles vindu og stafett). Vindu, navn og poeng er HTML (screens/game/Hud.tsx).
import { Container, Graphics, Text } from "pixi.js";
import type { LineRating, LineView, RelayLeg } from "@psalmstar/protocol";
import { symbolSvg, windowOf } from "@psalmstar/glass";
import type { LaneLayout } from "../game/layout";
import { legIndexAt, type PlayerState } from "../game/state";
import { uiText } from "../uiText";
import { isHitPoint, trailSegments } from "../game/trail";
import {
  midiToY,
  noteHeight,
  nowX,
  overlap,
  rowCount,
  timeToX,
  trackPitchRange,
  visibleNotes,
  visibleRange,
  type PitchRange,
  type Viewport,
} from "../game/timeline";
import { FONT_STACK, mix, parseColor, type Palette, type SceneTheme } from "./theme";

/** Hvor mange ms notebanen viser, og hvor «nå»-streken står. */
const WINDOW_MS = 5000;
const NOW_FRAC = 0.2;

const POPUP_MS = 1600;

export class LaneView {
  readonly root = new Container();
  private readonly panel = new Graphics();
  private readonly grid = new Graphics();
  private readonly clip = new Container();
  private readonly clipMask = new Graphics();
  private readonly notes = new Graphics();
  private readonly trail = new Graphics();
  private readonly nowLine = new Graphics();
  private readonly badge = new Graphics();
  private readonly popupText: Text;

  private singers: readonly PlayerState[] = [];
  private legs: readonly RelayLeg[] = [];
  /** Alle synger samtidig på samme bane. */
  private crowd = false;
  private lines: readonly LineView[] = [];
  private range: PitchRange = { min: 55, max: 66 };
  private layout!: LaneLayout;
  private vp!: Viewport;
  private color = 0xffffff;
  private noteH = 16;

  private popupKey = "";

  constructor(
    private readonly theme: SceneTheme,
    private readonly palette: Palette,
  ) {
    this.popupText = new Text({
      text: "",
      style: { fontFamily: FONT_STACK, fontSize: 30, fontWeight: "800", fill: palette.gold },
    });
    this.popupText.style.stroke = { color: palette.bg, width: 5, join: "round" };
    this.popupText.anchor.set(0, 0);

    this.clip.mask = this.clipMask;
    this.clip.addChild(this.notes, this.trail);
    this.root.addChild(this.panel, this.grid, this.clipMask, this.clip, this.badge, this.nowLine, this.popupText);
  }

  /** Kobler banen til en spiller og en stemme. Kalles ved ny sang og ved endret størrelse. */
  setup(layout: LaneLayout, singers: readonly PlayerState[], lines: readonly LineView[], legs: readonly RelayLeg[] = []): void {
    this.layout = layout;
    this.singers = singers;
    this.legs = legs;
    this.crowd = singers.length > 1 && legs.length === 0;
    this.lines = lines;
    this.color = this.crowd ? this.palette.blue : this.colorOf(singers[0]);
    this.range = trackPitchRange(lines);
    const hw = layout.highway;
    this.vp = { x: hw.x, width: hw.w, nowFrac: NOW_FRAC, windowMs: WINDOW_MS };
    this.noteH = noteHeight(this.range, hw.h);
    this.drawStatic();
  }

  private colorOf(ps: PlayerState | undefined): number {
    return (ps && parseColor(ps.player.color)) ?? this.palette.blue;
  }

  /** Fargen på en note: i stafett følger den sangeren som har linja. */
  private colorAt(startMs: number): number {
    const leg = this.legs[legIndexAt(this.legs, startMs)];
    return leg ? this.colorOf(this.singers.find((s) => s.player.id === leg.playerId)) : this.color;
  }

  private drawStatic(): void {
    const { highway: hw } = this.layout;
    const p = this.palette;
    this.panel.clear();
    this.panel.roundRect(hw.x, hw.y, hw.w, hw.h, 6).fill({ color: p.panel, alpha: 0.94 });

    this.clipMask.clear().roundRect(hw.x, hw.y, hw.w, hw.h, 6).fill(0xffffff);

    // Tonerader: svake linjer per halvtone, kraftigere ved hver C.
    this.grid.clear();
    const rows = rowCount(this.range);
    const rh = hw.h / rows;
    for (let i = 0; i <= rows; i++) {
      const y = hw.y + i * rh;
      this.grid.moveTo(hw.x + 8, y).lineTo(hw.x + hw.w - 8, y);
    }
    this.grid.stroke({ width: 1, color: 0x2c2742 });
    for (let m = this.range.min; m <= this.range.max; m++) {
      if (m % 12 !== 0) continue;
      const y = midiToY(m, this.range, hw.y, hw.h);
      this.grid.moveTo(hw.x + 8, y).lineTo(hw.x + hw.w - 8, y);
    }
    this.grid.stroke({ width: 1.5, color: p.gold, alpha: 0.18 });

    // «Nå»-streken.
    const nx = nowX(this.vp);
    this.nowLine.clear();
    this.nowLine.rect(nx - 6, hw.y, 12, hw.h).fill({ color: p.gold, alpha: 0.12 });
    this.nowLine.moveTo(nx, hw.y).lineTo(nx, hw.y + hw.h).stroke({ width: 3, color: p.gold });

    // Symbolet til spilleren, så banen kjennes igjen uten å skille på farge.
    this.badge.clear();
    if (this.singers.length !== 1) return;
    const win = windowOf(this.singers[0]!.player);
    const r = Math.min(13, hw.h * 0.16);
    this.badge.svg(`<svg>${symbolSvg(win.id, 0, 0, r, win.text, 1.5)}</svg>`);
    this.badge.position.set(hw.x + hw.w - r * 2, hw.y + hw.h / 2);
  }

  /** Party: notene kan være borte en stund. Strekene etter stemmene står. */
  showNotes(alpha: number): void {
    this.notes.alpha = alpha;
  }
  get notesShown(): number {
    return this.notes.alpha;
  }

  update(now: number): void {
    const { highway: hw } = this.layout;
    const style = this.theme.noteStyle;
    const range = this.range;

    // --- Notebane ---
    const [from, to] = visibleRange(now, this.vp);
    const g = this.notes;
    g.clear();
    for (const n of visibleNotes(this.lines, from, to)) {
      const x = timeToX(n.startMs, now, this.vp);
      const w = Math.max(3, timeToX(n.endMs, now, this.vp) - x);
      const y = midiToY(n.midi, range, hw.y, hw.h) - this.noteH / 2;
      const d = {
        g,
        x,
        y,
        w,
        h: this.noteH,
        kind: n.kind,
        color: this.colorAt(n.startMs),
        active: now >= n.startMs && now < n.endMs,
        palette: this.palette,
      };
      style.drawNote(d);
      for (const ps of n.kind === "freestyle" ? [] : this.singers) {
        for (const span of ps.hits) {
          if (span.end < n.startMs) continue;
          if (span.start > n.endMs) break;
          const o = overlap(span.start, span.end, n.startMs, n.endMs);
          if (!o) continue;
          const hx = timeToX(o[0], now, this.vp);
          const hwid = Math.max(2, timeToX(o[1], now, this.vp) - hx);
          style.drawHit({ ...d, x: hx, w: hwid });
        }
      }
      style.drawOver?.(d);
    }

    this.trail.clear();
    for (const ps of this.singers) this.drawTrail(ps, now, from);

    this.root.alpha = this.singers.some((ps) => ps.player.connected) ? 1 : 0.4;

    this.updatePopup(now);
  }

  private drawTrail(ps: PlayerState, now: number, from: number): void {
    const g = this.trail;
    const color = this.colorOf(ps);
    const trail = ps.trail;
    if (trail.length === 0) return;
    const hw = this.layout.highway;
    const yOf = (midi: number): number => Math.max(hw.y + 4, Math.min(hw.y + hw.h - 4, midiToY(midi, this.range, hw.y, hw.h)));
    // Stykkene bestemmes i ren logikk (game/trail.ts); her gjør vi dem om til piksler.
    const seg = trailSegments(trail, this.lines, from - 100);
    const toPx = (flat: number[]): number[] =>
      flat.map((v, i) => (i % 2 === 0 ? timeToX(v, now, this.vp) : yOf(v)));
    const miss = toPx(seg.miss);
    const hit = toPx(seg.hit);
    const stroke = (pts: number[], width: number, color: number, alpha: number): void => {
      if (pts.length === 0) return;
      for (let i = 0; i < pts.length; i += 4) g.moveTo(pts[i]!, pts[i + 1]!).lineTo(pts[i + 2]!, pts[i + 3]!);
      g.stroke({ width, color, alpha, cap: "round", join: "round" });
    };
    if (this.crowd) {
      // Mange streker oppå hverandre: tynne, i fargen til hver sanger, så man finner sin egen.
      stroke(miss, 3, mix(color, 0xffffff, 0.35), 0.6);
      stroke(hit, 3, mix(color, 0xffffff, 0.35), 0.9);
    } else {
      stroke(miss, 4, 0xffffff, 0.75);
      stroke(hit, 9, mix(color, 0xffffff, 0.2), 0.3);
      stroke(hit, 4, 0xffffff, 1);
    }

    // Markør i enden av kurven: «her synger du nå».
    const last = trail[trail.length - 1]!;
    if (last.midi !== null && now - last.t < 160) {
      const x = timeToX(last.t, now, this.vp);
      const y = yOf(last.midi);
      g.circle(x, y, 11).fill({ color, alpha: 0.35 });
      g.circle(x, y, 6.5).fill({ color: isHitPoint(this.lines, last) ? 0xffffff : mix(color, 0xffffff, 0.35) });
    }
  }

  private updatePopup(now: number): void {
    // Den ferskeste. I et felles vindu er de like for alle.
    const pop = this.singers.reduce<PlayerState["popup"]>((a, s) => (s.popup && (!a || s.popup.atMs > a.atMs) ? s.popup : a), null);
    const t = this.popupText;
    if (!pop) {
      t.visible = false;
      return;
    }
    const age = now - pop.atMs;
    if (age < 0 || age > POPUP_MS) {
      t.visible = false;
      return;
    }
    const key = `${pop.lineIndex}:${pop.rating}:${pop.atMs}`;
    if (key !== this.popupKey) {
      this.popupKey = key;
      t.text = uiText.rating[pop.rating];
      t.style.fill = pop.rating === "poor" ? this.palette.dim : pop.rating === "perfect" ? 0xffffff : pop.rating === "ok" ? this.palette.text : this.palette.gold;
      t.style.fontSize = Math.round(Math.max(18, Math.min(40, this.layout.highway.h * 0.2)));
    }
    const k = age / POPUP_MS;
    t.visible = true;
    t.alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    t.x = nowX(this.vp) + 22;
    t.y = this.layout.highway.y + 6 - 14 * k;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
