// Party: tekstene til utfordringene, det mobilene skal si, og avstemningen etterpå.
// Utfordringene er trukket i Rust (`modes/party.rs`).
import type { PartyKind, PartyPlan, PartyTurn, Player, SingCue, VoteOption } from "@psalmstar/protocol";
import content from "../../../../content/party.nb.json";
import { shownTurn } from "../game/state";
import { uiText } from "../uiText";

const texts: Record<PartyKind, readonly { navn: string; tekst: string }[]> = content.utfordringer;
const t = content.stemme;

export function challengeOf(turn: Pick<PartyTurn, "kind" | "variant">): { navn: string; tekst: string } {
  const all = texts[turn.kind];
  return all[turn.variant % all.length]!;
}

/** Så lenge før sin tur får sangeren beskjed. */
const READY_MS = 2500;

export const teamIndex = (plan: PartyPlan, id: string): number => plan.teams.findIndex((x) => x.includes(id));

/** Det mobilen til en sanger skal si ved sangtid `ms`. `cue` er tom når alle synger. */
export function partyCue(plan: PartyPlan, id: string, ms: number): { cue: SingCue | null; message: string | null } {
  const turn = shownTurn(plan, ms);
  const team = teamIndex(plan, id);
  const name = turn && challengeOf(turn).navn;
  const lines = [team >= 0 && content.duErMed.replace("{lag}", uiText.lag[team]!), name && (turn && ms < turn.startMs ? `${content.snart}: ${name}` : name)];
  const message = lines.filter(Boolean).join("\n") || null;
  // Forrige bolk gjelder til den er sunget ferdig. Ellers tier noen midt i siste linje.
  const now = plan.turns.find((x) => ms <= x.endMs) ?? plan.turns.at(-1);
  const mine = plan.turns.flatMap((x) => x.parts).filter((p) => p.playerIds.includes(id));
  if (!now?.parts.length) return { cue: null, message };
  if (mine.some((p) => p.startMs <= ms && ms < p.endMs)) return { cue: "sing", message };
  return { cue: mine.some((p) => p.startMs - READY_MS <= ms && ms < p.startMs) ? "ready" : "rest", message };
}

export interface Ballot {
  /** Navnet på det det stemmes over. */
  style: string;
  question: (voterId: string) => string;
  /** Hva hver mobil kan svare. De som ikke har noe å velge mellom, stemmer ikke. */
  options: ReadonlyMap<string, readonly VoteOption[]>;
  /** Vinnerne, og navnet som skal stå på skjermen. Likt gir flere vinnere. */
  count: (votes: ReadonlyMap<string, string>) => { ids: readonly string[]; names: readonly string[] };
}

/** Avstemningen over den siste måten å synge på, eller `null` når det ikke var noen. */
export function ballotFor(plan: PartyPlan, singers: readonly Player[], here: readonly string[]): Ballot | null {
  const turn = plan.turns.filter((x) => x.kind === "style").at(-1);
  if (!turn) return null;
  const style = challengeOf(turn).navn;
  const best = <T>(all: readonly T[], value: (x: T) => number): T[] => {
    const top = Math.max(...all.map(value));
    return top > 0 ? all.filter((x) => value(x) === top) : [];
  };
  if (plan.teams.length) {
    // Lagene gir hverandre karakter, så det største laget ikke kan stemme seg selv fram.
    const grades = t.karakterer.map((label, i) => ({ id: String(i), label })).reverse();
    const voters = here.filter((id) => teamIndex(plan, id) >= 0);
    return {
      style,
      question: (id) => t.lag.replace("{lag}", uiText.lag[1 - teamIndex(plan, id)]!).replace("{stil}", style),
      options: new Map(voters.map((id) => [id, grades])),
      count: (votes) => {
        const average = (team: number) => {
          const given = [...votes].filter(([id]) => teamIndex(plan, id) === 1 - team).map(([, v]) => Number(v) + 1);
          return given.length ? given.reduce((a, b) => a + b, 0) / given.length : 0;
        };
        const won = best([0, 1], average);
        return { ids: won.flatMap((i) => plan.teams[i]!), names: won.map((i) => uiText.lag[i]!) };
      },
    };
  }
  const options = new Map(
    here.flatMap((id) => {
      const others = singers.filter((p) => p.id !== id).map((p) => ({ id: p.id, label: p.name }));
      return others.length > 1 ? [[id, others] as const] : [];
    }),
  );
  return {
    style,
    question: () => t.alene.replace("{stil}", style),
    options,
    count: (votes) => {
      const won = best(singers, (p) => [...votes.values()].filter((v) => v === p.id).length);
      return { ids: won.map((p) => p.id), names: won.map((p) => p.name) };
    },
  };
}
