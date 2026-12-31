import type { Difficulty } from "@psalmstar/protocol";
import { Lancet, spaced } from "../../ui";
import { uiText } from "../../uiText";
import { songWindow, type GroupId } from "../../web/groups";
import { bestOf, recordId, type SoloState } from "../../web/solo";
import { shorten } from "../../web/medley";
import { webSongs, type WebSong } from "../../web/songs";
import { MAX_SCORE } from "../game/Results";
import { Length, Levels, Listen, SongBrowser, SongTitle } from "../songs/SongBrowser";

const t = uiText.solo;

interface Props {
  solo: SoloState;
  songId: string;
  onSong: (id: string) => void;
  group: GroupId;
  onGroup: (g: GroupId) => void;
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  previewing: boolean;
  onPreview: () => void;
  autoPreview: boolean;
  onAutoPreview: (on: boolean) => void;
  melody: boolean;
  onMelody: (on: boolean) => void;
  short: boolean;
  onShort: (on: boolean) => void;
  onMic: () => void;
  onBack: () => void;
  onStart: () => void;
  busy: boolean;
  error: string | null;
}

/** Sangvalget når du synger alene: hver salme har et vindu som lyser så langt rekorden din rekker. */
export function SoloSelect({ solo, difficulty, short, ...p }: Props) {
  const best = (s: WebSong) => bestOf(solo, recordId(short ? shorten(s) : s), difficulty)?.score ?? 0;
  const all = webSongs().filter((s) => !s.test);
  const sung = new Set(all.filter((s) => best(s) > 0).map((s) => s.summary.id));
  const whole = webSongs().find((s) => s.summary.id === p.songId);
  const song = whole && short ? shorten(whole) : whole;
  const record = song ? best(song) : 0;
  return (
    <div class="screen">
      <div class="stage songs-stage solo-songs">
        <SongBrowser
          title={t.tittel}
          links={
            <>
              <span class="tally">{t.samling.replace("{n}", String(sung.size)).replace("{av}", String(all.length))}</span>
              <button class="link" onClick={p.onBack}>
                {t.tilbake}
              </button>
            </>
          }
          songId={p.songId}
          onSong={p.onSong}
          group={p.group}
          onGroup={p.onGroup}
          sung={sung}
          mark={(s) => <Lancet w={songWindow(s)} level={best(s) / MAX_SCORE} size={[22, 38]} />}
          trail={(s) => best(s) > 0 && <b class="record">{spaced(best(s))}</b>}
        />
        <section class="chosen" aria-label={uiText.sangvalg.valgt}>
          {song && <SongTitle song={song} level={record / MAX_SCORE} />}
          <Listen busy={p.busy} previewing={p.previewing} onPreview={p.onPreview} autoPreview={p.autoPreview} onAutoPreview={p.onAutoPreview} melody={p.melody} onMelody={p.onMelody} />
          <Length short={short} onShort={p.onShort} disabled={p.busy} />
          <Levels difficulty={difficulty} onDifficulty={p.onDifficulty} />
          <div class="best">
            {record > 0 ? (
              <>
                <span>{t.rekord}</span>
                <b>{spaced(record)}</b>
              </>
            ) : (
              <span>{t.ingenRekord}</span>
            )}
          </div>
          {p.error && (
            <p class="warn" role="alert">
              {p.error}
            </p>
          )}
          <button class="link mic" onClick={p.onMic}>
            {t.sjekk}
          </button>
          <button class="primary" disabled={p.busy || !song} onClick={p.onStart}>
            {p.busy ? uiText.sangvalg.starter : uiText.sangvalg.syng}
          </button>
        </section>
      </div>
    </div>
  );
}
