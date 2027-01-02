// HTML-laget over notebanene: topplinje, kirkevinduene med navn og poeng, tips i prøvelinja og resultatet.
// Vinduene fylles med poengene (10 000 = helt tent). Alt leses av GameStore; ingenting regnes ut her.
import { WINDOWS, windowOf } from "@psalmstar/glass";
import type { PartyTurn, Player, SongView } from "@psalmstar/protocol";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import party from "../../../../../content/party.nb.json";
import guide from "../../../../../content/guide.nb.json";
import { computeLayout, type Rect } from "../../game/layout";
import { remarkOn, SAY_MS, type Remark } from "../../game/commentator";
import { entries, legIndexAt, restsAt, shownTurn, lightsPane, paneLines, type PlayerState } from "../../game/state";
import type { GameStore } from "../../game/store";
import { Lancet, litClip, spaced } from "../../ui";
import { uiText } from "../../uiText";
import { challengeOf } from "../../web/party";
import { verdicts } from "../../web/dom";
import type { Evening } from "../../web/evening";
import { partAt, type MedleyPart } from "../../web/medley";
import type { SoloRun } from "../../web/solo";
import { SoloResults } from "../solo/SoloResults";
import { MAX_SCORE, Results } from "./Results";
import { Rose } from "./Rose";

const PROGRESS_PANES = 16;

/** Når én synger alene mot sin egen rekord. */
export interface SoloHud {
  /** Rekorden før denne sangen. */
  best: SoloRun | null;
  /** Hvor mange poeng du ligger foran rekorden, eller `null` før første linje er ferdig. */
  pace: { current: number | null };
  onMic: () => void;
}

/** En kamp i turneringen. */
export interface MatchHud {
  label: string;
  /** Hvem som gikk videre. Tom til kampen er ferdig. */
  outcome: string;
}

export interface HudProps {
  /** Sangene i et potpurri. */
  medley?: readonly MedleyPart[];
  match?: MatchHud;
  solo?: SoloHud;
  store: GameStore;
  /** Prøvelinja: tips i stedet for tittel, ingen poeng og ikke noe resultat. */
  practice?: boolean;
  /** Er mobilen til spilleren tilkoblet nå? */
  isConnected?: (playerId: string) => boolean;
  onNewSong?: () => void;
  onAgain?: () => void;
  /** De som står for tur, når flere er med enn det er plass til. */
  next?: readonly Player[];
  /** Kvelden så langt, ved siden av resultatet. */
  evening?: Evening;
  /** Kvelden før denne salmen, så stillingen kan flytte på seg. */
  before?: Evening;
  /** Party: avstemningen, og hvem publikum valgte. */
  vote?: string;
  /** Laget som synger. */
  team?: string;
  onFinale?: () => void;
  onQuiz?: () => void;
  busy?: boolean;
  quizNext?: boolean;
}

