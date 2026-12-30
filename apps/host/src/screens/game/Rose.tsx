import { togetherSvg } from "@psalmstar/glass";
import type { SongView } from "@psalmstar/protocol";
import { useMemo } from "preact/hooks";
import { paneLines } from "../../game/state";
import { Svg } from "../../ui";

/** Rosevinduet alle fyller sammen, med én rute per linje. */
export function Rose({ song, track }: { song: SongView; track: number }) {
  return <Svg class="shared-rose" html={useMemo(() => togetherSvg(500, paneLines(song.tracks[track] ?? []).length), [song, track])} />;
}
