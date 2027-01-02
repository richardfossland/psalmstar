// Hvem som synger neste sang.
import { MAX_PLAYERS_PER_ROOM, type GameMode } from "@psalmstar/protocol";
import { MAX_PLAYERS } from "../start/setup";

/** Spillemåtene man kan velge, i rekkefølgen de vises. */
export const MODES = ["duel", "passTheMic", "singAlong", "teams", "party"] as const satisfies readonly GameMode[];
export type PlayMode = (typeof MODES)[number];

/** Flere enn dette får for korte strekk i stafetten. Samme grense som i `pass_mic.rs`. */
const MAX_RELAY = 12;

/** Fire får hver sin bane. Deler de linjene, får tolv være med, men aldri flere enn det er linjer i salmen
 *  (`lines`). Deler de vinduet, eller er de på lag i party, får alle i rommet. */
export const maxSingers = (mode: GameMode, partyTeams = false, lines = MAX_RELAY): number =>
  mode === "singAlong" || (mode === "party" && partyTeams) ? MAX_PLAYERS_PER_ROOM : mode === "passTheMic" ? Math.min(MAX_RELAY, lines) : MAX_PLAYERS;

/** Så mange må være med for at spillemåten skal gi mening. */
export const minPlayers = (mode: GameMode): number => (mode === "teams" || mode === "passTheMic" || mode === "party" ? 2 : 1);

/** Teksten når det ikke kan startes. Er én nok, mangler det bare at noen velges. */
export const tooFew = (mode: GameMode): "velgEn" | "forFaa" => (minPlayers(mode) === 1 ? "velgEn" : "forFaa");

/** De som har sunget minst, står først for tur. Ellers gjelder rekkefølgen de ble med i. */
export function nextSingers(here: readonly string[], turns: ReadonlyMap<string, number>, max = MAX_PLAYERS): string[] {
  const n = (id: string) => turns.get(id) ?? 0;
  const next = [...here].sort((a, b) => n(a) - n(b)).slice(0, max);
  return here.filter((id) => next.includes(id));
}

/** De som er valgt og fortsatt er her. `null` betyr at turen går på omgang, og det gjør den også når alle de valgte er gått. */
export function pickSingers(
  here: readonly string[],
  chosen: readonly string[] | null,
  turns: ReadonlyMap<string, number>,
  max = MAX_PLAYERS,
): string[] {
  if (chosen === null || (chosen.length > 0 && !chosen.some((id) => here.includes(id)))) return nextSingers(here, turns, max);
  return here.filter((id) => chosen.includes(id)).slice(0, max);
}

/** Loddtrekning blant alle som er her. */
export function drawSingers(here: readonly string[], random = Math.random): string[] {
  const left = [...here];
  const drawn: string[] = [];
  while (left.length && drawn.length < MAX_PLAYERS) drawn.push(...left.splice(Math.floor(random() * left.length), 1));
  return here.filter((id) => drawn.includes(id));
}
