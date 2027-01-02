// Resultatet etter en salme: vinduene til sangerne, eller det felles vinduet, og kvelden så langt.
import { WINDOWS, windowOf } from "@psalmstar/glass";
import type { Player, PlayerResult, SongView } from "@psalmstar/protocol";
import type { PlayerState } from "../../game/state";
import { CountUp, Icon, Lancet, spaced, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import type { Evening } from "../../web/evening";
import { EveningCard } from "../finale/Finale";
import type { MatchHud } from "./Hud";
import { Rose } from "./Rose";

/** Så mange av dem som står for tur, får plass på bunnlinja. */
const NEXT_SHOWN = 4;

/** Full pott. Da er vinduet helt tent. */
export const MAX_SCORE = 10_000;

/** Så mange av de beste vises under lagene i party. */
const BEST_SHOWN = 6;

/** De to lagene i party, vinneren størst. */
function Sides({ sides }: { sides: readonly { score: number }[] }) {
  const ranked = sides.map((s, i) => ({ ...s, w: WINDOWS[i]!, name: uiText.lag[i]! })).sort((a, b) => b.score - a.score);
  const tie = ranked[0]!.score === ranked.at(-1)!.score;
  return (
    <div class={tie ? "podium tie" : "podium"}>
      {ranked.map((s, i) => (
        <section key={s.w.id} class={i === 0 && !tie ? "result big" : "result"}>
          <Lancet w={s.w} level={s.score / MAX_SCORE} size={[168, 300]} />
          <div>
            <h2 class="long" style={{ color: s.w.text }}>{s.name}</h2>
            <div class="points"><CountUp to={s.score} /></div>
          </div>
        </section>
      ))}
    </div>
  );
}

export function Results({
  results,
  players,
  shared,
  together,
  sides,
  vote,
  team,
  match,
  evening,
  before,
  onFinale,
  onQuiz,
  onNewSong,
  onAgain,
  busy,
  quizNext,
  next,
}: {
  results: PlayerResult[];
  players: PlayerState[];
  /** Sangen, når alle fylte samme vindu. */
  shared: SongView | null;
  together: number | null;
  /** Lagene i party. */
  sides?: readonly { ids: readonly string[]; score: number }[];
  vote?: string;
  team?: string;
  match?: MatchHud;
  evening?: Evening;
  before?: Evening;
  onFinale?: () => void;
  onQuiz?: () => void;
  onNewSong?: () => void;
  onAgain?: () => void;
  /** «Syng igjen» laster. */
  busy?: boolean;
  /** «Videre» går til et quizspørsmål først. */
  quizNext?: boolean;
  next: readonly Player[];
}) {
  const sorted = [...results].sort((a, b) => b.score - a.score);
  // Deler flere førsteplassen, står alle like store.
  const tie = sorted.length > 1 && sorted[0]!.score === sorted[1]!.score;
  const main = useMainFocus();
  return (
    <main ref={main} tabIndex={-1} class="results">
      <div class="outcome">
      {sides?.length ? (
        <Sides sides={sides} />
      ) : shared ? (
        <div class="shared">
          <Rose song={shared} track={players[0]?.trackIndex ?? 0} />
          <div>
            <div class="name">{uiText.rosevindu.sammen}</div>
            <h2 class="lit-count" />
            <div class="points"><CountUp to={together ?? 0} /></div>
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
                <div class="points"><CountUp to={r.score} /></div>
              </div>
            </section>
          );
        })}
      </div>
      )}
      {!shared && (!!sides?.length || sorted.length > 4) && (
        <ol class="rest" start={sides?.length ? 1 : 5}>
          {(sides?.length ? sorted.slice(0, BEST_SHOWN) : sorted.slice(4)).map((r) => {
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
      {vote && (
        <p class="team-points vote" role="status">
          {vote}
        </p>
      )}
      {team && together !== null && (
        <p class="team-points">
          {team} <b>{spaced(together)}</b>
        </p>
      )}
      {match?.outcome && (
        <p class="team-points" role="status">
          <b>{match.outcome}</b>
        </p>
      )}
      </div>
      {evening && <EveningCard evening={evening} before={before} onFinale={onFinale} />}
      <footer>
        <div class="next">
          {next.length > 0 && (
            <>
              <h2>{uiText.resultatknapper.nesteTur}</h2>
              <ul>
                {next.slice(0, NEXT_SHOWN).map((p) => (
                  <li key={p.id} style={{ color: windowOf(p).text }}>
                    <Icon w={windowOf(p)} />
                    <span>{p.name}</span>
                  </li>
                ))}
                {next.length > NEXT_SHOWN && <li>+{next.length - NEXT_SHOWN}</li>}
              </ul>
            </>
          )}
        </div>
        {onQuiz && (
          <button class="secondary" onClick={onQuiz}>
            {uiText.meny.leker.quiz.navn}
          </button>
        )}
        {onAgain && (
          <button class="secondary" disabled={busy} onClick={onAgain}>
            {busy ? uiText.sangvalg.starter : uiText.resultatknapper.igjen}
          </button>
        )}
        {onNewSong && (
          <button class="primary" onClick={onNewSong}>
            {match ? uiText.turnering.tilTurnering : quizNext ? uiText.resultatknapper.quizForst : uiText.resultatknapper.nySang}
          </button>
        )}
      </footer>
    </main>
  );
}
