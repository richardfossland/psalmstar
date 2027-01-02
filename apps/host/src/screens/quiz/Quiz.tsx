import { windowOf } from "@psalmstar/glass";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import { QUIZ_BONUS, type QuizPlayer } from "../../web/evening";
import { Intro, Menu, type Bar } from "../menu/Menu";
import { drawQuotes, QUOTES } from "../../web/quiz";

const t = uiText.quiz;

/** Startsiden: slik går det, og «Start quizen». */
export const QuizIntro = ({ bar, ready, error, onGo, onBack }: { bar: Bar; ready: boolean; error: string | null; onGo: () => void; onBack: () => void }) => (
  <Menu {...bar} title={t.tittel} lead={t.lead} error={error} onBack={onBack}>
    <Intro steps={t.steg} go={t.start} disabled={!ready} onGo={onGo} />
  </Menu>
);

/** Så lenge kan de svare. */
export const ANSWER_MS = 20_000;
/** Runden teller videre i hele kvelden, så et sent svar aldri havner på neste sitat. */
let rounds = 0;

interface Props {
  room: HostRoom;
  /** Ett sitat mellom to salmer, i stedet for fem på rad. */
  pause: boolean;
  /** Quizen kommer av seg selv mellom salmene. */
  auto: boolean;
  onAuto: (on: boolean) => void;
  onRight: (players: readonly QuizPlayer[]) => void;
  onSongs: () => void;
  onBack: () => void;
}

