import { WINDOWS, windowOf } from "@psalmstar/glass";
import { useEffect, useState } from "preact/hooks";
import guide from "../../../../../content/guide.nb.json";
import { Lancet } from "../../ui";
import { uiText } from "../../uiText";
import { DEFAULT_MIC } from "../../web/roundSetup";
import type { SoloState } from "../../web/solo";
import { useMicTest } from "../../web/useMicTest";

const t = uiText.solo;
const NAMES: Record<string, string> = guide.vinduer;

interface Props {
  solo: SoloState;
  onChange: (c: Partial<SoloState>) => void;
  /** Mikrofonen har vært på før i denne fanen, så den kan slås på med en gang. */
  auto: boolean;
  onReady: () => void;
  onBack: () => void;
}

/** Før første solo: velg vindu, og syng en tone så vi vet at mikrofonen virker. */
export function SoloSetup({ solo, onChange, auto, onReady, onBack }: Props) {
  const mic = useMicTest(() => onChange({ mic: DEFAULT_MIC, latencyMs: 0 }));
  const [sure, setSure] = useState(false);
  useEffect(() => void (auto && mic.start(solo.mic)), []);
  const on = mic.state === "on";
  return (
    <div class="screen">
      <div class="stage solo-setup">
        <Lancet w={windowOf({ avatar: solo.avatar, color: "" })} size={[320, 580]} litRef={(el) => void (mic.lit.current = el)} />
        <main>
          <h1>{t.tittel}</h1>
          <p>{t.lead}</p>
          <h2>{t.vindu}</h2>
          <div class="windows" role="group" aria-label={t.vindu}>
            {WINDOWS.map((w) => (
              <button key={w.id} class={w.id === solo.avatar ? "on" : ""} aria-label={NAMES[w.id]} aria-pressed={w.id === solo.avatar} onClick={() => onChange({ avatar: w.id })}>
                <Lancet w={w} level={1} size={[60, 104]} />
              </button>
            ))}
          </div>
          {on && mic.inputs.length > 1 && (
            <label>
              <span>{t.mikrofon}</span>
              <select
                value={solo.mic}
                onChange={(e) => {
                  const id = e.currentTarget.value;
                  // Forsinkelsen er målt med den forrige mikrofonen.
                  onChange({ mic: id, latencyMs: 0 });
                  void mic.start(id);
                }}
              >
                {mic.inputs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p class={mic.error ? "warn" : "status"} role="status">
            {mic.error ?? (on ? (mic.heard ? t.horer : t.syng) : "")}
          </p>
          <p class="dim">{t.hodetelefoner}</p>
          <div class="buttons">
            {on ? (
              <button class="primary" onClick={onReady}>
                {t.velg}
              </button>
            ) : (
              <button class="primary" disabled={mic.state === "starting"} onClick={() => void mic.start(solo.mic)}>
                {mic.state === "starting" ? t.starter : t.slaaPaa}
              </button>
            )}
            <button class="secondary" onClick={onBack}>
              {uiText.meny.tilbake}
            </button>
            {Object.keys(solo.best).length > 0 && (
              <button
                class="link"
                onBlur={() => setSure(false)}
                onClick={() => {
                  if (sure) onChange({ best: {} });
                  setSure(!sure);
                }}
              >
                {sure ? t.slettSikker : t.slett}
              </button>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
