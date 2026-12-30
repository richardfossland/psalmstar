// Gruppene i sangvalget. De følger av merkene (`tags`) i psalmstar.json.
import { WINDOWS, type GlassWindow, type SymbolId } from "@psalmstar/glass";
import type { WebSong } from "./songs";

export const GROUPS = ["kjent", "jul", "paaske", "aaret", "barn", "engelsk", "alle"] as const;
/** «onsker» er ikke et merke på sangene, men det mobilene har ønsket seg (se `wishes.ts`). */
export type GroupId = (typeof GROUPS)[number] | "onsker";

type Season = "jul" | "paaske" | "aaret";

function season({ tags }: WebSong): Season {
  if (tags.includes("jul") || tags.includes("advent")) return "jul";
  return tags.includes("påske") ? "paaske" : "aaret";
}

/** Testsangene hører ikke til i noen gruppe. */
export function inGroup(s: WebSong, g: GroupId): boolean {
  if (s.test) return false;
  switch (g) {
    case "onsker":
      return false;
    case "alle":
      return true;
    case "kjent":
    case "barn":
    case "engelsk":
      return s.tags.includes(g);
    default:
      return season(s) === g;
  }
}

/** Blått er jul, fiolett påske, rødt barnesanger og grønt resten av året. Symbolet følger fargen. */
export function songWindow(s: WebSong): GlassWindow {
  const at = season(s);
  const id: SymbolId = at === "jul" ? "stjerne" : at === "paaske" ? "flamme" : s.tags.includes("barn") ? "fisk" : "klover";
  return WINDOWS.find((w) => w.id === id)!;
}

/** Små bokstaver uten tegn og aksenter, men med æ, ø og å. */
const plain = (s: string): string =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .replace(/[^æøå]/g, (c) => c.normalize("NFD").replace(/\p{M}/gu, ""));

/** Søket ser gjennom alle sangene, uansett gruppe. Alle ordene må finnes i tittelen eller navnene. */
export function findSongs(songs: readonly WebSong[], group: GroupId, query: string): WebSong[] {
  const words = plain(query).split(" ").filter(Boolean);
  if (!words.length) return songs.filter((s) => inGroup(s, group));
  return songs.filter((s) => {
    const text = plain(`${s.summary.title} ${s.summary.artist}`);
    return !s.test && words.every((w) => text.includes(w));
  });
}

/** En tilfeldig sang som helst ikke er sunget, og ikke den som alt er valgt. */
export function drawSong(from: readonly WebSong[], sung: ReadonlySet<string>, current: string, random = Math.random): string | null {
  const other = from.map((s) => s.summary.id).filter((id) => id !== current);
  const fresh = other.filter((id) => !sung.has(id));
  const pool = fresh.length ? fresh : other;
  return pool[Math.floor(random() * pool.length)] ?? null;
}
