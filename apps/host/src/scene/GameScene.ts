// Spillscenen. Leser bare GameStore (bygget av HostEvent-er) og tegner; regner ingen poeng.
import { Container, type Application } from "pixi.js";
import { restsAt, turnAt } from "../game/state";
import { computeLayout, type ScreenLayout } from "../game/layout";
import type { GameStore } from "../game/store";
import { LaneView } from "./LaneView";
import { LyricsView } from "./LyricsView";
import { IdleView } from "./Overlays";
import { parseColor, readPalette, type Background, type Palette, type SceneTheme } from "./theme";

export class GameScene {
  readonly root = new Container();
  private readonly palette: Palette;
  private readonly background: Background;
  private readonly game = new Container();
  private readonly idle: IdleView;
  private lanes: LaneView[] = [];
  /** Hvem som deler hver bane. */
  private groups: string[][] = [];
  private lyrics: LyricsView[] = [];
  private builtSerial = -1;
  private width = 1;
  private height = 1;
  private layout: ScreenLayout | null = null;

  constructor(
    private readonly app: Application,
    private readonly store: GameStore,
    private readonly theme: SceneTheme,
    palette: Palette = readPalette(),
  ) {
    this.palette = palette;
    this.background = theme.createBackground(palette);
    this.idle = new IdleView(palette);
    this.root.addChild(this.background.container, this.game, this.idle.root);
    app.stage.addChild(this.root);
    this.resize(app.screen.width, app.screen.height);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.background.resize(this.width, this.height);
    this.idle.resize(this.width, this.height);
    this.builtSerial = -1; // legg ut på nytt
  }

  /** Én frame. `wallMs` er `performance.now()`, `dtMs` tiden siden forrige frame. */
  update(wallMs: number, dtMs: number): void {
    const st = this.store.state;
    const now = this.store.now(wallMs);
    this.background.update(now, dtMs);

    const playing = st.phase !== "idle" && st.song !== null;
    this.idle.root.visible = !playing;
    this.game.visible = playing;
    if (!playing) return;

    if (this.builtSerial !== st.songSerial) this.rebuild();
    for (const lane of this.lanes) lane.update(now);
    for (const l of this.lyrics) l.update(now, dtMs);
    if (st.party) this.challenge(now, dtMs);
  }

  /** Party: teksten eller notene er borte en stund, og banen til dem som står over, er svak. */
  private challenge(now: number, dtMs: number): void {
    const plan = this.store.state.party;
    const kind = turnAt(plan, now)?.kind;
    const step = Math.min(1, dtMs / 250);
    const towards = (was: number, on: boolean): number => was + ((on ? 1 : 0) - was) * step;
    for (const l of this.lyrics) l.root.alpha = towards(l.root.alpha, kind !== "noLyrics");
    this.groups.forEach((ids, i) => {
      const lane = this.lanes[i]!;
      lane.showNotes(towards(lane.notesShown, kind !== "noNotes"));
      if (ids.every((id) => restsAt(plan, id, now))) lane.root.alpha *= 0.35;
    });
  }

  /** Bygger baner og tekstblokker for gjeldende sang og størrelse. */
  private rebuild(): void {
    const st = this.store.state;
    const song = st.song!;
    this.builtSerial = st.songSerial;
    for (const l of this.lanes) l.destroy();
    for (const l of this.lyrics) l.destroy();

    // Hvilke stemmer er i bruk? Én tekstblokk per stemme (maks to).
    const tracks = [...new Set(st.players.map((p) => p.trackIndex))].sort((a, b) => a - b).slice(0, 2);
    const layout = computeLayout(this.width, this.height, st.party?.teams.length || st.players.length, tracks.length, st.mode);
    this.layout = layout;

    const shared = st.mode === "singAlong" || st.mode === "passTheMic";
    const teams = st.party?.teams.map((ids) => ids.flatMap((id) => st.byId.get(id) ?? [])) ?? [];
    const groups = teams.length ? teams : shared ? [st.players] : st.players.slice(0, 4).map((ps) => [ps]);
    this.groups = groups.map((g) => g.map((p) => p.player.id));
    this.lanes = groups.map((singers, i) => {
      const lane = new LaneView(this.theme, this.palette);
      lane.setup(layout.lanes[i]!, singers, song.tracks[singers[0]?.trackIndex ?? 0] ?? [], st.legs);
      this.game.addChild(lane.root);
      return lane;
    });

    this.lyrics = tracks.map((trackIndex, i) => {
      const accents = st.players
        .filter((p) => p.trackIndex === trackIndex)
        .map((p) => parseColor(p.player.color) ?? this.palette.blue);
      const v = new LyricsView(this.palette, tracks.length);
      v.setup(layout.lyrics[i]!, song.tracks[trackIndex] ?? [], accents);
      this.game.addChild(v.root);
      return v;
    });
  }

  destroy(): void {
    this.background.destroy();
    this.root.destroy({ children: true });
  }

  get currentLayout(): ScreenLayout | null {
    return this.layout;
  }
}
