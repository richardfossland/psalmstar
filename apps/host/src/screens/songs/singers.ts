// Hvem som synger neste sang.
import { MAX_PLAYERS } from "../start/setup";

/** De som har sunget minst, står først for tur. Ellers gjelder rekkefølgen de ble med i. */
export function nextSingers(here: readonly string[], turns: ReadonlyMap<string, number>): string[] {
  const n = (id: string) => turns.get(id) ?? 0;
  const next = [...here].sort((a, b) => n(a) - n(b)).slice(0, MAX_PLAYERS);
  return here.filter((id) => next.includes(id));
}

/** De som er valgt og fortsatt er her. `null` betyr at turen går på omgang. */
export function pickSingers(here: readonly string[], chosen: readonly string[] | null, turns: ReadonlyMap<string, number>): string[] {
  if (chosen === null) return nextSingers(here, turns);
  return here.filter((id) => chosen.includes(id)).slice(0, MAX_PLAYERS);
}

/** Loddtrekning blant alle som er her. */
export function drawSingers(here: readonly string[], random = Math.random): string[] {
  const left = [...here];
  const drawn: string[] = [];
  while (left.length && drawn.length < MAX_PLAYERS) drawn.push(...left.splice(Math.floor(random() * left.length), 1));
  return here.filter((id) => drawn.includes(id));
}
