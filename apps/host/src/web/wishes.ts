// «Ønsk en salme»: hva mobilene kan ønske seg, og hvilke ønsker som er kommet inn. Verten bestemmer hva som synges.
import type { WishSong } from "@psalmstar/protocol";
import type { RoomPlayer } from "../room/roster";
import { webSongs, type WebSong } from "./songs";

export const wishSongs = (): WishSong[] =>
  webSongs()
    .filter((s) => !s.test)
    .map((s) => ({ id: s.summary.id, title: s.summary.title, known: s.tags.includes("kjent") }));

/** Antall ønsker per sang. */
export function countWishes(players: readonly Pick<RoomPlayer, "wish">[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const { wish } of players) if (wish) n.set(wish, (n.get(wish) ?? 0) + 1);
  return n;
}

/** Sangene noen ønsker seg, mest ønsket øverst. Ellers rekkefølgen i lista. */
export const wishedSongs = (songs: readonly WebSong[], wishes: ReadonlyMap<string, number>): WebSong[] =>
  songs.filter((s) => wishes.has(s.summary.id)).sort((a, b) => wishes.get(b.summary.id)! - wishes.get(a.summary.id)!);
