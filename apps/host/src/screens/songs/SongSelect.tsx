import { windowOf } from "@psalmstar/glass";
import type { Difficulty, Player } from "@psalmstar/protocol";
import { useState } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon } from "../../ui";
import { uiText } from "../../uiText";
import type { GroupId } from "../../web/groups";
import { MAX_MEDLEY, MIN_MEDLEY, shorten, surprise } from "../../web/medley";
import { songMinutes } from "../../web/preview";
import { webSongs, type WebSong } from "../../web/songs";
import { countWishes } from "../../web/wishes";
import { teamTurn, type Evening, standings } from "../../web/evening";
import { MAX_PLAYERS } from "../start/setup";
import { Length, Levels, Listen, SongBrowser, SongTitle } from "./SongBrowser";
import { drawSingers, maxSingers, minPlayers, MODES, pickSingers, type PlayMode } from "./singers";

const t = uiText.sangvalg;
interface Props {
  room: HostRoom;
  songId: string;
  onSong: (id: string) => void;
  group: GroupId;
  onGroup: (g: GroupId) => void;
  /** Lagene, og sangene som er sunget i kveld. */
  evening: Evening;
  mode: PlayMode;
  onMode: (m: PlayMode) => void;
  /** Party i to lag, eller hver for seg. */
  partyTeams: boolean;
  onPartyTeams: (on: boolean) => void;
  /** Flytter en spiller til det andre laget. */
  onMove: (id: string) => void;
  onShuffle: () => void;
  onFinale: () => void;
  /** Hvor mange sanger hver spiller har sunget. */
  turns: ReadonlyMap<string, number>;
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  /** `null` = turen går på omgang. */
  chosen: readonly string[] | null;
  onChosen: (ids: string[]) => void;
  /** Utdraget av den valgte sangen spilles. */
  previewing: boolean;
  onPreview: () => void;
  autoPreview: boolean;
  onAutoPreview: (on: boolean) => void;
  /** Svak melodistemme oppå orgelet. */
  melody: boolean;
  onMelody: (on: boolean) => void;
  onBack: () => void;
  onStart: (singers: string[]) => void;
  /** Salmen gjelder en kamp i turneringen, så det er bestemt hvem som synger. */
  match?: { label: string; ids: readonly string[] };
  short: boolean;
  onShort: (on: boolean) => void;
  /** Sangene i potpurriet, i rekkefølge. `null` når det er én vanlig salme. */
  picks: readonly string[] | null;
  onPicks: (ids: readonly string[] | null) => void;
  /** Potpurriet ferdig satt sammen, når det er nok sanger. */
  medley: WebSong | undefined;
  busy: boolean;
  error: string | null;
}

