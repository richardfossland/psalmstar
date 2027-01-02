// Vertens rom (W2): hvem som er med, hvilken mobil de sitter på, og hva mobilene skal vise.
// Ren logikk uten nett og DOM: meldinger inn, meldinger ut via `send`.
import { WINDOWS, windowOf, type GlassWindow } from "@psalmstar/glass";
import {
  MAX_PLAYERS_PER_ROOM,
  PROTOCOL_VERSION,
  type ClientMessage,
  type HostToRelay,
  type PhoneScreen,
  type PitchFrame,
  type Player,
  type RelayToHost,
  type WishSong,
} from "@psalmstar/protocol";
import { MAX_PLAYERS } from "../screens/start/setup";

const MAX_NAME = 14;
/** Forsinkelsen en mobil starter med, til den er målt i første sang (se `latency.rs`). */
export const PHONE_LATENCY_MS = 80;
/** En mobil som har vært borte så lenge, vises ikke lenger. Plassen er der fortsatt når den kommer tilbake. */
export const FORGET_MS = 3 * 60 * 1000;
/** En mobil som falt ut for så kort tid siden, regnes fortsatt som med: den kobler seg på igjen av seg selv. */
export const REJOIN_MS = 20_000;
/** Så mange plasser huskes, med dem som er gått. Poengene følger plassen. */
const MAX_REMEMBERED = 100;
/** Flere frames enn dette i én pakke tas ikke imot (mobilen sender maks 50). */
const MAX_FRAMES = 100;
/** Frames per sekund fra én spiller (mobilen sender 50). Bøtta rommer det som hoper seg opp når nettet hikker. */
const FRAMES_PER_SEC = 150;
const FRAME_BURST = 600;
/** Tegn i ett sammensatt tegn (familie-emoji er sju), så ett «tegn» ikke kan fylle hele skjermen. */
const MAX_CLUSTER = 14;

export interface RoomPlayer {
  player: Player;
  /** Hemmelig. Mobilen må vise den for å få plassen tilbake. */
  key: string;
  /** Tilkoblingen i reléet, eller `null` når mobilen er borte. */
  conn: string | null;
  screen: PhoneScreen;
  /** Når mobilen forsvant (vertens klokke). */
  goneAt: number | null;
  /** Nummeret i rosevinduet, fra 0. Lobbyen gjør det om til et felt (`petalAt`). */
  petal: number;
  /** Sangen mobilen ønsker seg. */
  wish: string | null;
}

export interface RosterOptions {
  send: (msg: HostToRelay) => void;
  now?: () => number;
  /** Kalles når noe skjermen viser, er endret. */
  onChange?: () => void;
  /** Reservenavn, f.eks. «Sanger 2». */
  fallbackName?: (n: number) => string;
  randomId?: () => string;
  /** Sangene mobilene kan ønske seg. */
  songs?: readonly WishSong[];
}

/** Det brukeren ser på som ett tegn. Uten `Intl.Segmenter` telles kodepunkter. */
function graphemes(s: string): string[] {
  if (typeof Intl.Segmenter !== "function") return [...s];
  return Array.from(new Intl.Segmenter("nb").segment(s), (x) => x.segment);
}

/** Styretegn, mellomrom og tegn som ser tomme ut. Uten «lookbehind», som Safari før 16.4 ikke kan lese. */
const JUNK = /[\p{C}\p{Z}\s\u115F\u1160\u2800\u3164\uFFA0]+/gu;
/** Emoji holdes hele: skjøten og flaggmerkene inni dem er også styretegn. */
const EMOJI = /\p{Extended_Pictographic}/u;
const INVISIBLE = /^[\p{Default_Ignorable_Code_Point}\p{M}\p{C}\p{Z}\s]*$/u;

const cut = (s: string, n: number): string => graphemes(s).slice(0, n).join("").trim();

/** Navn fra en mobil: uten styretegn, uten doble mellomrom, synlig, og kort nok til skjermen. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = graphemes(raw.slice(0, 500).normalize("NFC"))
    .map((g) => (EMOJI.test(g) ? g : g.replace(JUNK, " ")))
    .join("")
    .replace(/ {2,}/g, " ")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .trim();
  const name = cut(graphemes(s).filter((g) => [...g].length <= MAX_CLUSTER).join(""), MAX_NAME);
  return INVISIBLE.test(name) ? "" : name;
}

/** `name` med nummer `n` bak, innenfor lengden. */
const numbered = (name: string, n: number): string => (n < 2 ? name : `${cut(name, MAX_NAME - ` ${n}`.length)} ${n}`);
const same = (a: string, b: string): boolean => a.toLocaleLowerCase("nb") === b.toLocaleLowerCase("nb");

