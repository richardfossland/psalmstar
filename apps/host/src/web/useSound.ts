// Lydanlegget: leses av runden hver ramme, så «Tidligere» og «Senere» virker mens sangen går.
import { useCallback, useRef, useState } from "preact/hooks";
import { MAX_ADJUST_MS, readSetup, saveSetup, type SoundSetup } from "./syncCheck";

export function useSound() {
  const [setup, setSetup] = useState(readSetup);
  const now = useRef(setup);
  const change = useCallback((c: Partial<SoundSetup>) => {
    now.current = { ...now.current, ...c };
    saveSetup(now.current);
    setSetup(now.current);
  }, []);
  const adjust = (ms: number) => change({ adjustMs: Math.min(MAX_ADJUST_MS, Math.max(-MAX_ADJUST_MS, ms)) });
  const displayDelayMs = useCallback(() => now.current.speakerMs + now.current.adjustMs, []);
  const melody = useCallback(() => now.current.melody, []);
  return { setup, change, adjust, displayDelayMs, melody };
}
