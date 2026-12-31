// Solo: vinduet, mikrofonen og rekordene til den som synger alene. Lagres bare i denne nettleseren.
import { WINDOWS } from "@psalmstar/glass";
import type { Difficulty, HostEvent } from "@psalmstar/protocol";
import { DEFAULT_MIC } from "./roundSetup";
import type { WebSong } from "./songs";

export interface SoloRun {
  score: number;
  /** Poengene etter hver linje, så neste forsøk kan måles mot dette underveis. */
  marks: number[];
}

export interface SoloState {
  avatar: string;
  /** Enhets-id-en til mikrofonen. */
  mic: string;
  /** Målt mens du sang sist med denne mikrofonen. */
  latencyMs: number;
  /** Beste forsøk per salme og nivå. */
  best: Readonly<Record<string, SoloRun>>;
}

const KEY = "psalmstar.solo";
export const NEW_SOLO: SoloState = { avatar: WINDOWS[0]!.id, mic: DEFAULT_MIC, latencyMs: 0, best: {} };

const recordKey = (songId: string, d: Difficulty): string => `${songId}/${d}`;
export const bestOf = (s: SoloState, songId: string, d: Difficulty): SoloRun | null => s.best[recordKey(songId, d)] ?? null;

/** Kort versjon har sine egne rekorder. */
export const recordId = (s: WebSong): string => (s.short ? `${s.summary.id}~kort` : s.summary.id);

/** Beholder det beste forsøket. Null poeng er ingen rekord. */
export function withRun(s: SoloState, songId: string, d: Difficulty, run: SoloRun): SoloState {
  if (run.score <= (bestOf(s, songId, d)?.score ?? 0)) return s;
  return { ...s, best: { ...s.best, [recordKey(songId, d)]: run } };
}

export function parseSolo(json: string | null): SoloState {
  try {
    const o = JSON.parse(json ?? "") as Partial<SoloState>;
    const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
    const best = Object.entries(o.best ?? {}).filter(([, r]) => num(r?.score) && Array.isArray(r.marks) && r.marks.every(num));
    return {
      avatar: WINDOWS.some((w) => w.id === o.avatar) ? o.avatar! : NEW_SOLO.avatar,
      mic: typeof o.mic === "string" ? o.mic : NEW_SOLO.mic,
      latencyMs: num(o.latencyMs) ? o.latencyMs : 0,
      best: Object.fromEntries(best),
    };
  } catch {
    return NEW_SOLO;
  }
}

export function readSolo(): SoloState {
  try {
    return parseSolo(localStorage.getItem(KEY));
  } catch {
    return NEW_SOLO; // lagring er slått av
  }
}

export function saveSolo(s: SoloState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* rekordene lever da bare til siden lukkes */
  }
}

/** Leser poengene etter hver linje ut av hendelsene, og sier fra hvor du ligger mot rekorden. */
export function trackRun(best: SoloRun | null, onPace: (diff: number) => void): { event: (e: HostEvent) => void; run: () => SoloRun } {
  const marks: number[] = [];
  let score = 0;
  let line: number | null = null;
  const settle = () => {
    if (line === null) return;
    // Linjer uten noter å få poeng for, rangeres ikke. De får summen fra linja før.
    while (marks.length < line) marks.push(marks.at(-1) ?? 0);
    marks[line] = score;
    const was = best?.marks[line];
    if (was !== undefined) onPace(score - was);
    line = null;
  };
  return {
    event(e) {
      if (e.type === "lineRated") line = e.lineIndex;
      // Poengene for linja kommer rett etter rangeringen.
      else if (e.type === "score") score = e.score;
      else if (e.type === "tick" || e.type === "finished") settle();
    },
    run: () => ({ score, marks }),
  };
}
