// Sangvalget i nettleseren: sanger fra bygget, mikrofoner fra nettleseren, runden fra `round.ts`.
import type { InputDeviceInfo } from "../api";
import type { StartBackend } from "../screens/start/backend";
import { uiText } from "../uiText";
import { DEFAULT_MIC } from "./roundSetup";
import { webSongs } from "./songs";
import type { RoundOptions, WebRound } from "./round";

/** Mikrofonene nettleseren viser. Navnene er tomme til brukeren har gitt tillatelse én gang. */
async function listWebInputs(): Promise<InputDeviceInfo[]> {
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
  if (e instanceof Error && /dynamically imported module|importing a module script/i.test(e.message)) return true;
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  if (!entry) return false;
  try {
    const res = await fetch("/", { cache: "no-store" });
    return res.ok && !(await res.text()).includes(entry);
  } catch {
    return false; // nettet er nede
  }
}

/** `begin` gir valgene for en ny runde. `onRound` svarer om runden fortsatt er ønsket. */
export function createWebBackend(begin: () => RoundOptions, onRound: (round: WebRound) => boolean): StartBackend {
  const backend: StartBackend = {
    listSongs: async () => webSongs().map((s) => s.summary),
    listInputs: listWebInputs,
    async start(request) {
      // Lag lydkonteksten før første await, mens klikket fortsatt gjelder (Safari).
      const ctx = new AudioContext({ latencyHint: "interactive" });
      const song = webSongs().find((s) => s.summary.dir === request.songDir);
      if (!song) {
        void ctx.close();
        throw new Error(uiText.start.ukjentSang);
      }
      // Også før første await, så «Tilbake» mens noe lastes, avbryter denne runden.
      const opts = begin();
      try {
        const { startWebRound } = await import("./round");
        const round = await startWebRound(ctx, request, song, {
          ...opts,
          // Den falske sangeren har ingen mikrofon å måle.
          onLatency: (id, ms) => {
            if (request.players.find((p) => p.id === id)?.input.kind === "host") backend.hostLatencyMs = ms;
          },
        });
        if (onRound(round)) return;
        round.stop();
      } catch (e) {
        if (ctx.state !== "closed") void ctx.close();
        throw new Error(startErrorText(e));
      }
    },
    channels: false,
    hostLatencyMs: 0,
  };
  return backend;
}
