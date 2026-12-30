// Sangene i web-versjonen: de frie salmene i songs/ og testsangene i songs-dev/, pakket med i bygget av Vite.
// Egne sanger i nettleseren kommer senere (se «Web-app først» i docs/PLAN.md).
import type { SongSummary } from "../api";

const txts = import.meta.glob<string>(["../../../../songs/*/song.txt", "../../../../songs-dev/*/song.txt"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const metas = import.meta.glob<string>(["../../../../songs/*/psalmstar.json", "../../../../songs-dev/*/psalmstar.json"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const audios = import.meta.glob<string>(["../../../../songs/*/*.{wav,mp3,m4a,ogg}", "../../../../songs-dev/*/*.{wav,mp3,m4a,ogg}"], {
  query: "?url",
  import: "default",
  eager: true,
});

/** Lydbildene en sang kan ha. Orgelet er sangens egen lyd (`#MP3`), de andre ligger som `<navn>.mp3` ved siden av. */
export const SOUNDS = ["orgel", "piano", "band"] as const;
export type Sound = (typeof SOUNDS)[number];

/** En sang med alt runden trenger. */
export interface WebSong {
  summary: SongSummary;
  txt: string;
  metaJson: string;
  audioUrl: string;
  /** Lydbildene som finnes. Bare orgelet når sangen har én lyd. */
  sounds: Partial<Record<Sound, string>>;
}

/** Sangen med valgt lydbilde, eller med sin egen lyd når den mangler det. */
export const withSound = (song: WebSong, sound: Sound): WebSong => ({ ...song, audioUrl: song.sounds[sound] ?? song.audioUrl });

/** Leser UltraStar-hodet (`#NØKKEL:verdi`) uten å parse notene. Parseren i Rust gjør resten. */
export function parseHeader(txt: string): Map<string, string> {
  const h = new Map<string, string>();
  for (const line of txt.split(/\r?\n/)) {
    const m = /^#([A-Z0-9]+):(.*)$/.exec(line.trim());
    if (m) h.set(m[1]!, m[2]!.trim());
  }
  return h;
}

/** Bygger sanglista fra filene. Eksportert for test; `webSongs()` bruker filene i bygget. */
export function buildSongs(
  txtFiles: Record<string, string>,
  metaFiles: Record<string, string>,
  audioFiles: Record<string, string>,
): WebSong[] {
  const songs: WebSong[] = [];
  for (const [path, txt] of Object.entries(txtFiles)) {
    const dir = path.slice(0, path.lastIndexOf("/"));
    const metaJson = metaFiles[`${dir}/psalmstar.json`];
    const h = parseHeader(txt);
    const audioName = h.get("MP3") ?? h.get("AUDIO");
    const audioUrl = audioName ? audioFiles[`${dir}/${audioName}`] : undefined;
    if (!metaJson || !audioUrl) continue;
    const id = (JSON.parse(metaJson) as { id?: string }).id ?? dir.slice(dir.lastIndexOf("/") + 1);
    const duet = /^P2\s*$/m.test(txt);
    const parts = duet
      ? [h.get("DUETSINGERP1") ?? h.get("P1") ?? "P1", h.get("DUETSINGERP2") ?? h.get("P2") ?? "P2"]
      : [""];
    songs.push({
      summary: { dir: id, id, title: h.get("TITLE") ?? id, artist: h.get("ARTIST") ?? "", durationMs: 0, parts },
      txt,
      metaJson,
      audioUrl,
      sounds: {
        orgel: audioUrl,
        ...Object.fromEntries(SOUNDS.flatMap((s) => (audioFiles[`${dir}/${s}.mp3`] ? [[s, audioFiles[`${dir}/${s}.mp3`]]] : []))),
      },
    });
  }
  // Norske salmer først, så engelske, og testsangene til slutt.
  const rank = (s: WebSong): number => {
    const meta = JSON.parse(s.metaJson) as { category?: string; tags?: string[] };
    return meta.category === "test" ? 2 : meta.tags?.includes("engelsk") ? 1 : 0;
  };
  return songs.sort((a, b) => rank(a) - rank(b) || a.summary.title.localeCompare(b.summary.title, "nb"));
}

/** Prøvelinja fra lobbyen. Den er med i bygget, men ikke i sangvalget. */
export const PRACTICE_ID = "prove-linje";

let cached: WebSong[] | null = null;
const allSongs = (): WebSong[] => (cached ??= buildSongs(txts, metas, audios));

export const webSongs = (): WebSong[] => allSongs().filter((s) => s.summary.id !== PRACTICE_ID);
export const practiceSong = (): WebSong | undefined => allSongs().find((s) => s.summary.id === PRACTICE_ID);