/** Alle sangene i en liste til venstre, og den valgte med sangere og nivå til høyre. */
export function SongSelect(p: Props) {
  const [panel, setPanel] = useState<"song" | "people">("song");
  const players = p.room.players.value.filter((q) => q.player.connected).map((q) => q.player);
  const here = players.map((q) => q.id);
  const { teamOf } = p.evening;
  const sung = new Set(p.evening.sung);
  const teams = p.mode === "teams";
  const most = maxSingers(p.mode, p.partyTeams);
  const team = teamTurn(p.evening, here);
  // I lagspill går turen på omgang innad i laget som skal synge.
  const singers = p.match ? here.filter((id) => p.match!.ids.includes(id)) : teams ? pickSingers(here.filter((id) => teamOf[id] === team), null, p.turns) : pickSingers(here, p.chosen, p.turns, most);
  const enough = p.match ? singers.length === 2 : here.length === 0 || (teams ? here.length : singers.length) >= minPlayers(p.mode);
  const wishes = countWishes(p.room.players.value);
  const whole = webSongs().find((s) => s.summary.id === p.songId);
  const song = whole && p.short ? shorten(whole) : whole;
  const picks = p.match ? null : p.picks;
  const tight = picks ? picks.length > 2 : !p.match;

  return (
    <div class="screen">
      <div class="stage songs-stage">
        <SongBrowser
          title={t.tittel}
          links={
            <>
          <button class="link" onClick={p.onBack}>
            {p.match ? uiText.turnering.tilTurnering : t.tilbake}
          </button>
          {!p.match && standings(p.evening).length > 0 && (
            <button class="link" onClick={p.onFinale}>
              {t.avslutt}
            </button>
          )}
          {!p.match && (
            <button class="secondary" aria-pressed={!!picks} onClick={() => p.onPicks(picks ? null : [])}>
              {picks ? uiText.potpurri.enSang : uiText.potpurri.lag}
            </button>
          )}
            </>
          }
          songId={p.songId}
          picked={picks ?? undefined}
          onDraw={picks ? (songs) => p.onPicks(surprise(songs.length < MAX_MEDLEY ? webSongs() : songs, sung)) : undefined}
          onSong={p.onSong}
          group={p.group}
          onGroup={p.onGroup}
          sung={sung}
          wishes={wishes}
          trail={({ summary: { id } }) =>
            picks?.includes(id) ? (
              <b class="wishes">{picks.indexOf(id) + 1}</b>
            ) : sung.has(id) && (
              <svg class="sung" viewBox="0 0 20 20" role="img" aria-label={t.sunget}>
                <path d="M3 10.5L8 15.5L17 5" />
              </svg>
            )
          }
        />
        {panel === "people" && teams ? (
          <Teams players={players} evening={p.evening} onMove={p.onMove} onShuffle={p.onShuffle} onDone={() => setPanel("song")} />
        ) : panel === "people" ? (
          <People players={players} singers={singers} max={most} onChosen={p.onChosen} onDone={() => setPanel("song")} />
        ) : (
          <section class={tight ? "chosen tight" : "chosen"} aria-label={t.valgt}>
            {picks ? (
              <Picks picks={picks} onPicks={p.onPicks} medley={p.medley} short={p.short} onShort={p.onShort} busy={p.busy} />
            ) : (
              <>
                {song && <SongTitle song={song} />}
                <Listen busy={p.busy} previewing={p.previewing} onPreview={p.onPreview} autoPreview={p.autoPreview} onAutoPreview={p.onAutoPreview} melody={p.melody} onMelody={p.onMelody} />
                <Length short={p.short} onShort={p.onShort} disabled={p.busy} />
              </>
            )}
            {!p.match && <Modes mode={p.mode} onMode={p.onMode} partyTeams={p.partyTeams} onPartyTeams={p.onPartyTeams} />}
            <div class="heading">
              <h3>{p.match ? p.match.label : teams && singers.length ? t.lagSynger.replace("{lag}", uiText.lag[team]) : t.hvemSynger}</h3>
              {!p.match && players.length > 1 && (
                <button class="link" onClick={() => setPanel("people")}>
                  {t.bytt}
                </button>
              )}
            </div>
            {players.length === 0 ? (
              <p class="dim">{t.ingen}</p>
            ) : !enough ? (
              <p class="dim">{p.match ? uiText.turnering.beggeMaa : uiText.spillemaate.forFaa}</p>
            ) : singers.length > MAX_PLAYERS ? (
              <p class="everyone">{t.alleSynger.replace("{n}", String(singers.length))}</p>
            ) : (
              <ul class="singing">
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
            <Levels heading={!!p.match} difficulty={p.difficulty} onDifficulty={p.onDifficulty} />
            {p.error && (
              <p class="warn" role="alert">
                {p.error}
              </p>
            )}
            <button class="primary" disabled={p.busy || singers.length === 0 || !enough || (!!picks && picks.length < MIN_MEDLEY)} onClick={() => p.onStart(singers)}>
              {p.busy ? t.starter : t.syng}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

/** Sangene i potpurriet, i den rekkefølgen de spilles. */
function Picks({ picks, onPicks, medley, short, onShort, busy }: { picks: readonly string[]; onPicks: Props["onPicks"]; medley: WebSong | undefined; short: boolean; onShort: Props["onShort"]; busy: boolean }) {
  const m = uiText.potpurri;
  const title = (id: string) => webSongs().find((s) => s.summary.id === id)?.summary.title ?? id;
  const up = (i: number) => onPicks([...picks.slice(0, i - 1), picks[i]!, picks[i - 1]!, ...picks.slice(i + 1)]);
  return (
    <>
      <div class="heading picks-title">
        <h2>{m.tittel}</h2>
        {medley && <span class="dim">{m.antall.replace("{n}", String(picks.length)).replace("{av}", String(MAX_MEDLEY))} · {t.varighet.replace("{n}", String(songMinutes(medley.txt)))}</span>}
      </div>
      {picks.length < MIN_MEDLEY && <p class="dim">{m.hjelp.replace("{min}", String(MIN_MEDLEY)).replace("{max}", String(MAX_MEDLEY))}</p>}
      <ol class="picks">
        {picks.map((id, i) => (
          <li key={id}>
            <b>{i + 1}</b>
            <span title={title(id)}>{title(id)}</span>
            <button disabled={busy || i === 0} aria-label={m.flyttOpp.replace("{sang}", () => title(id))} onClick={() => up(i)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 12L10 6L16 12" /></svg>
            </button>
            <button disabled={busy} aria-label={m.fjern.replace("{sang}", () => title(id))} onClick={() => onPicks(picks.filter((x) => x !== id))}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5L15 15M15 5L5 15" /></svg>
            </button>
          </li>
        ))}
      </ol>
      <Length short={short} onShort={onShort} disabled={busy} names={[m.lang, m.kort]} />
    </>
  );
}

/** Velg hvem som synger, eller trekk lodd når ikke alle får plass. */
function People({
  players,
  singers,
  max,
  onChosen,
  onDone,
}: {
  players: readonly Player[];
  singers: readonly string[];
  max: number;
  onChosen: (ids: string[]) => void;
  onDone: () => void;
}) {
  const toggle = (id: string) => onChosen(singers.includes(id) ? singers.filter((x) => x !== id) : [...singers, id]);
  const crowded = players.length > max;
  return (
    <section class="chosen" aria-label={t.hvemSynger}>
      <h2>{t.hvemSynger}</h2>
      {crowded ? <p class="dim">{t.hoyst.replace("{n}", String(max))}</p> : max > MAX_PLAYERS && <p class="dim">{t.hoystAlle}</p>}
      <div class="people" role="group" aria-label={t.hvemSynger}>
        {players.map((q) => {
          const on = singers.includes(q.id);
          return (
            <button key={q.id} class={on ? "chip on" : "chip"} aria-pressed={on} disabled={!on && singers.length >= max} onClick={() => toggle(q.id)}>
              <Icon w={windowOf(q)} />
              <span>{q.name}</span>
            </button>
          );
        })}
      </div>
      <div class="pair">
        {crowded && (
          <button class="secondary" onClick={() => onChosen(drawSingers(players.map((q) => q.id)))}>
            {t.trekkSangere}
          </button>
        )}
        <button class="primary" onClick={onDone}>
          {t.ferdig}
        </button>
      </div>
    </section>
  );
}

/** Spillemåtene står alltid framme. Forklaringen er i verktøytipset og på «Slik gjør dere». */
function Modes({ mode, onMode, partyTeams, onPartyTeams }: Pick<Props, "mode" | "onMode" | "partyTeams" | "onPartyTeams">) {
  const m = uiText.spillemaate;
  const chip = (id: PlayMode) => (
    <button key={id} class={id === mode ? "chip on" : "chip"} aria-pressed={id === mode} title={m[id].tekst} onClick={() => onMode(id)}>
      {m[id].navn}
    </button>
  );
  return (
    <div class="modes" role="group" aria-label={m.tittel}>
      {MODES.filter((id) => id !== "party").map(chip)}
      <div class="party">
        {chip("party")}
        {mode === "party" && (
          <div role="group" aria-label={m.party.hvem}>
            {[true, false].map((on) => (
              <button key={String(on)} class={on === partyTeams ? "chip on" : "chip"} aria-pressed={on === partyTeams} onClick={() => onPartyTeams(on)}>
                {on ? m.party.lag : m.party.alene}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Lagene side om side. Trykk på et navn for å flytte det over. */
function Teams({
  players,
  evening,
  onMove,
  onShuffle,
  onDone,
}: {
  players: readonly Player[];
  evening: Evening;
  onMove: (id: string) => void;
  onShuffle: () => void;
  onDone: () => void;
}) {
  return (
    <section class="chosen" aria-label={uiText.spillemaate.teams.navn}>
      <h2>{uiText.spillemaate.teams.navn}</h2>
      <p class="dim">{t.flytt}</p>
      <div class="teams">
        {([0, 1] as const).map((id) => (
          <div key={id} role="group" aria-label={uiText.lag[id]}>
            <h3>{uiText.lag[id]}</h3>
            {players
              .filter((q) => evening.teamOf[q.id] === id)
              .map((q) => (
                <button key={q.id} class="chip" onClick={() => onMove(q.id)}>
                  <Icon w={windowOf(q)} />
                  <span>{q.name}</span>
                </button>
              ))}
          </div>
        ))}
      </div>
      <div class="pair">
        <button class="secondary" onClick={onShuffle}>
          {t.trekkLag}
        </button>
        <button class="primary" onClick={onDone}>
          {t.ferdig}
        </button>
      </div>
    </section>
  );
}
