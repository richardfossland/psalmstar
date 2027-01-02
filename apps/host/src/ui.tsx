// Små byggeklosser for skjermene rundt spillet.
import { iconSvg, lancetSvg, rollTicker, type GlassWindow } from "@psalmstar/glass";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

export const Svg = ({ html, class: c }: { html: string; class?: string }) => (
  <div class={c} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
);

export const Icon = ({ w }: { w: GlassWindow }) => <Svg class="icon" html={useMemo(() => iconSvg(w, 36), [w])} />;

/** Kirkevindu som er tent nedenfra til `level` (0–1). `litRef` gir laget direkte, til tegning hver frame. */
export function Lancet({
  w,
  level = 0,
  seed = 3,
  size = [150, 330],
  litRef,
}: {
  w: GlassWindow;
  level?: number;
  seed?: number;
  size?: readonly [number, number];
  litRef?: (el: HTMLDivElement | null) => void;
}) {
  const [off, on] = useMemo(
    () => [lancetSvg(size[0], size[1], w, { lit: false, seed }), lancetSvg(size[0], size[1], w, { lit: true, seed })],
    [w, seed, size[0], size[1]],
  );
  return (
    <div class="lancet" style={{ aspectRatio: `${size[0]} / ${size[1]}` }}>
      <Svg html={off} />
      <div ref={litRef} class="lit" style={{ clipPath: litClip(level) }} dangerouslySetInnerHTML={{ __html: on }} />
    </div>
  );
}

export const litClip = (level: number): string => `inset(${(1 - Math.min(1, Math.max(0, level))) * 100}% 0 0 0)`;

/** Knapper som ødelegger noe, må trykkes to ganger. Det andre trykket står det hva gjør. */
export function Sure({ class: c, text, again, label, onSure }: { class: string; text: string; again: string; /** For knapper med bare et tegn: hva de gjør, før og etter første trykk. */ label?: readonly [string, string]; onSure: () => void }) {
  const [sure, setSure] = useState(false);
  const name = label?.[sure ? 1 : 0];
  return (
    <button
      class={sure ? `${c} sure` : c}
      aria-label={name}
      title={name}
      onBlur={() => setSure(false)}
      onClick={(e) => {
        e.currentTarget.focus(); // Safari fokuserer ikke knapper ved klikk, og da kom `onBlur` aldri
        if (sure) onSure();
        setSure(!sure);
      }}
    >
      {sure ? again : text}
    </button>
  );
}

/** Knappen man trykket på, er borte på den nye skjermen. Da får innholdet fokus, så tastatur og
 *  skjermleser fortsetter der. `screen` endres når samme komponent bytter skjerm. */
export function useMainFocus<T extends HTMLElement = HTMLElement>(screen?: unknown) {
  const main = useRef<T>(null);
  useEffect(() => {
    if (main.current && !main.current.contains(document.activeElement)) main.current.focus({ preventScroll: true });
  }, [screen]);
  return main;
}

/** Tusenskille som ikke bryter linjen. */
export const spaced = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

/** Brukeren har bedt maskinen om mindre bevegelse. */
export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Så lenge bruker en kunngjøring på å rulle over hele skjermen. */
const TICK_ACROSS_SEC = 26;

/** Falske kunngjøringer som ruller over skjermen, som på en nyhetskanal. */
export function Ticker({ label, lines }: { label: string; lines: readonly string[] }) {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => rollTicker(track.current!, lines, () => innerWidth / TICK_ACROSS_SEC), [lines]);
  return (
    <aside class="ticker" aria-label={label}>
      <b>{label}</b>
      <div>
        <div class="track" ref={track} />
      </div>
    </aside>
  );
}

/** Så lenge bygges resultatet opp. Samme tid og kurve som `fyll` i style.css. */
export const BUILD_MS = 1800;

/** Tall som teller opp. Skjermlesere får sluttsummen med en gang. */
export function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(() => (calm() ? to : 0));
  useEffect(() => {
    if (calm()) return setN(to);
    const start = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - start) / BUILD_MS);
      setN(to * (1 - (1 - t) ** 3));
      if (t < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [to]);
  return (
    <span role="img" aria-label={spaced(to)}>
      {spaced(n)}
    </span>
  );
}

/** Hindrer at skjermen på PC-en slukker mens rommet er åpent. */
export function useWakeLock(): void {
  const lock = useRef<WakeLockSentinel | null>(null);
  useEffect(() => {
    let off = false;
    const take = async () => {
      if (off || document.visibilityState !== "visible" || (lock.current && !lock.current.released)) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (off) void l.release();
        else lock.current = l;
      } catch {
        /* ikke støttet: skjermspareren bestemmer */
      }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    return () => {
      off = true;
      document.removeEventListener("visibilitychange", take);
      void lock.current?.release();
    };
  }, []);
}