/**
 * Frames fra nettet er data vi ikke stoler på: alt som ikke er endelige tall, kastes, og
 * `playerId` settes av verten. (Én ugyldig frame ville ellers stoppet poengmotoren.)
 */
export function cleanFrames(raw: unknown, playerId: string): PitchFrame[] {
  if (!Array.isArray(raw)) return [];
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const unit = (x: number): number => Math.min(1, Math.max(0, x));
  const out: PitchFrame[] = [];
  for (const f of raw.slice(0, MAX_FRAMES) as (Partial<PitchFrame> | null)[]) {
    if (!f || !num(f.t) || !num(f.clarity) || !num(f.rms)) continue;
    const midi = num(f.midi) && f.midi >= 0 && f.midi <= 127 ? f.midi : null;
    out.push({ playerId, t: f.t, midi, clarity: unit(f.clarity), rms: unit(f.rms) });
  }
  return out;
}

export class Roster {
  players: RoomPlayer[] = [];
  /** Spillere som synger nå, og ikke skal glemmes selv om de faller ut. */
  private locked = new Set<string>();
  /** Hvor mange frames hver spiller har igjen å sende. */
  private readonly budget = new WeakMap<RoomPlayer, { tokens: number; at: number }>();
  /** Tilkoblingen spilleren sist fikk sanglista på. */
  private readonly listed = new WeakMap<RoomPlayer, string>();
  /** Forsinkelsen nye mobiler starter med. Lydsjekken legger til det høyttaleren bruker. */
  startLatencyMs = PHONE_LATENCY_MS;
  private readonly frameListeners = new Set<(frames: readonly PitchFrame[]) => void>();
  private readonly now: () => number;
  private readonly randomId: () => string;

  constructor(private readonly opts: RosterOptions) {
    this.now = opts.now ?? (() => performance.now());
    this.randomId = opts.randomId ?? (() => crypto.randomUUID());
  }

  /** De som er her, og de som nettopp ble borte. */
  get visible(): RoomPlayer[] {
    return this.players.filter((p) => p.goneAt === null || this.locked.has(p.player.id) || this.now() - p.goneAt < FORGET_MS);
  }

  isHere(p: RoomPlayer): boolean {
    return p.goneAt === null || this.now() - p.goneAt < REJOIN_MS;
  }

  /** De som kan velges til å synge: her nå, eller nettopp falt ut. */
  get present(): RoomPlayer[] {
    return this.players.filter((p) => this.isHere(p));
  }

  // ---------- Fra reléet ----------

  handle(msg: RelayToHost): void {
    switch (msg.type) {
      case "ready": {
        // Ny tilkobling for oss. Mobilene som fortsatt er der, sender `Join` på nytt av seg selv.
        const here = new Set(msg.conns);
        for (const p of this.players) if (p.conn !== null && !here.has(p.conn)) this.markGone(p);
        this.changed();
        return;
      }
      case "playerConnected":
        return; // plassen gis først når mobilen sender `Join`
      case "playerDisconnected": {
        const p = this.byConn(msg.conn);
        if (!p) return;
        this.markGone(p);
        this.changed();
        return;
      }
      case "fromPlayer":
        this.fromPlayer(msg.conn, msg.msg);
    }
  }

  private fromPlayer(conn: string, msg: ClientMessage): void {
    switch (msg.type) {
      case "join":
        this.join(conn, msg);
        return;
      case "ping":
        this.opts.send({
          type: "toPlayer",
          conn,
          msg: { type: "pong", id: msg.id, clientSent: msg.clientSent, hostTime: this.now() },
        });
        return;
      case "wish": {
        const p = this.byConn(conn);
        if (!p) return;
        const known = this.opts.songs?.some((s) => s.id === msg.songId);
        this.setWish(p, known ? msg.songId : null);
        this.changed();
        return;
      }
      case "answer": {
        const p = this.byConn(conn);
        const s = p?.screen;
        // Bare det første svaret på sitatet som vises nå.
        if (!p || s?.screen !== "quiz" || s.round !== msg.round || s.chosen !== null || s.bible !== null) return;
        this.setScreen(p.player.id, { ...s, chosen: msg.bible === true });
        this.changed();
        return;
      }
      case "vote": {
        const p = this.byConn(conn);
        const s = p?.screen;
        if (!p || s?.screen !== "vote" || s.chosen !== null || !s.options.some((o) => o.id === msg.id)) return;
        this.setScreen(p.player.id, { ...s, chosen: msg.id });
        this.changed();
        return;
      }
      case "frames": {
        const p = this.byConn(conn);
        // Bare mens storskjermen faktisk hører på denne spilleren.
        if (!p || (p.screen.screen !== "singing" && p.screen.screen !== "listening")) return;
        const frames = this.withinBudget(p, cleanFrames(msg.frames, p.player.id));
        if (frames.length) for (const l of this.frameListeners) l(frames);
      }
    }
  }