const at = (r: Rect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px` });

export function Hud({ medley, match, solo, store, practice = false, isConnected, onNewSong, onAgain, next = [], evening, before, vote, team, onFinale, onQuiz, busy, quizNext }: HudProps) {
  const root = useRef<HTMLDivElement>(null);
  // Det som gjør at laget må bygges på nytt. Resten (poeng, lys, framdrift) skrives rett i DOM hver frame.
  const [key, setKey] = useState("");
  const shown = useRef(new Map<string, number>());
  /** Replikken fra kommentatoren. Den låner plassen til tittelen, så den aldri dekker noter eller tekst. */
  const [says, setSays] = useState<Remark | null>(null);
  const heard = useRef(store.state.commentary);
  useEffect(() => {
    if (!says) return;
    const id = setTimeout(() => setSays(null), SAY_MS);
    return () => clearTimeout(id);
  }, [says]);

  useEffect(() => {
    let id = 0;
    let last = performance.now();
    /** Poengene teller opp, og vinduet fylles med dem. */
    const fill = (box: HTMLElement, id: string, score: number, dt: number) => {
      const prev = shown.current.get(id) ?? 0;
      const next = Math.abs(score - prev) < 1 ? score : prev + (score - prev) * Math.min(1, dt / 120);
      shown.current.set(id, next);
      const lit = box.querySelector<HTMLElement>(".frame .lit");
      if (lit) lit.style.clipPath = litClip(next / MAX_SCORE);
      setText(box.querySelector(".score"), spaced(next));
    };
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const dt = now - last;
      last = now;
      const st = store.state;
      const el = root.current;
      if (!el) return;
      const songMs = store.now(now);
      if (st.commentary !== heard.current) {
        heard.current = st.commentary;
        if (st.commentary && !practice) setSays(remarkOn(st.commentary.event, !!solo));
      }
      if (isConnected) for (const p of st.players) store.setConnected(p.player.id, isConnected(p.player.id));
      const tip = practice ? tipAt(songMs) : 0;
      const leg = legIndexAt(st.legs, songMs);
      const part = medley ? partAt(medley, songMs) : null;
      const turn = st.party && st.phase !== "finished" ? shownTurn(st.party, songMs) : undefined;
      setKey(`${turn?.startMs}${turn && songMs < turn.startMs}|${part?.index}${part?.coming}|${leg}|${st.songSerial}|${st.phase}|${el.clientWidth}x${el.clientHeight}|${tip}|${st.players.map((p) => +p.player.connected).join("")}`);

      const frac = st.song ? songMs / Math.max(1, st.song.durationMs) : 0;
      el.querySelectorAll(".progress i").forEach((n, i) => n.classList.toggle("on", i < frac * PROGRESS_PANES));
      if (st.mode === "singAlong" && st.song) updatePanes(el, st.song, st.players[0]);
      if (st.legs.length) {
        // Den som står på skjermen før sangen er i gang, får også nedtelling.
        const [now0, next0] = [st.legs[leg]!, st.legs[leg + 1]];
        setText(el.querySelector(".current .count"), countdown(now0.noticeMs, now0.startMs, songMs));
        setText(el.querySelector(".upcoming .count"), next0 ? countdown(next0.noticeMs, next0.startMs, songMs) : "");
      }
      // I stafetten teller vinduet til den som skal inn, så da trengs ikke denne.
      const relayCounts = [...el.querySelectorAll(".count")].some((n) => n.textContent);
      const soon = st.phase === "finished" || relayCounts || !st.song ? undefined : startsOf(st.song, st.players).find((ms) => ms > songMs);
      setText(el.querySelector(".enter"), soon === undefined ? "" : countdown(0, soon, songMs));
      st.party?.teams.forEach((ids, i) => {
        const box = el.querySelector<HTMLElement>(`[data-team="${i}"]`);
        if (!box) return;
        box.classList.toggle("resting", ids.every((id) => restsAt(st.party, id, songMs)));
        fill(box, `lag${i}`, st.teamScores[i] ?? 0, dt);
      });
      for (const p of st.players) {
        const box = el.querySelector<HTMLElement>(`[data-player="${CSS.escape(p.player.id)}"]`);
        if (!box) continue;
        fill(box, p.player.id, p.score, dt);
        if (st.party) box.classList.toggle("resting", restsAt(st.party, p.player.id, songMs));
        if (solo) setText(box.querySelector(".pace"), paceText(solo));
        setText(box.querySelector(".combo"), p.combo >= 2 ? uiText.kombo(p.combo) : "");
      }
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [store, practice, isConnected, solo, medley]);

  const st = store.state;
  const el = root.current;
  if (!key || !el || !st.song || st.phase === "idle") return <div ref={root} class="hud" />;

  const tracks = new Set(st.players.map((p) => p.trackIndex)).size;
  const L = computeLayout(el.clientWidth, el.clientHeight, st.party?.teams.length || st.players.length, tracks, st.mode);
  const leg = st.legs.length ? legIndexAt(st.legs, store.now(performance.now())) : -1;
  const singerOf = (i: number) => st.players.find((p) => p.player.id === st.legs[i]?.playerId);
  const [current, upcoming] = [singerOf(leg), singerOf(leg + 1)];
  const done = st.phase === "finished" && st.results && !practice;
  const turn = done ? undefined : shownTurn(st.party, store.now(performance.now()));
  // I mellomspillet må alle se hva som kommer, så da tier kommentatoren.
  const coming = !!medley && partAt(medley, store.now(performance.now())).coming;
  const [top, bottom] = [L.lanes[0]!.highway, L.lanes.at(-1)!.highway];
  const notes: Rect = { ...top, h: bottom.y + bottom.h - top.y };
  return (
    <div ref={root} class={done ? "hud done" : "hud"}>
      <header style={{ ...at(L.header), height: `${L.header.h}px` }}>
        {practice ? (
          <h1 class="tip" aria-live="polite">
            {guide.prove.tips[tipAt(st.songMs)]!.tekst}
          </h1>
        ) : turn ? (
          <Challenge key={turn.startMs} turn={turn} soon={store.now(performance.now()) < turn.startMs} />
        ) : says && !done && !coming ? (
          <p key={says.text} class={says.source ? "says verse" : "says"}>
            {says.source ? `«${says.text}»` : says.text}
            {says.source && <small>{says.source}</small>}
          </p>
        ) : done ? (
          <Panel key={st.songSerial} title={st.song.title} scores={st.results!.map((r) => r.score)} />
        ) : (
          <>
            <h1>{medley && !done ? partTitle(medley, store.now(performance.now())) : st.song.title}</h1>
            <p>{medley ? partCount(medley, store.now(performance.now())) : match ? match.label : team && !done ? uiText.sangvalg.lagSynger.replace("{lag}", team) : st.song.artist}</p>
          </>
        )}
        <div class="progress" aria-hidden="true">
          {Array.from({ length: PROGRESS_PANES }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </header>
      {st.mode === "singAlong" ? (
        <Together song={st.song} players={st.players} r={L.lanes[0]!.window} solo={solo} />
      ) : st.party?.teams.length ? (
        st.party.teams.map((ids, i) => <TeamWindow key={`${st.songSerial}-${i}`} id={i} size={ids.length} r={L.lanes[i]!.window} />)
      ) : current ? (
        <>
          <div class="current">
            <PlayerWindow key={`${st.songSerial}-${leg}`} p={current} r={L.lanes[0]!.window} small={false} hideScore={practice} count />
          </div>
          {upcoming && (
            <div class="upcoming">
              <PlayerWindow key={`${st.songSerial}-${leg + 1}`} p={upcoming} r={L.next!} small={false} hideScore count label={uiText.stafett.neste} />
            </div>
          )}
        </>
      ) : (
        st.players
          .slice(0, L.lanes.length)
          .map((p, i) => (
            <PlayerWindow key={`${st.songSerial}-${p.player.id}`} p={p} r={L.lanes[i]!.window} small={L.lanes.length > 2} hideScore={practice} />
          ))
      )}
      {!done && <div class="enter" aria-hidden="true" style={{ ...at(notes), height: `${notes.h}px` }} />}
      {done && solo && (
        <SoloResults
          song={st.song}
          player={st.players[0]!}
          score={st.results![0]!.score}
          title={st.results![0]!.title}
          best={solo.best}
          onMic={solo.onMic}
          onNewSong={onNewSong}
          onAgain={onAgain}
          busy={busy}
        />
      )}
      {done && !solo && (
        <Results
          results={st.results!}
          players={st.players}
          shared={st.mode === "singAlong" ? st.song : null}
          together={st.together}
          sides={st.party?.teams.map((ids, i) => ({ ids, score: st.teamScores[i] ?? 0 }))}
          vote={vote}
          team={team}
          match={match}
          evening={evening}
          before={before}
          onFinale={onFinale}
          onQuiz={onQuiz}
          onNewSong={onNewSong}
          onAgain={onAgain}
          busy={busy}
          quizNext={quizNext}
          next={next}
        />
      )}
    </div>
  );
}

/** Utfordringen i party. Den låner plassen til tittelen, så den aldri dekker noter eller tekst. */
function Challenge({ turn, soon }: { turn: PartyTurn; soon: boolean }) {
  const c = challengeOf(turn);
  return (
    <div class={soon ? "challenge soon" : "challenge"} role="status">
      <h1>{soon ? `${party.snart}: ${c.navn}` : c.navn}</h1>
      <p>{c.tekst}</p>
    </div>
  );
}

/** Vinduet til et helt lag i party. */
function TeamWindow({ id, size, r }: { id: number; size: number; r: Rect }) {
  const w = WINDOWS[id]!;
  return (
    <section class="singer team" style={at(r)} data-team={id}>
      <div class="frame" style={{ height: `${r.h}px` }}>
        <Lancet w={w} seed={3} size={[Math.round(r.w), Math.round(r.h)]} />
      </div>
      <div class="name" style={{ color: w.text }}>
        {uiText.lag[id]}
      </div>
      <div class="score" />
      <div class="combo">{size === 1 ? uiText.sangvalg.enSanger : uiText.sangvalg.antall.replace("{n}", String(size))}</div>
    </section>
  );
}

function partTitle(parts: readonly MedleyPart[], songMs: number): string {
  const { index, coming } = partAt(parts, songMs);
  const title = parts[index]!.title;
  return coming ? uiText.potpurri.nestemann.replace("{sang}", () => title) : title;
}
const partCount = (parts: readonly MedleyPart[], songMs: number): string =>
  uiText.potpurri.av.replace("{n}", String(partAt(parts, songMs).index + 1)).replace("{av}", String(parts.length));

const TITLE_MS = 2500;
const VERDICT_MS = 6500;

/** Etter sangen: først tittelen, så dommene fra panelet på omgang. */
function Panel({ title, scores }: { title: string; scores: readonly number[] }) {
  const said = useMemo(() => verdicts(scores), []);
  const [i, setI] = useState(-1);
  useEffect(() => {
    const id = setTimeout(() => setI((i + 1) % said.length), i < 0 ? TITLE_MS : VERDICT_MS);
    return () => clearTimeout(id);
  }, [i]);
  const v = said[i];
  return v ? (
    <p key={i} class="says judge">
      <b>{v.judge}:</b> «{v.text}»
    </p>
  ) : (
    <h1>{title}</h1>
  );
}

/** Før første linje er ferdig, står rekorden. Så står det hvor du ligger an. */
function paceText({ best, pace }: SoloHud): string {
  const t = uiText.solo;
  if (!best) return "";
  if (pace.current === null) return `${t.rekord} ${spaced(best.score)}`;
  if (pace.current === 0) return t.likt;
  return (pace.current > 0 ? t.foran : t.bak).replace("{n}", spaced(Math.abs(pace.current)));
}

const countdown = (noticeMs: number, startMs: number, now: number): string =>
  now >= Math.max(noticeMs, startMs - 3000) && now < startMs ? String(Math.ceil((startMs - now) / 1000)) : "";

const starts = new WeakMap<SongView, number[]>();
/** Inngangene i stemmene som synges, i rekkefølge. */
function startsOf(song: SongView, players: readonly PlayerState[]): number[] {
  let all = starts.get(song);
  if (!all) {
    const used = new Set(players.map((p) => p.trackIndex));
    all = song.tracks.flatMap((lines, i) => (used.has(i) ? entries(lines) : [])).sort((a, b) => a - b);
    starts.set(song, all);
  }
  return all;
}

/** Tenner rutene linjene har fortjent. Rangeringen kommer ferdig fra Rust. */
function updatePanes(el: HTMLElement, song: SongView, p: PlayerState | undefined): void {
  if (!p) return;
  const lines = paneLines(song.tracks[p.trackIndex] ?? []);
  const lit = lines.filter((line, i) => {
    const on = lightsPane(p.ratings.get(line));
    el.querySelectorAll(`[data-pane="${i}"]`).forEach((n) => n.classList.toggle("on", on));
    return on;
  }).length;
  el.querySelectorAll("[data-hub]").forEach((n) => n.classList.toggle("on", lit === lines.length));
  const text = lit === lines.length ? uiText.rosevindu.helt : uiText.rosevindu.ruter.replace("{n}", String(lit)).replace("{av}", String(lines.length));
  el.querySelectorAll(".lit-count").forEach((n) => setText(n, text));
}

function Together({ song, players, r, solo }: { song: SongView; players: readonly PlayerState[]; r: Rect; solo?: SoloHud }) {
  return (
    <section class={solo ? "singer together solo" : "singer together"} style={at(r)} data-player={solo && players[0]?.player.id}>
      <div style={{ height: `${r.w}px` }}>
        <Rose song={song} track={players[0]?.trackIndex ?? 0} />
      </div>
      <div class="lit-count" aria-live="off" />
      {solo ? (
        <>
          <div class="score" />
          <div class="pace" />
          <div class="combo" />
        </>
      ) : (
        <ul class={players.length > 14 ? "crew crowd" : "crew"}>
          {players.map((p) => (
            <li key={p.player.id} class={p.player.connected ? "" : "gone"} style={{ color: windowOf(p.player).text }}>
              {p.player.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PlayerWindow({
  p,
  r,
  small,
  hideScore,
  count = false,
  label,
}: {
  p: PlayerState;
  r: Rect;
  small: boolean;
  hideScore: boolean;
  count?: boolean;
  label?: string;
}) {
  const w = windowOf(p.player);
  return (
    <section class={`singer${small ? " small" : ""}${p.player.connected ? "" : " gone"}`} style={at(r)} data-player={p.player.id}>
      <div class="frame" style={{ height: `${r.h}px` }}>
        <Lancet w={w} seed={3} size={[Math.round(r.w), Math.round(r.h)]} />
        {count && <div class="count" />}
      </div>
      {label && <div class="label">{label}</div>}
      <div class="name" style={{ color: w.text }}>
        {p.player.name}
      </div>
      <div class="score" hidden={hideScore} />
      <div class="combo">{""}</div>
      {!p.player.connected && <div class="away">{uiText.lobby.borte}</div>}
    </section>
  );
}

function setText(n: Element | null, s: string): void {
  if (n && n.textContent !== s) n.textContent = s;
}

function tipAt(songMs: number): number {
  let i = 0;
  guide.prove.tips.forEach((t, k) => {
    if (songMs >= t.fraMs) i = k;
  });
  return i;
}
