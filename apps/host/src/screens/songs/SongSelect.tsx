import { WINDOWS, windowOf } from "@psalmstar/glass";
import type { Difficulty } from "@psalmstar/protocol";
import { useEffect, useRef } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, Lancet } from "../../ui";
import { uiText } from "../../uiText";
import { SOUNDS, type Sound, webSongs, withSound } from "../../web/songs";
import { MAX_PLAYERS } from "../start/setup";

const t = uiText.sangvalg;
const LEVELS: [Difficulty, string][] = [
  ["easy", uiText.start.lett],
  ["medium", uiText.start.middels],
  ["hard", uiText.start.vanskelig],
];

/** Hvem som synger: de som er valgt og fortsatt er her, i rekkefølgen de ble med. */
export function pickSingers(here: readonly string[], chosen: readonly string[] | null): string[] {
  if (chosen === null) return here.slice(0, MAX_PLAYERS);
  return here.filter((id) => chosen.includes(id)).slice(0, MAX_PLAYERS);
}

interface Props {
  room: HostRoom;
  songId: string;
  onSong: (id: string) => void;
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  sound: Sound;
  onSound: (s: Sound) => void;
  /** `null` = de fire første. */
  chosen: readonly string[] | null;
  onChosen: (ids: string[]) => void;
  onBack: () => void;
  onStart: (singers: string[]) => void;
  busy: boolean;
  error: string | null;
}

export function SongSelect(p: Props) {
  const players = p.room.players.value.filter((q) => q.player.connected).map((q) => q.player);
  const singers = pickSingers(players.map((q) => q.id), p.chosen);
  const toggle = (id: string) => p.onChosen(singers.includes(id) ? singers.filter((x) => x !== id) : [...singers, id]);
  const song = webSongs().find((s) => s.summary.id === p.songId);
  const sounds = SOUNDS.filter((s) => song?.sounds[s]);
  // Den valgte sangen skal alltid være synlig, også når raden er lengre enn skjermen.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    row.current?.querySelector(".song-window.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [p.songId]);
  // Hent lyden mens de velger, så sangen starter med en gang også på tregt nett.
  useEffect(() => {
    if (!song) return;
    const url = withSound(song, p.sound).audioUrl;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((r) => r.arrayBuffer())
      .catch(() => {}); // runden henter selv, og sier fra om det ikke går
    return () => stop.abort();
  }, [song, p.sound]);
  return (
    <div class="screen">
      <div class="stage songs-stage">
        <header>
          <h1>{t.tittel}</h1>
          {sounds.length > 1 && (
            <div class="chips" role="group" aria-label={t.lyd.overskrift}>
              {sounds.map((s) => (
                <button key={s} class={s === p.sound ? "chip on" : "chip"} aria-pressed={s === p.sound} onClick={() => p.onSound(s)}>
                  {t.lyd[s]}
                </button>
              ))}
            </div>
          )}
          <div class="chips" role="group" aria-label={uiText.start.vanskelighet}>
            {LEVELS.map(([d, name]) => (
              <button key={d} class={d === p.difficulty ? "chip on" : "chip"} aria-pressed={d === p.difficulty} onClick={() => p.onDifficulty(d)}>
                {name}
              </button>
            ))}
          </div>
        </header>
        <main ref={row}>
          {webSongs().map(({ summary: s }, i) => (
            <button key={s.id} class={s.id === p.songId ? "song-window on" : "song-window"} aria-pressed={s.id === p.songId} onClick={() => p.onSong(s.id)}>
              <Lancet w={WINDOWS[i % WINDOWS.length]!} seed={20 + i} level={s.id === p.songId ? 1 : 0} size={[158, 276]} />
              <strong>{s.title}</strong>
              <span>
                {s.artist}
                {s.parts.length > 1 && ` · ${t.duett}`}
              </span>
            </button>
          ))}
        </main>
        <footer>
          <div class="singers">
            <h2>{t.hvemSynger}</h2>
            <div class="chips" role="group" aria-label={t.hvemSynger}>
              {players.map((q) => {
                const on = singers.includes(q.id);
                return (
                  <button key={q.id} class={on ? "chip on" : "chip"} aria-pressed={on} disabled={!on && singers.length >= MAX_PLAYERS} onClick={() => toggle(q.id)}>
                    <Icon w={windowOf(q)} />
                    {q.name}
                  </button>
                );
              })}
            </div>
            {players.length === 0 && <p class="dim">{t.ingen}</p>}
            {players.length > MAX_PLAYERS && <p class="dim">{t.hoyst.replace("{n}", String(MAX_PLAYERS))}</p>}
            {p.error && (
              <p class="warn" role="alert">
                {p.error}
              </p>
            )}
          </div>
          <button class="secondary" onClick={p.onBack}>
            {t.tilbake}
          </button>
          <button class="primary" disabled={p.busy || singers.length === 0} onClick={() => p.onStart(singers)}>
            {p.busy ? t.starter : t.syng}
          </button>
        </footer>
      </div>
    </div>
  );
}
