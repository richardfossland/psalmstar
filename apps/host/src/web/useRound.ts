// Runden som går eller lastes nå. Det er aldri mer enn én, og en runde som er forlatt, kommer aldri opp på skjermen.
import { useCallback, useRef, useState } from "preact/hooks";
import type { Roster } from "../room/roster";
import { isOutdated, startErrorText } from "./backend";
import type { RoundOptions, WebRound } from "./round";

/** Det hver runde får med seg, uansett hvem som synger. */
export type RoundBase = { signal: AbortSignal } & Pick<RoundOptions, "displayDelayMs" | "onStalled" | "melody">;

export function useRound(roster: Roster, displayDelayMs: () => number, melody: () => boolean) {
  const round = useRef<WebRound | null>(null);
  /** Lever like lenge som runden, fra klikket til den er forlatt. */
  const life = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const [outdated, setOutdated] = useState(false);

  /** Stopper det som går eller lastes. Trygg å kalle når ingenting gjør det. */
  const stop = useCallback(() => {
    if (!life.current) return;
    life.current.abort();
    life.current = null;
    round.current?.stop();
    round.current = null;
    setBusy(false);
    setStalled(false);
    roster.allToLobby();
  }, [roster]);

  const begin = useCallback((): RoundBase => {
    stop();
    const { signal } = (life.current = new AbortController());
    return { signal, displayDelayMs, melody: melody(), onStalled: (on) => !signal.aborted && setStalled(on) };
  }, [stop, displayDelayMs, melody]);

  const report = useCallback((e: unknown) => {
    console.error(e);
    setError(startErrorText(e));
    void isOutdated(e).then((old) => old && setOutdated(true));
  }, []);

  /** Gir runden, eller `null` når den ble forlatt eller ikke kunne starte. `ctx` må være laget i klikket. */
  const start = async (ctx: AudioContext, launch: (base: RoundBase) => Promise<WebRound>): Promise<WebRound | null> => {
    const base = begin();
    setBusy(true);
    setError(null);
    try {
      const r = await launch(base);
      if (base.signal.aborted) {
        r.stop();
        return null;
      }
      round.current = r;
      return r;
    } catch (e) {
      if (ctx.state !== "closed") void ctx.close();
      if (base.signal.aborted) return null;
      life.current = null;
      report(e);
      return null;
    } finally {
      if (!base.signal.aborted) setBusy(false);
    }
  };

  return { round, busy, error, setError, stalled, outdated, start, stop, report };
}
