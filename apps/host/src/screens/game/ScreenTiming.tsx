import { uiText } from "../../uiText";

const ADJUST_STEP_MS = 40;

/** Finjustering av bildet mot lyden i rommet, mens sangen går. */
export function ScreenTiming({ adjustMs, onAdjust }: { adjustMs: number; onAdjust: (ms: number) => void }) {
  const t = uiText.bildet;
  return (
    <div class="timing" role="group" aria-label={t.navn}>
      <span>{t.navn}</span>
      <button title={t.tidligereHjelp} onClick={() => onAdjust(adjustMs - ADJUST_STEP_MS)}>
        {t.tidligere}
      </button>
      <output>{adjustMs > 0 ? `+${adjustMs}` : adjustMs} ms</output>
      <button title={t.senereHjelp} onClick={() => onAdjust(adjustMs + ADJUST_STEP_MS)}>
        {t.senere}
      </button>
    </div>
  );
}
