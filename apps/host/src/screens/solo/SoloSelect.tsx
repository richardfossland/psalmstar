import { Lancet, spaced } from "../../ui";
import { uiText } from "../../uiText";
import { songWindow } from "../../web/groups";
import { shorten } from "../../web/medley";
import { LEVEL } from "../../web/roundSetup";
import { bestOf, recordId, type SoloState } from "../../web/solo";
import { webSongs, type WebSong } from "../../web/songs";
import { MAX_SCORE } from "../game/Results";
import { SongMenu, type SongMenuProps } from "../songs/SongMenu";

const t = uiText.solo;

/** Salmen når du synger alene: hver salme har et vindu som lyser så langt rekorden din rekker. */
export function SoloSelect({ solo, ...menu }: Omit<SongMenuProps, "sung"> & { solo: SoloState }) {
  const best = (s: WebSong) => bestOf(solo, recordId(menu.short ? shorten(s) : s), LEVEL)?.score ?? 0;
  const all = webSongs().filter((s) => !s.test);
  const sung = new Set(all.filter((s) => best(s) > 0).map((s) => s.summary.id));
  const song = webSongs().find((s) => s.summary.id === menu.songId);
  const record = song ? best(song) : 0;
  return (
    <SongMenu
      {...menu}
      sung={sung}
      note={t.samling.replace("{n}", String(sung.size)).replace("{av}", String(all.length))}
      mark={(s) => <Lancet w={songWindow(s)} level={best(s) / MAX_SCORE} size={[22, 38]} />}
      trail={(s) => best(s) > 0 && <b class="record">{spaced(best(s))}</b>}
      level={() => record / MAX_SCORE}
      enough
      who={
        <>
          <h2>{t.rekord}</h2>
          <p class={record ? "record" : ""}>{record ? spaced(record) : t.ingenRekord}</p>
        </>
      }
    />
  );
}
