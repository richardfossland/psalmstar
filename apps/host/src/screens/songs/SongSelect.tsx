import { windowOf } from "@psalmstar/glass";
import type { HostRoom } from "../../room/hostRoom";
import { Icon } from "../../ui";
import { uiText } from "../../uiText";
import { teamTurn, type Evening } from "../../web/evening";
import type { WebSong } from "../../web/songs";
import { countWishes } from "../../web/wishes";
import { Menu, Names } from "../menu/Menu";
import { MAX_PLAYERS } from "../start/setup";
import { singersText } from "./crowd";
import { drawSingers, minPlayers, pickSingers, tooFew, type PlayMode } from "./singers";
import { SongMenu, type SongMenuProps } from "./SongMenu";

const t = uiText.sangvalg;

interface Props extends Omit<SongMenuProps, "sung" | "onStart"> {
  room: HostRoom;
  /** Lagene, og salmene som er sunget i kveld. */
  evening: Evening;
  mode: PlayMode;
  /** Så mange kan synge den valgte salmen samtidig (se `maxSingers`). */
  most: number;
  /** Flytter en spiller til det andre laget. */
  onMove: (id: string) => void;
  onShuffle: () => void;
  /** Hvor mange salmer hver spiller har sunget. */
  turns: ReadonlyMap<string, number>;
  /** `null` = turen går på omgang. */
  chosen: readonly string[] | null;
  onChosen: (ids: string[]) => void;
  onStart: (singers: string[]) => void;
  /** Salmen gjelder en kamp i turneringen, så det er bestemt hvem som synger. */
  match?: { ids: readonly string[] };
  /** Salmene i potpurriet, i rekkefølge. */
  picks: readonly string[];
  onPicks: (ids: readonly string[]) => void;
  /** Potpurriet ferdig satt sammen, når det er nok salmer. */
  medley: WebSong | undefined;
}

/** Salmen til rommet, og hvem som synger den. */
export function SongSelect({ room, evening, mode, most, onMove, onShuffle, turns, chosen, onChosen, onStart, match, picks, onPicks, medley, ...menu }: Props) {
  // Også den som nettopp falt ut: et blunk i nettet skal ikke koste en salme.
  const players = room.players.value.filter((q) => room.roster.isHere(q)).map((q) => q.player);
  const here = players.map((q) => q.id);
  const { teamOf } = evening;
  const sung = new Set(evening.sung);
  const teams = !match && mode === "teams";
  const team = teamTurn(evening, here);
  // I lagspill går turen på omgang innad i laget som skal synge.
  const singers = match ? here.filter((id) => match.ids.includes(id)) : teams ? pickSingers(here.filter((id) => teamOf[id] === team), null, turns) : pickSingers(here, chosen, turns, most);
  const enough = match ? singers.length === 2 : (teams ? here.length : singers.length) >= minPlayers(mode) && singers.length > 0;
  const done = () => menu.onSteps(menu.steps.slice(0, -1));
  const crowded = players.length > most;

  return (
    <SongMenu
      {...menu}
      sung={sung}
      wishes={match ? undefined : countWishes(room.players.value)}
      mix={match ? undefined : { picks, onPicks, medley }}
      trail={({ summary: { id } }) =>
        sung.has(id) && (
          <svg class="sung" viewBox="0 0 20 20" role="img" aria-label={t.sunget}>
            <path d="M3 10.5L8 15.5L17 5" />
          </svg>
        )
      }
      enough={enough}
      onStart={() => onStart(singers)}
      who={
        <>
          <h2>
            {teams && singers.length ? t.lagSynger.replace("{lag}", uiText.lag[team]) : t.hvemSynger}
            {!match && players.length > 1 && (
              <button class="link" disabled={menu.busy} onClick={() => menu.onSteps([...menu.steps, { at: "people" }])}>
                {teams ? t.byttLag : t.bytt}
              </button>
            )}
          </h2>
          {players.length === 0 ? (
            <p>{t.ingen}</p>
          ) : !enough ? (
            <p>{match ? uiText.turnering.beggeMaa : uiText.spillemaate[tooFew(mode)]}</p>
          ) : singers.length > MAX_PLAYERS ? (
            <p>{singersText(singers.length, players.length)}</p>
          ) : (
            <ul>
              {players
                .filter((q) => singers.includes(q.id))
                .map((q) => (
                  <li key={q.id} style={{ color: windowOf(q).text }}>
                    <Icon w={windowOf(q)} />
                    <span>{q.name}</span>
                  </li>
                ))}
            </ul>
          )}
        </>
      }
      people={
        teams ? (
          <Menu {...menu.bar} title={uiText.spillemaate.teams.navn} lead={t.flytt} onBack={done}>
            <div class="teams">
              {([0, 1] as const).map((id) => (
                <section key={id} aria-label={uiText.lag[id]}>
                  <h2>{uiText.lag[id]}</h2>
                  <Names players={players.filter((q) => teamOf[q.id] === id)} on={[]} onToggle={onMove} />
                </section>
              ))}
            </div>
            <div class="bottom">
              <button class="secondary" onClick={onShuffle}>
                {t.trekkLag}
              </button>
              <button class="primary" onClick={done}>
                {t.ferdig}
              </button>
            </div>
          </Menu>
        ) : (
          <Menu {...menu.bar} title={t.hvemSynger} lead={crowded ? t.hoyst.replace("{n}", String(most)) : t.hoystAlle} onBack={done}>
            <Names players={players} on={singers} full={singers.length >= most} onToggle={(id, on) => onChosen(on ? [...singers, id] : singers.filter((x) => x !== id))} />
            <div class="bottom">
              {crowded && most === MAX_PLAYERS && (
                <button class="secondary" onClick={() => onChosen(drawSingers(here))}>
                  {t.trekkSangere}
                </button>
              )}
              <button class="primary" onClick={done}>
                {t.ferdig}
              </button>
            </div>
          </Menu>
        )
      }
    />
  );
}
