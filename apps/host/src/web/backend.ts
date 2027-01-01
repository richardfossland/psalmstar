// Mikrofonene på denne maskinen, og hva vi sier når noe ikke starter.
import type { InputDeviceInfo } from "../api";
import { uiText } from "../uiText";
import { DEFAULT_MIC } from "./roundSetup";

/** Mikrofonene nettleseren viser. Navnene er tomme til brukeren har gitt tillatelse én gang. */
export async function listWebInputs(): Promise<InputDeviceInfo[]> {
  const standard: InputDeviceInfo = {
    id: DEFAULT_MIC,
    name: uiText.start.standardMikrofon,
    channels: 1,
    sampleRate: 0,
    isDefault: true,
  };
  if (!navigator.mediaDevices?.enumerateDevices) return [standard];
  const devices = await navigator.mediaDevices.enumerateDevices();
  const mics = devices.filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default");
  return [
    standard,
    ...mics.map((d, i): InputDeviceInfo => ({
      id: d.deviceId,
      name: d.label || uiText.mikrofonNavn(i + 1),
      channels: 1,
      sampleRate: 0,
      isDefault: false,
    })),
  ];
}

/** Norsk tekst for feil når runden starter (oftest mikrofontillatelse). */
export function startErrorText(e: unknown): string {
  const name = e instanceof DOMException || e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return uiText.start.mikrofonNektet;
  if (name === "NotFoundError" || name === "OverconstrainedError") return uiText.start.ingenMikrofon;
  if (name === "NotReadableError") return uiText.start.mikrofonOpptatt;
  if (name === "AudioLoadError") return uiText.start.lydFeilet;
  if (name === "AudioStalledError") return uiText.start.lydStopper;
  return uiText.start.startFeilet.replace("{feil}", e instanceof Error ? e.message : String(e));
}

/** Filene en åpen side trenger, er borte når en ny versjon er lagt ut. */
export async function isOutdated(e: unknown): Promise<boolean> {
  const missing = e instanceof Error && /dynamically imported module|importing a module script/i.test(e.message);
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  if (!entry) return missing;
  try {
    const res = await fetch("/", { cache: "no-store" });
    return res.ok && (missing || !(await res.text()).includes(entry));
  } catch {
    return false; // nettet er nede, og da ville en omlasting tatt bort hele siden
  }
}
