import { windowOf } from "@psalmstar/glass";
import type { Player } from "@psalmstar/protocol";
import { useState } from "preact/hooks";
import { Icon, Lancet, spaced, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import { MAX_ENTRANTS, MIN_ENTRANTS, nextMatch, slotId, type Cup, type CupStep, type Entrant, type Match, type RoundKind, type Slot } from "../../web/cup";
import { Intro, Menu, Names, type Bar } from "../menu/Menu";
import { entrantsText } from "../songs/crowd";
import { nextSingers } from "../songs/singers";

const t = uiText.turnering;

export const roundName = (k: RoundKind | undefined): string => (k ? t.runder[k].navn : "");

interface Props {
  bar: Bar;
  cup: Cup | null;
  /** De som er her nå. */
  here: readonly Player[];
  turns: ReadonlyMap<string, number>;
  onDraw: (players: Player[]) => void;
  onStep: (s: CupStep) => void;
  /** Velg salme til neste kamp. */
  onSing: () => void;
  /** Turneringen er over eller avbrutt. */
  onEnd: () => void;
  onBack: () => void;
  error: string | null;
}

/** Turneringen: trekningen, oppsettet med neste kamp, og vinneren. Alt på én skjerm. */
export function CupScreen({ cup, bar, onEnd, onBack, ...p }: Props) {
  const [sure, setSure] = useState(false);
  if (!cup) return <Draw bar={bar} onBack={onBack} {...p} />;
  return (
    <div class="screen">
      <div class="stage songs-stage cup">
        <header>
          <h1>{t.tittel}</h1>
          <button class="link" onClick={onBack}>
            {uiText.meny.tilbake}
          </button>
          {!cup.view.champion && (
            <button
              class="link"
              onBlur={() => setSure(false)}
              onClick={() => {
                if (sure) onEnd();
                setSure(!sure);
              }}
            >
              {sure ? t.avbrytSikker : t.avbryt}
            </button>
          )}
        </header>
        <Running cup={cup} onEnd={onEnd} {...p} />
      </div>
    </div>
  );
}

type Inner = Omit<Props, "cup" | "bar" | "onEnd" | "onBack">;

/** Før trekningen: slik går det, og hvem som er med. */
function Draw({ bar, here, turns, onDraw, onBack, error }: Inner & Pick<Props, "bar" | "onBack">) {
  const [out, setOut] = useState<readonly string[]>([]);
  const [choosing, setChoosing] = useState(false);
  // Er de flere enn det er plass til, står de som har sunget minst, først for tur.
  const willing = here.filter((q) => !out.includes(q.id)).map((q) => q.id);
  const ids = nextSingers(willing, turns, MAX_ENTRANTS);
  const enough = ids.length >= MIN_ENTRANTS;
  if (choosing) {
    const done = () => setChoosing(false);
    return (
      <Menu key="hvem" {...bar} title={t.hvem} lead={t.hvemHjelp} onBack={done}>
        <Names players={here} on={ids} onToggle={(id, on) => setOut(on ? out.filter((x) => x !== id) : [...out, id])} />
        <div class="bottom">
          <button class="primary" onClick={done}>
            {uiText.sangvalg.ferdig}
          </button>
        </div>
      </Menu>
    );
  }
  return (
    <Menu key="start" {...bar} title={t.tittel} lead={t.lead} error={error} onBack={onBack}>
      <Intro steps={t.steg} go={t.trekk} disabled={!enough} onGo={() => onDraw(here.filter((q) => ids.includes(q.id)))}>
        <p role="status">
          {enough ? entrantsText(ids.length, willing.length - ids.length) : t.forFaa}
          {here.length >= MIN_ENTRANTS && (
            <button class="link" onClick={() => setChoosing(true)}>
              {t.taUt}
            </button>
          )}
        </p>
      </Intro>
    </Menu>
  );
}

function Running({ cup, here, onStep, onSing, onEnd, error }: Inner & { cup: Cup; onEnd: () => void }) {
  // Vinduet kan være byttet siden trekningen, så den som er her, vises slik han er nå.
  const who = (id: string): Entrant => here.find((q) => q.id === id) ?? cup.entrants.find((q) => q.id === id)!;
  const next = nextMatch(cup);
  const main = useMainFocus();
  const { champion, kinds, tournament } = cup.view;
  return (
    <>
      <main ref={main} tabIndex={-1} class="bracket" aria-label={t.oppsett}>
        {tournament.rounds.map((round, r) => (
          <section key={r}>
            <h2>{roundName(kinds[r])}</h2>
            <ol>
              {round.map((m) => (
                <li key={m.id.index} class={m === next?.match ? "now" : ""}>
                  <div>
                    <Side slot={m.a} score={m.scoreA} m={m} who={who} />
                    <Side slot={m.b} score={m.scoreB} m={m} who={who} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </main>
      {next ? (
        <Next m={next.match} players={next.ids.map(who)} here={here} label={roundName(kinds[next.match.id.round])} onStep={onStep} onSing={onSing} error={error} />
      ) : (
        <section class="chosen champion" aria-label={t.vinner}>
          {champion && (
            <>
              <h3>{t.vinner}</h3>
              <Lancet w={windowOf(who(champion))} level={1} size={[168, 300]} />
              <h2>{who(champion).name}</h2>
              <p>{t.vinnerTekst}</p>
            </>
          )}
          {error && (
            <p class="warn" role="alert">
              {error}
            </p>
          )}
          <button class="primary" onClick={onEnd}>
            {t.ny}
          </button>
        </section>
      )}
    </>
  );
}

function Side({ slot, score, m, who }: { slot: Slot; score: number | null; m: Match; who: (id: string) => Entrant }) {
  const id = slotId(slot);
  if (!id) return <p class="empty">{slot.type === "bye" ? t.staarOver : t.venter}</p>;
  const p = who(id);
  const won = m.resolved && m.winner === id;
  return (
    <p class={won ? "won" : m.resolved ? "lost" : ""} style={{ color: windowOf(p).text }}>
      <Icon w={windowOf(p)} />
      <span>{p.name}</span>
      {score !== null && !m.walkover && <b>{spaced(score)}</b>}
    </p>
  );
}

function Next({
  m,
  players,
  here,
  label,
  onStep,
  onSing,
  error,
}: {
  m: Match;
  players: Entrant[];
  here: readonly Player[];
  label: string;
  onStep: (s: CupStep) => void;
  onSing: () => void;
  error: string | null;
}) {
  const gone = players.filter((p) => !here.some((q) => q.id === p.id));
  const tie = m.replays > 0;
  return (
    <section class="chosen next-match" aria-label={t.neste}>
      <h3>{t.neste}</h3>
      <h2>{label}</h2>
      <div class="versus">
        {players.map((p) => (
          <div key={p.id} class={gone.includes(p) ? "gone" : ""}>
            <Lancet w={windowOf(p)} level={1} size={[168, 300]} />
            <strong style={{ color: windowOf(p).text }}>{p.name}</strong>
          </div>
        ))}
      </div>
      {gone.length > 0 ? (
        <>
          <p>{(gone.length > 1 ? t.beggeBorte : t.borte).replace("{navn}", gone[0]!.name)}</p>
          {gone.map((p) => (
            <button key={p.id} class="secondary" onClick={() => onStep({ type: "withdraw", playerId: p.id })}>
              {t.meldAv.replace("{navn}", p.name)}
            </button>
          ))}
        </>
      ) : (
        tie && (
          <>
            <p>{t.likt}</p>
            <button class="secondary" onClick={() => onStep({ type: "lot", id: m.id })}>
              {t.lodd}
            </button>
          </>
        )
      )}
      {error && (
        <p class="warn" role="alert">
          {error}
        </p>
      )}
      <button class="primary" disabled={gone.length > 0} onClick={onSing}>
        {t.velgSalme}
      </button>
    </section>
  );
}
