import { windowOf } from "@psalmstar/glass";
import type { Difficulty, Player } from "@psalmstar/protocol";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, Lancet } from "../../ui";
import { uiText } from "../../uiText";
import { drawSong, findSongs, GROUPS, songWindow, type GroupId } from "../../web/groups";
import { songMinutes } from "../../web/preview";
import { webSongs } from "../../web/songs";
import { countWishes, wishedSongs } from "../../web/wishes";
import { teamTurn, type Evening } from "../../web/evening";
import { MAX_PLAYERS } from "../start/setup";
import { drawSingers, maxSingers, minPlayers, MODES, pickSingers, type PlayMode } from "./singers";

const t = uiText.sangvalg;
const LEVELS: [Difficulty, string][] = [
  ["easy", uiText.start.lett],
  ["medium", uiText.start.middels],
  ["hard", uiText.start.vanskelig],
];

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
  /** Svak melodistemme oppå orgelet. */
  melody: boolean;
  onMelody: (on: boolean) => void;
  onBack: () => void;
  onStart: (singers: string[]) => void;
  busy: boolean;
  error: string | null;
}

/** Alle sangene i en liste til venstre, og den valgte med sangere og nivå til høyre. */
export function SongSelect(p: Props) {
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<"song" | "people" | "mode">("song");
  const players = p.room.players.value.filter((q) => q.player.connected).map((q) => q.player);
  const here = players.map((q) => q.id);
  const { teamOf } = p.evening;
  const sung = new Set(p.evening.sung);
  const teams = p.mode === "teams";
  const team = teamTurn(p.evening, here);
  // I lagspill går turen på omgang innad i laget som skal synge.
  const singers = teams ? pickSingers(here.filter((id) => teamOf[id] === team), null, p.turns) : pickSingers(here, p.chosen, p.turns, maxSingers(p.mode));
  const enough = here.length === 0 || (teams ? here.length : singers.length) >= minPlayers(p.mode);
  const wishes = countWishes(p.room.players.value);
  // Når det siste ønsket er sunget, er gruppa borte.
  const group: GroupId = p.group === "onsker" && wishes.size === 0 ? "kjent" : p.group;
  const songs = group === "onsker" && !query.trim() ? wishedSongs(webSongs(), wishes) : findSongs(webSongs(), group, query);
  const song = webSongs().find((s) => s.summary.id === p.songId);

  // Den valgte sangen skal være synlig, også når den er trukket.
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    list.current?.querySelector(".song.on")?.scrollIntoView({ block: "nearest" });
  }, [p.songId, group]);
  // Hent lyden mens de velger, så sangen starter med en gang også på tregt nett.
  useEffect(() => {
    const url = webSongs().find((s) => s.summary.id === p.songId)?.audioUrl;
    if (!url) return;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((r) => r.arrayBuffer())
      .catch(() => {}); // runden henter selv, og sier fra om det ikke går
    return () => stop.abort();
  }, [p.songId]);

  const draw = () => {
    const id = drawSong(songs, sung, p.songId);
    if (id) p.onSong(id);
  };
  return (
    <div class="screen">
      <div class="stage songs-stage">
        <header>
          <h1>{t.tittel}</h1>
          <button class="link" onClick={p.onBack}>
            {t.tilbake}
          </button>
          {p.evening.singers.length > 0 && (
            <button class="link" onClick={p.onFinale}>
              {t.avslutt}
            </button>
          )}
          <button class="secondary" disabled={songs.length === 0} onClick={draw}>
            {t.trekkSang}
          </button>
          <div class="search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="M15.5 15.5L21 21" />
            </svg>
            <input
              type="search"
              value={query}
              placeholder={t.sok}
              aria-label={t.sokHjelp}
              autocomplete="off"
              spellcheck={false}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && songs[0]) p.onSong(songs[0].summary.id);
              }}
            />
          </div>
        </header>
        <div class="groups" role="group" aria-label={t.grupper}>
          {[...(wishes.size ? (["onsker"] as const) : []), ...GROUPS].map((g) => {
            const on = !query.trim() && g === group;
            return (
              <button
                key={g}
                class={on ? "chip on" : "chip"}
                aria-pressed={on}
                onClick={() => {
                  setQuery("");
                  p.onGroup(g);
                  list.current?.scrollTo(0, 0);
                }}
              >
                {t.gruppe[g]}
                {g === "onsker" && ` (${wishes.size})`}
              </button>
            );
          })}
        </div>
        <main ref={list}>
          {songs.length === 0 && (
            <p class="no-hits" role="status">
              {t.ingenTreff.replace("{sok}", () => query.trim())}
              <br />
              <span class="dim">{t.ingenTreffHjelp}</span>
            </p>
          )}
          <ul class="song-list">
            {songs.map((s) => {
              const { id, title } = s.summary;
              return (
                <li key={id}>
                  <button class={id === p.songId ? "song on" : "song"} aria-pressed={id === p.songId} title={title} onClick={() => p.onSong(id)}>
                    <Icon w={songWindow(s)} />
                    <span>{title}</span>
                    {wishes.has(id) && (
                      <b class="wishes" role="img" aria-label={t.onsketAv.replace("{n}", String(wishes.get(id)))}>
                        ♥ {wishes.get(id)}
                      </b>
                    )}
                    {sung.has(id) && (
                      <svg class="sung" viewBox="0 0 20 20" role="img" aria-label={t.sunget}>
                        <path d="M3 10.5L8 15.5L17 5" />
                      </svg>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </main>
        {panel === "mode" ? (
          <Modes mode={p.mode} onMode={p.onMode} onDone={() => setPanel("song")} />
        ) : panel === "people" && teams ? (
          <Teams players={players} evening={p.evening} onMove={p.onMove} onShuffle={p.onShuffle} onDone={() => setPanel("song")} />
        ) : panel === "people" ? (
          <People players={players} singers={singers} max={maxSingers(p.mode)} onChosen={p.onChosen} onDone={() => setPanel("song")} />
        ) : (
          <section class="chosen" aria-label={t.valgt}>
            {song && (
              <div class="title">
                <Lancet w={songWindow(song)} level={1} size={[76, 134]} />
                <div>
                  <h2>{song.summary.title}</h2>
                  <p>
                    {song.summary.artist}
                    <br />
                    {t.varighet.replace("{n}", String(songMinutes(song.txt)))}
                    {song.summary.parts.length > 1 && ` · ${t.duett}`}
                  </p>
                </div>
              </div>
            )}
            <div class="listen">
              <button class="secondary" disabled={p.busy} onClick={p.onPreview}>
                {p.previewing ? t.stopp : t.utdrag}
              </button>
              <button class={p.melody ? "chip on" : "chip"} aria-pressed={p.melody} title={t.melodiHjelp} disabled={p.busy} onClick={() => p.onMelody(!p.melody)}>
                {t.melodi}
              </button>
            </div>
            <button class="mode-row" onClick={() => setPanel("mode")}>
              <span>{uiText.spillemaate.tittel}</span>
              <b>{uiText.spillemaate[p.mode].navn}</b>
            </button>
            <div class="heading">
              <h3>{teams && singers.length ? t.lagSynger.replace("{lag}", uiText.lag[team]) : t.hvemSynger}</h3>
              {players.length > 1 && (
                <button class="link" onClick={() => setPanel("people")}>
                  {t.bytt}
                </button>
              )}
            </div>
            {players.length === 0 ? (
              <p class="dim">{t.ingen}</p>
            ) : !enough ? (
              <p class="dim">{uiText.spillemaate.forFaa}</p>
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
            <div class="heading">
              <h3>{t.nivaa}</h3>
            </div>
            <div class="levels" role="group" aria-label={uiText.start.vanskelighet}>
              {LEVELS.map(([d, name]) => (
                <button key={d} class={d === p.difficulty ? "chip on" : "chip"} aria-pressed={d === p.difficulty} onClick={() => p.onDifficulty(d)}>
                  {name}
                </button>
              ))}
            </div>
            {p.error && (
              <p class="warn" role="alert">
                {p.error}
              </p>
            )}
            <button class="primary" disabled={p.busy || singers.length === 0 || !enough} onClick={() => p.onStart(singers)}>
              {p.busy ? t.starter : t.syng}
            </button>
          </section>
        )}
      </div>
    </div>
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

function Modes({ mode, onMode, onDone }: { mode: PlayMode; onMode: (m: PlayMode) => void; onDone: () => void }) {
  const m = uiText.spillemaate;
  return (
    <section class="chosen" aria-label={m.tittel}>
      <h2>{m.tittel}</h2>
      <div class="modes" role="group" aria-label={m.tittel}>
        {MODES.map((id) => (
          <button key={id} class={id === mode ? "mode on" : "mode"} aria-pressed={id === mode} onClick={() => onMode(id)}>
            <b>{m[id].navn}</b>
            <span>{m[id].tekst}</span>
          </button>
        ))}
      </div>
      <button class="primary" onClick={onDone}>
        {m.ferdig}
      </button>
    </section>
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
