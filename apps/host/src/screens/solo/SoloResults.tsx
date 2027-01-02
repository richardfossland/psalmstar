// Resultatet når du sang alene: rosevinduet ditt, rekorden, og linjene du kan øve mer på.
import type { LineRating, SongView } from "@psalmstar/protocol";
import guide from "../../../../../content/guide.nb.json";
import { lightsPane, paneLines, type PlayerState } from "../../game/state";
import { CountUp, spaced, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import type { SoloRun } from "../../web/solo";
import { Rose } from "../game/Rose";

const t = uiText.solo;
const SHOWN = 3;
const ORDER: readonly (LineRating | undefined)[] = [undefined, "poor", "ok"];

function verdict(score: number, best: SoloRun | null): string {
  if (score === 0) return t.hortIkke;
  if (!best) return t.forste;
  if (score > best.score) return t.nyRekord.replace("{n}", spaced(score - best.score));
  return score === best.score ? t.likRekord : t.igjen.replace("{rekord}", spaced(best.score));
}

/** De svakeste linjene som ikke ble tent, i rekkefølgen de synges. */
export function weakLines(song: SongView, p: Pick<PlayerState, "trackIndex" | "ratings">): string[] {
  const lines = song.tracks[p.trackIndex] ?? [];
  return paneLines(lines)
    .filter((i) => !lightsPane(p.ratings.get(i)))
    .sort((a, b) => ORDER.indexOf(p.ratings.get(a)) - ORDER.indexOf(p.ratings.get(b)) || a - b)
    .slice(0, SHOWN)
    .sort((a, b) => a - b)
    .map((i) => lines[i]!.notes.map((n) => n.text).join("").replaceAll("~", "").replace(/\s+/g, " ").trim());
}

interface Props {
  song: SongView;
  player: PlayerState;
  score: number;
  title: string;
  /** Rekorden før denne sangen. */
  best: SoloRun | null;
  onMic?: () => void;
  onAgain?: () => void;
  onNewSong?: () => void;
  /** «Syng igjen» laster. */
  busy?: boolean;
}

export function SoloResults({ song, player, score, title, best, onMic, onAgain, onNewSong, busy }: Props) {
  const main = useMainFocus();
  const weak = score > 0 ? weakLines(song, player) : [];
  return (
    <main ref={main} tabIndex={-1} class="results solo-results">
      <div class="shared">
        <Rose song={song} track={player.trackIndex} />
        <div>
          {score > 0 && <h2>{title}</h2>}
          <div class="points">
            <CountUp to={score} />
          </div>
          <p class={best && score > best.score ? "verdict record" : "verdict"}>{verdict(score, best)}</p>
          <div class="lit-count" />
          {score > 0 && (
            <section>
              <h3>{weak.length ? t.ov : t.altSitter}</h3>
              <ul>
                {weak.map((x, i) => (
                  <li key={i}>«{x}»</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <footer>
        <p class="next">
          {guide.mobil.resultat.sitat} <span>{guide.mobil.resultat.sted}</span>
        </p>
        {score === 0 && onMic && (
          <button class="secondary" onClick={onMic}>
            {t.sjekk}
          </button>
        )}
        <button class="secondary" onClick={onNewSong}>
          {uiText.resultatknapper.nySang}
        </button>
        <button class="primary" disabled={busy} onClick={onAgain}>
          {busy ? uiText.sangvalg.starter : uiText.resultatknapper.igjen}
        </button>
      </footer>
    </main>
  );
}