  private withinBudget(p: RoomPlayer, frames: PitchFrame[]): PitchFrame[] {
    const now = this.now();
    const b = this.budget.get(p) ?? { tokens: FRAME_BURST, at: now };
    b.tokens = Math.min(FRAME_BURST, b.tokens + (Math.max(0, now - b.at) * FRAMES_PER_SEC) / 1000);
    b.at = now;
    this.budget.set(p, b);
    const ok = frames.slice(0, Math.floor(b.tokens));
    b.tokens -= ok.length;
    return ok;
  }

  /**
   * To som er her, skal ikke hete det samme: den som kom sist får « 2», « 3» …
   * Navn til dem som nettopp falt ut, holdes av til de kommer tilbake.
   */
  private uniqueName(base: string, p: RoomPlayer | undefined): string {
    const others = this.visible.filter((q) => q !== p);
    if (p) {
      // Har vi alt et nummer på dette navnet, beholder vi det.
      const own = p.player.name;
      const n = Number(/ (\d+)$/.exec(own)?.[1] ?? 1);
      const taken = others.some((q) => q.conn !== null && same(q.player.name, own));
      if (!taken && (same(own, base) || same(own, numbered(base, n)))) return numbered(base, same(own, base) ? 1 : n);
    }
    let n = 1;
    while (others.some((q) => same(q.player.name, numbered(base, n)))) n++;
    return numbered(base, n);
  }

  /** «Sanger 2», eller neste ledige nummer. */
  private freeFallback(n: number): string {
    const make = this.opts.fallbackName;
    if (!make) return "?";
    while (this.visible.some((q) => same(q.player.name, make(n)))) n++;
    return make(n);
  }

  private join(conn: string, msg: Extract<ClientMessage, { type: "join" }>): void {
    let p = this.byConn(conn);
    const re = msg.rejoin;
    if (!p && re) {
      p = this.players.find((q) => q.player.id === re.playerId && q.key === re.key);
      if (p) p.conn = conn;
    }
    const name = cleanName(msg.name);
    const others = this.players.filter((q) => q !== p && q.conn !== null);
    const used = new Set(others.map((q) => q.petal));
    const freePetal = () => Array.from({ length: MAX_PLAYERS_PER_ROOM }, (_, i) => i).find((i) => !used.has(i)) ?? 0;
    if (p) {
      p.goneAt = null;
      if (used.has(p.petal)) p.petal = freePetal(); // noen tok feltet imens
      p.player = { ...p.player, connected: true, name: this.uniqueName(name || p.player.name, p) };
    } else {
      if (others.length >= MAX_PLAYERS_PER_ROOM) {
        this.opts.send({ type: "kick", conn }); // reléet slipper egentlig ikke inn flere enn dette
        return;
      }
      if (this.players.length >= MAX_REMEMBERED) {
        const oldest = this.players
          .filter((q) => q.conn === null && !this.locked.has(q.player.id))
          .sort((a, b) => (a.goneAt ?? 0) - (b.goneAt ?? 0))[0];
        this.players = this.players.filter((q) => q !== oldest);
      }
      const win = this.freeWindow(windowOf({ avatar: String(msg.avatar), color: String(msg.color) }), others);
      p = {
        player: {
          id: this.randomId(),
          name: name ? this.uniqueName(name, undefined) : this.freeFallback(others.length + 1),
          color: win.color,
          avatar: win.id,
          source: { kind: "phone" },
          latencyMs: this.startLatencyMs,
          connected: true,
        },
        key: this.randomId(),
        conn,
        screen: { screen: "lobby" },
        goneAt: null,
        petal: freePetal(),
        wish: null,
      };
      this.players = [...this.players, p];
    }
    this.welcome(p);
    // Hele lista bare én gang per tilkobling, så gjentatte `Join` ikke gir mye trafikk tilbake.
    if (this.opts.songs && this.listed.get(p) !== conn) {
      this.listed.set(p, conn);
      this.toPlayer(p, { type: "songs", songs: [...this.opts.songs] });
    }
    this.toPlayer(p, { type: "wished", songId: p.wish });
    this.changed();
  }

  private setWish(p: RoomPlayer, songId: string | null): void {
    p.wish = songId;
    this.toPlayer(p, { type: "wished", songId });
  }

  /** Sangen er sunget, så ønskene om den er oppfylt. */
  fulfil(songId: string): void {
    for (const p of this.players) if (p.wish === songId) this.setWish(p, null);
    this.changed();
  }

  /** Målt i lydsjekken eller mens spilleren sang. Neste sang starter med den. */
  setLatency(id: string, latencyMs: number): void {
    const p = this.byId(id);
    if (!p) return;
    p.player = { ...p.player, latencyMs };
    this.changed(); // så den er med etter en omlasting
  }