/** Fem sitater, eller ett i pausen mellom to salmer. Alle svarer på mobilen, og fasiten kommer når alle har svart eller tida er ute. */
export function Quiz({ room, pause, auto, onAuto, onRight, onSongs, onBack }: Props) {
  const [quotes, setQuotes] = useState(() => drawQuotes(pause ? 1 : QUOTES));
  const [i, setI] = useState(0);
  const [round, setRound] = useState(() => ++rounds);
  const [shown, setShown] = useState(false);
  const [score, setScore] = useState<ReadonlyMap<string, QuizPlayer & { right: number }>>(new Map());
  const here = room.players.value.filter((p) => p.player.connected);
  const ids = here.map((p) => p.player.id).join();
  const quote = quotes[i];
  // Sitatet og resultatet er to skjermer.
  const main = useMainFocus<HTMLDivElement>(!!quote);
  const answer = (p: (typeof here)[number]) => (p.screen.screen === "quiz" && p.screen.round === round ? p.screen.chosen : null);
  const answered = here.filter((p) => answer(p) !== null);
  const right = quote ? here.filter((p) => answer(p) === quote.bible) : [];

  // Spørsmålet ut til alle, også dem som kommer til underveis.
  useEffect(() => {
    if (!quote || shown) return;
    for (const p of room.roster.players)
      if (p.player.connected && !(p.screen.screen === "quiz" && p.screen.round === round))
        room.roster.setScreen(p.player.id, { screen: "quiz", round, chosen: null, bible: null });
  }, [ids, round, shown]);
  useEffect(() => () => room.roster.allToLobby(), []);

  /** Runden fasiten er vist for. Tida, det siste svaret og et trykk kan komme før skjermen er tegnet på nytt. */
  const revealed = useRef(0);
  const reveal = () => {
    if (shown || !quote || revealed.current === round) return;
    revealed.current = round;
    setShown(true);
    for (const p of room.roster.players)
      if (p.screen.screen === "quiz" && p.screen.round === round) room.roster.setScreen(p.player.id, { ...p.screen, bible: quote.bible });
    const winners = right.map((p) => p.player);
    onRight(winners);
    setScore((was) => {
      const now = new Map(was);
      for (const { id, name, avatar, color } of winners) now.set(id, { id, name, avatar, color, right: (was.get(id)?.right ?? 0) + 1 });
      return now;
    });
  };
  const latest = useRef(reveal);
  latest.current = reveal;
  useEffect(() => {
    if (shown || !quote) return;
    const id = setTimeout(() => latest.current(), ANSWER_MS);
    return () => clearTimeout(id);
  }, [round, shown]);
  const all = here.length > 0 && answered.length === here.length;
  useEffect(() => {
    if (all && !shown) latest.current();
  }, [all]);

  const next = () => {
    if (pause) return onSongs();
    setShown(false);
    setI(i + 1);
    if (i + 1 < quotes.length) setRound(++rounds);
    else room.roster.allToLobby();
  };
  const more = () => {
    setQuotes(drawQuotes());
    setScore(new Map());
    setShown(false);
    setI(0);
    setRound(++rounds);
  };

  return (
    <div class="screen">
      <div ref={main} tabIndex={-1} class="stage quiz">
        <header>
          <h1>{t.tittel}</h1>
          {quote && !pause && <p>{t.runde.replace("{n}", String(i + 1)).replace("{av}", String(quotes.length))}</p>}
          <button class="auto" role="switch" aria-checked={auto} onClick={() => onAuto(!auto)}>
            <span>{t.auto}</span>
            <i aria-hidden="true" />
          </button>
          <button class="link" onClick={pause ? onSongs : onBack}>
            {pause ? t.hoppOver : uiText.meny.tilbake}
          </button>
        </header>
        {quote ? (
          <>
            <main key={round} class={shown ? (quote.bible ? "quote is-bible" : "quote is-magnet") : "quote"}>
              <blockquote class={quote.text.length > 55 ? "long" : ""}>«{quote.text}»</blockquote>
              {shown ? (
                <div class="truth" role="status">
                  <strong>{quote.bible ? t.bibel : t.magnet}!</strong>
                  <span>{quote.source}</span>
                </div>
              ) : (
                <div class="time" aria-hidden="true">
                  <i style={{ animationDuration: `${ANSWER_MS}ms` }} />
                </div>
              )}
            </main>
            <footer>
              {shown ? (
                <div class="right">
                  <h2>{right.length ? t.riktige.replace("{n}", String(QUIZ_BONUS)) : t.ingen}</h2>
                  <Names players={right.map((p) => p.player)} />
                </div>
              ) : (
                <div class="right">
                  <h2>{t.svar}</h2>
                  <p role="status">{t.harSvart.replace("{n}", String(answered.length)).replace("{av}", String(here.length))}</p>
                </div>
              )}
              <button class={shown ? "primary" : "secondary"} onClick={shown ? next : reveal}>
                {!shown ? t.visFasit : pause ? uiText.turnering.velgSalme : i + 1 < quotes.length ? t.neste : t.resultat}
              </button>
            </footer>
          </>
        ) : (
          <Score score={[...score.values()]} onMore={more} onSongs={onSongs} />
        )}
      </div>
    </div>
  );
}

function Names({ players }: { players: readonly QuizPlayer[] }) {
  return (
    <ul class={players.length > 10 ? "crowd" : ""}>
      {players.map((p) => (
        <li key={p.id} style={{ color: windowOf(p).text }}>
          <Icon w={windowOf(p)} />
          <span>{p.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Score({ score, onMore, onSongs }: { score: (QuizPlayer & { right: number })[]; onMore: () => void; onSongs: () => void }) {
  const levels = [...new Set(score.map((s) => s.right))].sort((a, b) => b - a).slice(0, 3);
  return (
    <>
      <main class="quiz-score">
        <h2>{levels.length ? t.ferdig : t.alleNull}</h2>
        {levels.length > 0 && <p>{t.ferdigTekst.replace("{av}", String(QUOTES)).replace("{n}", String(QUIZ_BONUS))}</p>}
        <ol>
          {levels.map((n) => (
            <li key={n}>
              <b>{n}</b>
              <Names players={score.filter((s) => s.right === n)} />
            </li>
          ))}
        </ol>
      </main>
      <footer>
        <div class="right" />
        <button class="secondary" onClick={onMore}>
          {t.fem}
        </button>
        <button class="primary" onClick={onSongs}>
          {uiText.turnering.velgSalme}
        </button>
      </footer>
    </>
  );
}
