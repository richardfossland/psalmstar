import { Sure } from "../../ui";
import { uiText } from "../../uiText";
import { toggleFullscreen } from "../FullscreenButton";
import { Dialog, Switch } from "./Menu";

const t = uiText.meny;

interface Props {
  /** Lydsjekken og prøvelinja trenger mobiler. */
  ready: boolean;
  onSync: () => void;
  onPractice: () => void;
  onArrange: () => void;
  /** Mangler når det ikke finnes et rom, eller noe spilles eller lastes. */
  onNewCode?: () => void;
  autoPreview: boolean;
  onAutoPreview: (on: boolean) => void;
  autoQuiz: boolean;
  onAutoQuiz: (on: boolean) => void;
  onClose: () => void;
}

/** «Lyd og hjelp»: det man trenger av og til, samlet på ett sted. */
export function Help({ ready, onSync, onPractice, onArrange, onNewCode, autoPreview, onAutoPreview, autoQuiz, onAutoQuiz, onClose }: Props) {
  const tile = (name: string, text: string, go: () => void, disabled = false) => (
    <button
      disabled={disabled}
      onClick={() => {
        onClose();
        go();
      }}
    >
      <strong>{name}</strong>
      {text}
    </button>
  );
  return (
    <Dialog title={t.hjelp} class="help" onClose={onClose}>
      <div class="tiles">
        {tile(uiText.lydsjekk.tittel, ready ? t.lydsjekk : t.trengerMobil, onSync, !ready)}
        {tile(t.prove, ready ? t.proveTekst : t.trengerMobil, onPractice, !ready)}
        {tile(t.slik, t.slikTekst, onArrange)}
        {document.fullscreenEnabled && tile(document.fullscreenElement ? uiText.fullskjerm.av : uiText.fullskjerm.paa, t.fullskjerm, toggleFullscreen)}
      </div>
      <Switch name={uiText.sangvalg.autoUtdrag} text={t.utdragTekst} on={autoPreview} onChange={onAutoPreview} />
      <Switch name={uiText.quiz.auto} text={t.quizTekst} on={autoQuiz} onChange={onAutoQuiz} />
      {onNewCode && (
        <div class="new-code">
          <Sure
            class="secondary"
            text={t.nyKode}
            again={t.nyKodeSikker}
            onSure={() => {
              onClose();
              onNewCode();
            }}
          />
          <p class="dim">{t.nyKodeTekst}</p>
        </div>
      )}
    </Dialog>
  );
}
