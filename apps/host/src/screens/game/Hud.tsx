// HTML-laget over notebanene: topplinje, kirkevinduene med navn og poeng, tips i prøvelinja og resultatet.
// Vinduene fylles med poengene (10 000 = helt tent). Alt leses av GameStore; ingenting regnes ut her.
import { windowOf } from "@psalmstar/glass";
import type { Player, PlayerResult } from "@psalmstar/protocol";
import { useEffect, useRef, useState } from "preact/hooks";
import guide from "../../../../../content/guide.nb.json";
import { computeLayout, type Rect } from "../../game/layout";
import type { PlayerState } from "../../game/state";
import type { GameStore } from "../../game/store";
import { Icon, Lancet, litClip, spaced } from "../../ui";
import { uiText } from "../../uiText";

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
}

const at = (r: Rect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px` });

export function Hud({ store, practice = false, isConnected, onNewSong, onAgain, next = [] }: HudProps) {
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
      setKey(`${st.songSerial}|${st.phase}|${el.clientWidth}x${el.clientHeight}|${tip}|${st.players.map((p) => +p.player.connected).join("")}`);

      const frac = st.song ? songMs / Math.max(1, st.song.durationMs) : 0;
      el.querySelectorAll(".progress i").forEach((n, i) => n.classList.toggle("on", i < frac * PROGRESS_PANES));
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
  const L = computeLayout(el.clientWidth, el.clientHeight, st.players.length, tracks);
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
            <p>{st.song.artist}</p>
          </>
        )}
        <div class="progress" aria-hidden="true">
          {Array.from({ length: PROGRESS_PANES }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </header>
      {st.players.slice(0, L.lanes.length).map((p, i) => (
        <PlayerWindow key={`${st.songSerial}-${p.player.id}`} p={p} r={L.lanes[i]!.window} small={L.lanes.length > 2} hideScore={practice} />
      ))}
      {done && <Results results={st.results!} players={st.players} onNewSong={onNewSong} onAgain={onAgain} next={next} />}
    </div>
  );
}

function PlayerWindow({ p, r, small, hideScore }: { p: PlayerState; r: Rect; small: boolean; hideScore: boolean }) {
  const w = windowOf(p.player);
  return (
    <section class={`singer${small ? " small" : ""}${p.player.connected ? "" : " gone"}`} style={at(r)} data-player={p.player.id}>
      <div class="frame" style={{ height: `${r.h}px` }}>
        <Lancet w={w} seed={3} size={[Math.round(r.w), Math.round(r.h)]} />
      </div>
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
  onNewSong,
  onAgain,
  next,
}: {
  results: PlayerResult[];
  players: PlayerState[];
  onNewSong?: () => void;
  onAgain?: () => void;
  next: readonly Player[];
}) {
  const sorted = [...results].sort((a, b) => b.score - a.score);
  // Deler flere førsteplassen, står alle like store.
  const tie = sorted.length > 1 && sorted[0]!.score === sorted[1]!.score;
  return (
    <main class="results">
      <div class={`podium${tie ? " tie" : ""}${sorted.length > 2 ? " many" : ""}`}>
        {sorted.map((r, i) => {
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
