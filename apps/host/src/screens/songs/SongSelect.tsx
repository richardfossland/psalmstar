import { windowOf } from "@psalmstar/glass";
import type { Difficulty, Player } from "@psalmstar/protocol";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, Lancet } from "../../ui";
import { uiText } from "../../uiText";
import { drawSong, findSongs, GROUPS, songWindow, type GroupId } from "../../web/groups";
import { songMinutes } from "../../web/preview";
import { webSongs } from "../../web/songs";
import { MAX_PLAYERS } from "../start/setup";
import { drawSingers, pickSingers } from "./singers";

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
  /** Sangene som er sunget siden siden ble åpnet. */
  sung: ReadonlySet<string>;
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
  onBack: () => void;
  onStart: (singers: string[]) => void;
  busy: boolean;
  error: string | null;
}

/** Alle sangene i en liste til venstre, og den valgte med sangere og nivå til høyre. */
export function SongSelect(p: Props) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState(false);
  const players = p.room.players.value.filter((q) => q.player.connected).map((q) => q.player);
  const here = players.map((q) => q.id);
  const singers = pickSingers(here, p.chosen, p.turns);
  const songs = findSongs(webSongs(), p.group, query);
  const song = webSongs().find((s) => s.summary.id === p.songId);

  // Den valgte sangen skal være synlig, også når den er trukket.
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    list.current?.querySelector(".song.on")?.scrollIntoView({ block: "nearest" });
  }, [p.songId, p.group]);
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
    const id = drawSong(songs, p.sung, p.songId);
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
          {GROUPS.map((g) => {
            const on = !query.trim() && g === p.group;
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
                    {p.sung.has(id) && (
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
        {people ? (
          <People players={players} singers={singers} onChosen={p.onChosen} onDone={() => setPeople(false)} />
        ) : (
          <section class="chosen" aria-label={t.valgt}>
            {song && (
              <div class="title">
                <Lancet w={songWindow(song)} level={1} size={[100, 176]} />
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
            <button class="secondary" disabled={p.busy} onClick={p.onPreview}>
              {p.previewing ? t.stopp : t.utdrag}
            </button>
            <div class="heading">
              <h3>{t.hvemSynger}</h3>
              {players.length > 1 && (
                <button class="link" onClick={() => setPeople(true)}>
                  {t.bytt}
                </button>
              )}
            </div>
            {players.length === 0 ? (
              <p class="dim">{t.ingen}</p>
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
            <button class="primary" disabled={p.busy || singers.length === 0} onClick={() => p.onStart(singers)}>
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
  onChosen,
  onDone,
}: {
  players: readonly Player[];
  singers: readonly string[];
  onChosen: (ids: string[]) => void;
  onDone: () => void;
}) {
  const toggle = (id: string) => onChosen(singers.includes(id) ? singers.filter((x) => x !== id) : [...singers, id]);
  const crowded = players.length > MAX_PLAYERS;
  return (
    <section class="chosen" aria-label={t.hvemSynger}>
      <h2>{t.hvemSynger}</h2>
      {crowded && <p class="dim">{t.hoyst.replace("{n}", String(MAX_PLAYERS))}</p>}
      <div class="people" role="group" aria-label={t.hvemSynger}>
        {players.map((q) => {
          const on = singers.includes(q.id);
          return (
            <button key={q.id} class={on ? "chip on" : "chip"} aria-pressed={on} disabled={!on && singers.length >= MAX_PLAYERS} onClick={() => toggle(q.id)}>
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
