// Prøver mikrofonen på denne maskinen: vinduet fylles etter hvor kraftig det synges.
import { openMic } from "@psalmstar/audio-web";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { InputDeviceInfo } from "../api";
import { litClip } from "../ui";
import { audioSession } from "./audioSession";
import { listWebInputs, startErrorText } from "./backend";
import { DEFAULT_MIC } from "./roundSetup";

/** Hvor mye av vinduet som lyser for et volum. Samme kurve som `levelOf` på mobilen. */
const levelOf = (rms: number): number => Math.min(1, Math.sqrt(rms) * 1.7);
/** Så lenge må det høres noe tydelig før vi sier at mikrofonen virker. */
const HEARD_MS = 400;
const HEARD_LEVEL = 0.2;

export function useMicTest(onFallback: () => void) {
  const [state, setState] = useState<"off" | "starting" | "on">("off");
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<InputDeviceInfo[]>([]);
  const lit = useRef<HTMLDivElement | null>(null);
  const close = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    close.current?.();
    close.current = null;
  }, []);

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const start = useCallback(async (deviceId: string) => {
    stop();
    audioSession(true);
    const ctx = new AudioContext();
    let gone = false;
    const cleanups: (() => void)[] = [() => void ctx.close()];
    const end = () => {
      if (gone) return;
      gone = true;
      for (const c of cleanups) c();
    };
    close.current = end;
    setState("starting");
    setHeard(false);
    setError(null);
    const open = (id: string) => openMic(ctx, id === DEFAULT_MIC ? undefined : id);
    try {
      const mic = await open(deviceId).catch((e: unknown) => {
        // Mikrofonen fra sist er ikke koblet til lenger: bruk den vanlige.
        if (gone || deviceId === DEFAULT_MIC || !(e instanceof DOMException) || !/OverconstrainedError|NotFoundError/.test(e.name)) throw e;
        onFallback();
        return open(DEFAULT_MIC);
      });
      cleanups.push(() => mic.stop());
      if (gone) {
        mic.stop();
        return;
      }
      const meter = new AnalyserNode(ctx, { fftSize: 1024 });
      mic.source.connect(meter);
      const wave = new Float32Array(meter.fftSize);
      let level = 0;
      let loud = 0;
      let last = performance.now();
      let id = requestAnimationFrame(function frame(now) {
        id = requestAnimationFrame(frame);
        meter.getFloatTimeDomainData(wave);
        const rms = Math.sqrt(wave.reduce((s, x) => s + x * x, 0) / wave.length);
        const l = levelOf(rms);
        level = Math.max(l, level * 0.92);
        if (lit.current) lit.current.style.clipPath = litClip(level);
        loud = l > HEARD_LEVEL ? loud + now - last : 0;
        last = now;
        if (loud > HEARD_MS) setHeard(true);
      });
      cleanups.push(() => cancelAnimationFrame(id));
      setState("on");
      // Navnene på mikrofonene vises først når tillatelsen er gitt.
      const list = await listWebInputs();
      if (!gone) setInputs(list);
    } catch (e) {
      if (gone) return;
      end();
      setState("off");
      console.error(e);
      setError(startErrorText(e));
    }
  }, []);

  useEffect(() => stop, []);
  return { state, heard, error, inputs, lit, start };
}
