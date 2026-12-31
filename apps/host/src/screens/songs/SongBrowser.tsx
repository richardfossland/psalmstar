// Sanglista med grupper og søk. Brukes både når rommet synger og i solo.
import type { Difficulty } from "@psalmstar/protocol";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon, Lancet } from "../../ui";
import { uiText } from "../../uiText";
import { drawSong, findSongs, GROUPS, songWindow, type GroupId } from "../../web/groups";
import { songMinutes } from "../../web/preview";
import { webSongs, type WebSong } from "../../web/songs";
import { wishedSongs } from "../../web/wishes";

const t = uiText.sangvalg;
const LEVELS: [Difficulty, string][] = [
  ["easy", uiText.start.lett],
  ["medium", uiText.start.middels],
  ["hard", uiText.start.vanskelig],
];
const NO_WISHES: ReadonlyMap<string, number> = new Map();

interface Props {
  title: string;
  /** Lenkene i toppen. */
  links: ComponentChildren;
  songId: string;
  onSong: (id: string) => void;
  group: GroupId;
  onGroup: (g: GroupId) => void;
  /** Sangene «Trekk en salme» helst hopper over. */
  sung: ReadonlySet<string>;
  wishes?: ReadonlyMap<string, number>;
  /** Sangene som er valgt, når det kan være flere enn én. */
  picked?: readonly string[];
  /** «Overrask oss» i stedet for «Trekk en salme». Får sangene som vises i lista. */
  onDraw?: (songs: readonly WebSong[]) => void;
  /** Merket foran tittelen. Ellers brukes symbolet til årstiden. */
  mark?: (s: WebSong) => ComponentChildren;
  /** Det som står bak tittelen. */
  trail?: (s: WebSong) => ComponentChildren;
}

export function SongBrowser({ title, links, wishes = NO_WISHES, sung, mark, trail, picked, onDraw, ...p }: Props) {
  const [query, setQuery] = useState("");
  // Når det siste ønsket er sunget, er gruppa borte.
  const group: GroupId = p.group === "onsker" && wishes.size === 0 ? "kjent" : p.group;
  const songs = group === "onsker" && !query.trim() ? wishedSongs(webSongs(), wishes) : findSongs(webSongs(), group, query);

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

  const isOn = (id: string) => (picked ? picked.includes(id) : id === p.songId);
  const draw = () => {
    if (onDraw) return onDraw(songs);
    const id = drawSong(songs, sung, p.songId);
    if (id) p.onSong(id);
  };
  return (
    <>
      <header>
        <h1>{title}</h1>
        {links}
        <button class="secondary" disabled={songs.length === 0} onClick={draw}>
          {onDraw ? uiText.potpurri.overrask : t.trekkSang}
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
                  <button class={isOn(id) ? "song on" : "song"} aria-pressed={isOn(id)} title={title} onClick={() => p.onSong(id)}>
                    {mark ? mark(s) : <Icon w={songWindow(s)} />}
                    <span>{title}</span>
                    {wishes.has(id) && (
                      <b class="wishes" role="img" aria-label={t.onsketAv.replace("{n}", String(wishes.get(id)))}>
                        ♥ {wishes.get(id)}
                      </b>
                    )}
                    {trail?.(s)}
                  </button>
                </li>
              );
            })}
          </ul>
        </main>
    </>
  );
}

/** Vinduet, tittelen og opphavet til den valgte sangen. */
export function SongTitle({ song, level = 1 }: { song: WebSong; level?: number }) {
  return (
    <div class="title">
      <Lancet w={songWindow(song)} level={level} size={[76, 134]} />
      <div>
        <h2>{song.summary.title}</h2>
        <p>
          {song.summary.artist}
          {" · "}
          {t.varighet.replace("{n}", String(songMinutes(song.txt)))}
          {song.summary.parts.length > 1 && ` · ${t.duett}`}
        </p>
      </div>
    </div>
  );
}

interface ListenProps {
  busy: boolean;
  previewing: boolean;
  onPreview: () => void;
  /** Utdraget spilles av seg selv når en sang velges. */
  autoPreview: boolean;
  onAutoPreview: (on: boolean) => void;
  melody: boolean;
  onMelody: (on: boolean) => void;
}

/** Hele salmen, eller bare de første versene. */
export function Length({ short, onShort, disabled = false, names = [t.lang, t.kort] }: { short: boolean; onShort: (on: boolean) => void; disabled?: boolean; names?: readonly [string, string] }) {
  return (
    <div class="length" role="group" aria-label={t.lengde}>
      {[false, true].map((s) => (
        <button key={String(s)} class={s === short ? "chip on" : "chip"} aria-pressed={s === short} disabled={disabled} onClick={() => onShort(s)}>
          {names[s ? 1 : 0]}
        </button>
      ))}
    </div>
  );
}

/** «Hør utdrag», melodistemmen, og om utdraget spilles av seg selv. */
export function Listen({ busy, previewing, onPreview, autoPreview, onAutoPreview, melody, onMelody }: ListenProps) {
  return (
    <div class="listen">
      <button class="secondary" disabled={busy} onClick={onPreview}>
        {previewing ? t.stopp : t.utdrag}
      </button>
      <button class={melody ? "chip on" : "chip"} aria-pressed={melody} title={t.melodiHjelp} disabled={busy} onClick={() => onMelody(!melody)}>
        {t.melodi}
      </button>
      <button class="auto" role="switch" aria-checked={autoPreview} disabled={busy} onClick={() => onAutoPreview(!autoPreview)}>
        <span>{t.autoUtdrag}</span>
        <i aria-hidden="true" />
      </button>
    </div>
  );
}

export function Levels({ difficulty, onDifficulty, heading = true }: { heading?: boolean; difficulty: Difficulty; onDifficulty: (d: Difficulty) => void }) {
  return (
    <>
      {heading && (
        <div class="heading">
          <h3>{t.nivaa}</h3>
        </div>
      )}
      <div class="levels" role="group" aria-label={uiText.start.vanskelighet}>
        {LEVELS.map(([d, name]) => (
          <button key={d} class={d === difficulty ? "chip on" : "chip"} aria-pressed={d === difficulty} onClick={() => onDifficulty(d)}>
            {name}
          </button>
        ))}
      </div>
    </>
  );
}
