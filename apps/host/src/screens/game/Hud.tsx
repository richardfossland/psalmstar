// HTML-laget over notebanene: topplinje, kirkevinduene med navn og poeng, tips i prøvelinja og resultatet.
// Vinduene fylles med poengene (10 000 = helt tent). Alt leses av GameStore; ingenting regnes ut her.
import { togetherSvg, windowOf } from "@psalmstar/glass";
import type { Player, PlayerResult, SongView } from "@psalmstar/protocol";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import guide from "../../../../../content/guide.nb.json";
import { computeLayout, type Rect } from "../../game/layout";
import { legIndexAt, lightsPane, paneLines, type PlayerState } from "../../game/state";
import type { GameStore } from "../../game/store";
import { Icon, Lancet, litClip, spaced, Svg } from "../../ui";
import { uiText } from "../../uiText";
import type { Evening } from "../../web/evening";
import { EveningCard } from "../finale/Finale";

const MAX_SCORE = 10_000;
const PROGRESS_PANES = 16;

export interface HudProps {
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
  /** Laget som synger. */
  team?: string;
  onFinale?: () => void;
}

const at = (r: Rect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px` });

export function Hud({ store, practice = false, isConnected, onNewSong, onAgain, next = [], evening, team, onFinale }: HudProps) {
  const root = useRef<HTMLDivElement>(null);
  // Det som gjør at laget må bygges på nytt. Resten (poeng, lys, framdrift) skrives rett i DOM hver frame.
  const [key, setKey] = useState("");
  const shown = useRef(new Map<string, number>());

  useEffect(() => {
    let id = 0;
    let last = performance.now();
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const dt = now - last;
      last = now;
      const st = store.state;
      const el = root.current;
      if (!el) return;
      const songMs = store.now(now);
      if (isConnected) for (const p of st.players) store.setConnected(p.player.id, isConnected(p.player.id));
      const tip = practice ? tipAt(songMs) : 0;
      const leg = legIndexAt(st.legs, songMs);
      setKey(`${leg}|${st.songSerial}|${st.phase}|${el.clientWidth}x${el.clientHeight}|${tip}|${st.players.map((p) => +p.player.connected).join("")}`);

      const frac = st.song ? songMs / Math.max(1, st.song.durationMs) : 0;
      el.querySelectorAll(".progress i").forEach((n, i) => n.classList.toggle("on", i < frac * PROGRESS_PANES));
      if (st.mode === "singAlong" && st.song) updatePanes(el, st.song, st.players[0]);
      if (st.legs.length) {
        // Den som står på skjermen før sangen er i gang, får også nedtelling.
        const [now0, next0] = [st.legs[leg]!, st.legs[leg + 1]];
        setText(el.querySelector(".current .count"), countdown(now0.noticeMs, now0.startMs, songMs));
        setText(el.querySelector(".upcoming .count"), next0 ? countdown(next0.noticeMs, next0.startMs, songMs) : "");
      }
      for (const p of st.players) {
        const box = el.querySelector<HTMLElement>(`[data-player="${CSS.escape(p.player.id)}"]`);
        if (!box) continue;
        const prev = shown.current.get(p.player.id) ?? 0;
        const next = Math.abs(p.score - prev) < 1 ? p.score : prev + (p.score - prev) * Math.min(1, dt / 120);
        shown.current.set(p.player.id, next);
        box.querySelector<HTMLElement>(".lit")!.style.clipPath = litClip(next / MAX_SCORE);
        setText(box.querySelector(".score"), spaced(next));
        setText(box.querySelector(".combo"), p.combo >= 2 ? uiText.kombo(p.combo) : "");
      }
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [store, practice, isConnected]);

  const st = store.state;
  const el = root.current;
  if (!key || !el || !st.song || st.phase === "idle") return <div ref={root} class="hud" />;

  const tracks = new Set(st.players.map((p) => p.trackIndex)).size;
  const L = computeLayout(el.clientWidth, el.clientHeight, st.players.length, tracks, st.mode);
  const leg = st.legs.length ? legIndexAt(st.legs, store.now(performance.now())) : -1;
  const singerOf = (i: number) => st.players.find((p) => p.player.id === st.legs[i]?.playerId);
  const [current, upcoming] = [singerOf(leg), singerOf(leg + 1)];
  const done = st.phase === "finished" && st.results && !practice;
  return (
    <div ref={root} class={done ? "hud done" : "hud"}>
      <header style={{ ...at(L.header), height: `${L.header.h}px` }}>
        {practice ? (
          <h1 class="tip" aria-live="polite">
            {guide.prove.tips[tipAt(st.songMs)]!.tekst}
          </h1>
        ) : (
          <>
            <h1>{st.song.title}</h1>
            <p>{team && !done ? uiText.sangvalg.lagSynger.replace("{lag}", team) : st.song.artist}</p>
          </>
        )}
        <div class="progress" aria-hidden="true">
          {Array.from({ length: PROGRESS_PANES }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </header>
      {st.mode === "singAlong" ? (
        <Together song={st.song} players={st.players} r={L.lanes[0]!.window} />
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
      {done && (
        <Results
          results={st.results!}
          players={st.players}
          shared={st.mode === "singAlong" ? st.song : null}
          together={st.together}
          team={team}
          evening={evening}
          onFinale={onFinale}
          onNewSong={onNewSong}
          onAgain={onAgain}
          next={next}
        />
      )}
    </div>
  );
}

const countdown = (noticeMs: number, startMs: number, now: number): string =>
  now >= Math.max(noticeMs, startMs - 3000) && now < startMs ? String(Math.ceil((startMs - now) / 1000)) : "";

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

/** Rosevinduet alle fyller sammen, med én rute per linje. */
function Rose({ song, track }: { song: SongView; track: number }) {
  return <Svg class="shared-rose" html={useMemo(() => togetherSvg(500, paneLines(song.tracks[track] ?? []).length), [song, track])} />;
}

function Together({ song, players, r }: { song: SongView; players: readonly PlayerState[]; r: Rect }) {
  return (
    <section class="singer together" style={at(r)}>
      <div style={{ height: `${r.w}px` }}>
        <Rose song={song} track={players[0]?.trackIndex ?? 0} />
      </div>
      <div class="lit-count" aria-live="off" />
      <ul class="crew">
        {players.map((p) => (
          <li key={p.player.id} class={p.player.connected ? "" : "gone"} style={{ color: windowOf(p.player).text }}>
            {p.player.name}
          </li>
        ))}
      </ul>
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

function Results({
  results,
  players,
  shared,
  together,
  team,
  evening,
  onFinale,
  onNewSong,
  onAgain,
  next,
}: {
  results: PlayerResult[];
  players: PlayerState[];
  /** Sangen, når alle fylte samme vindu. */
  shared: SongView | null;
  together: number | null;
  team?: string;
  evening?: Evening;
  onFinale?: () => void;
  onNewSong?: () => void;
  onAgain?: () => void;
  next: readonly Player[];
}) {
  const sorted = [...results].sort((a, b) => b.score - a.score);
  // Deler flere førsteplassen, står alle like store.
  const tie = sorted.length > 1 && sorted[0]!.score === sorted[1]!.score;
  return (
    <main class="results">
      <div class="outcome">
      {shared ? (
        <div class="shared">
          <Rose song={shared} track={players[0]?.trackIndex ?? 0} />
          <div>
            <div class="name">{uiText.rosevindu.sammen}</div>
            <h2 class="lit-count" />
            <div class="points">{spaced(together ?? 0)}</div>
          </div>
        </div>
      ) : (
      <div class={`podium${tie ? " tie" : ""}${sorted.length > 2 ? " many" : ""}`}>
        {sorted.slice(0, 4).map((r, i) => {
          const p = players.find((q) => q.player.id === r.playerId)?.player;
          if (!p) return null;
          const w = windowOf(p);
          const big = i === 0 && !tie;
          return (
            <section key={r.playerId} class={big ? "result big" : "result"}>
              <Lancet w={w} level={r.score / MAX_SCORE} size={[168, 300]} />
              <div>
                <div class="name" style={{ color: w.text }}>
                  {p.name}
                </div>
                <h2 class={r.title.length > 11 ? "long" : ""}>{r.title}</h2>
                <div class="points">{spaced(r.score)}</div>
              </div>
            </section>
          );
        })}
      </div>
      )}
      {!shared && sorted.length > 4 && (
        <ol class="rest" start={5}>
          {sorted.slice(4).map((r) => {
            const p = players.find((q) => q.player.id === r.playerId)?.player;
            return (
              p && (
                <li key={r.playerId} style={{ color: windowOf(p).text }}>
                  {p.name} <span>{spaced(r.score)}</span>
                </li>
              )
            );
          })}
        </ol>
      )}
      {team && together !== null && (
        <p class="team-points">
          {team} <b>{spaced(together)}</b>
        </p>
      )}
      </div>
      {evening && <EveningCard evening={evening} onFinale={onFinale} />}
      <footer>
        <div class="next">
          {next.length > 0 && (
            <>
              <h2>{uiText.resultatknapper.nesteTur}</h2>
              <ul>
                {next.map((p) => (
                  <li key={p.id} style={{ color: windowOf(p).text }}>
                    <Icon w={windowOf(p)} />
                    <span>{p.name}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {onAgain && (
          <button class="secondary" onClick={onAgain}>
            {uiText.resultatknapper.igjen}
          </button>
        )}
        {onNewSong && (
          <button class="primary" onClick={onNewSong}>
            {uiText.resultatknapper.nySang}
          </button>
        )}
      </footer>
    </main>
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