  // ---------- Til mobilene ----------

  private welcome(p: RoomPlayer): void {
    if (p.conn === null) return;
    this.toPlayer(p, { type: "welcome", protocolVersion: PROTOCOL_VERSION, player: p.player, rejoinKey: p.key });
    this.toPlayer(p, { type: "state", screen: p.screen });
  }

  private toPlayer(p: RoomPlayer, msg: Extract<HostToRelay, { type: "toPlayer" }>["msg"]): void {
    if (p.conn !== null) this.opts.send({ type: "toPlayer", conn: p.conn, msg });
  }

  /** Hva mobilen skal vise. Huskes, så en mobil som kommer tilbake får riktig skjerm. */
  setScreen(id: string, screen: PhoneScreen): void {
    const p = this.byId(id);
    if (!p) return;
    p.screen = screen;
    this.toPlayer(p, { type: "state", screen });
  }

  /** Alle tilbake til lobbyen, og ingen plasser er låst lenger. */
  allToLobby(): void {
    this.locked.clear();
    for (const p of this.players) this.setScreen(p.player.id, { screen: "lobby" });
  }

  arm(ids: readonly string[], startsInMs: number): void {
    for (const id of ids) {
      const p = this.byId(id);
      if (p) this.toPlayer(p, { type: "arm", startsInMs, noiseCalibrationMs: 0 });
    }
  }

  /**
   * Låser plassene til dem som skal synge, og sørger for at ingen av dem har samme vindu.
   * Den som må bytte, får beskjed på mobilen. Gir spillerne i rekkefølgen de står på skjermen.
   * Er det lov til å være flere enn det finnes vinduer (`max`), beholder alle sitt eget.
   */
  prepareSingers(ids: readonly string[], max = MAX_PLAYERS): Player[] {
    const singers = ids.flatMap((id) => this.byId(id) ?? []).slice(0, max);
    const done: RoomPlayer[] = [];
    for (const p of singers) {
      const win = max > MAX_PLAYERS ? windowOf(p.player) : this.freeWindow(windowOf(p.player), done);
      if (win.id !== p.player.avatar) {
        p.player = { ...p.player, avatar: win.id, color: win.color };
        this.welcome(p);
      }
      done.push(p);
    }
    this.locked = new Set(done.map((p) => p.player.id));
    this.changed();
    return done.map((p) => p.player);
  }

  kick(id: string): void {
    const p = this.byId(id);
    if (!p) return;
    if (p.conn !== null) this.opts.send({ type: "kick", conn: p.conn });
    this.players = this.players.filter((q) => q !== p);
    this.changed();
  }

  /** Alle er borte til de melder seg igjen (nytt rom). Nøkkelen på mobilen gjelder fortsatt. */
  disconnectAll(): void {
    for (const p of this.players) if (p.conn !== null) this.markGone(p);
    this.changed();
  }

  /** Ny kveld: glemmer dem som er gått. */
  forgetGone(): void {
    this.players = this.players.filter((p) => p.conn !== null);
    this.changed();
  }

  /** Frames fra alle spillere. `t` er vertens løpende klokke (se protokollen). */
  onFrames(cb: (frames: readonly PitchFrame[]) => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  // ---------- Lagring (omlasting av storskjermen) ----------

  save(): string {
    return JSON.stringify(this.players.map(({ player, key, petal, wish }) => ({ player, key, petal, wish })));
  }

  /** Leser plassene etter omlasting. Alle regnes som borte til mobilen melder seg med nøkkelen sin. */
  restore(json: string): void {
    const l = JSON.parse(json) as Pick<RoomPlayer, "player" | "key" | "petal" | "wish">[];
    this.players = l.map((p) => ({
      ...p,
      wish: p.wish ?? null,
      player: { ...p.player, connected: false },
      conn: null,
      goneAt: this.now(),
      screen: { screen: "lobby" },
    }));
  }

  // ---------- Hjelpere ----------

  private freeWindow(wish: GlassWindow, others: readonly RoomPlayer[]): GlassWindow {
    const taken = new Set(others.map((p) => p.player.avatar));
    if (!taken.has(wish.id)) return wish;
    return WINDOWS.find((w) => !taken.has(w.id)) ?? wish;
  }

  private markGone(p: RoomPlayer): void {
    p.conn = null;
    p.goneAt = this.now();
    p.player = { ...p.player, connected: false };
  }

  private byConn(conn: string): RoomPlayer | undefined {
    return this.players.find((p) => p.conn === conn);
  }

  private byId(id: string): RoomPlayer | undefined {
    return this.players.find((p) => p.player.id === id);
  }

  private changed(): void {
    this.opts.onChange?.();
  }
}
