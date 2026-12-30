// Hvem som synger neste sang.
import { MAX_PLAYERS_PER_ROOM, type GameMode } from "@psalmstar/protocol";
import { MAX_PLAYERS } from "../start/setup";

/** Spillemåtene man kan velge, i rekkefølgen de vises. */
export const MODES = ["duel", "singAlong", "teams", "passTheMic"] as const satisfies readonly GameMode[];
export type PlayMode = (typeof MODES)[number];

/** Fire får hver sin bane. Deler de vinduet eller linjene, får alle i rommet være med. */
export const maxSingers = (mode: GameMode): number => (mode === "singAlong" || mode === "passTheMic" ? MAX_PLAYERS_PER_ROOM : MAX_PLAYERS);

/** Så mange må være med for at spillemåten skal gi mening. */
export const minPlayers = (mode: GameMode): number => (mode === "teams" || mode === "passTheMic" ? 2 : 1);

/** De som har sunget minst, står først for tur. Ellers gjelder rekkefølgen de ble med i. */
export function nextSingers(here: readonly string[], turns: ReadonlyMap<string, number>, max = MAX_PLAYERS): string[] {
  const n = (id: string) => turns.get(id) ?? 0;
  const next = [...here].sort((a, b) => n(a) - n(b)).slice(0, max);
  return here.filter((id) => next.includes(id));
}

/** De som er valgt og fortsatt er her. `null` betyr at turen går på omgang. */
export function pickSingers(
  here: readonly string[],
  chosen: readonly string[] | null,
  turns: ReadonlyMap<string, number>,
  max = MAX_PLAYERS,
): string[] {
  if (chosen === null) return nextSingers(here, turns, max);
  return here.filter((id) => chosen.includes(id)).slice(0, max);
}

/** Loddtrekning blant alle som er her. */
export function drawSingers(here: readonly string[], random = Math.random): string[] {
  const left = [...here];
  const drawn: string[] = [];
  while (left.length && drawn.length < MAX_PLAYERS) drawn.push(...left.splice(Math.floor(random() * left.length), 1));
  return here.filter((id) => drawn.includes(id));
}
