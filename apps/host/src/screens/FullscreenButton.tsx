import { useEffect, useState } from "preact/hooks";
import { uiText } from "../uiText";

const t = uiText.fullskjerm;

export function toggleFullscreen(): void {
  // Hele siden, ikke bare én skjerm, så fullskjermen varer fra lobbyen til resultatet.
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  done.catch(() => {}); // nettleseren sa nei: vi blir der vi er
}

/** Knapp og tasten F. Vises ikke der nettleseren mangler fullskjerm (iPhone). */
export function FullscreenButton() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    if (!document.fullscreenEnabled) return;
    const change = () => setOn(!!document.fullscreenElement);
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, select, textarea")) return;
      toggleFullscreen();
    };
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("keydown", key);
    };
  }, []);
  if (!document.fullscreenEnabled) return null;
  const name = on ? t.av : t.paa;
  return (
    <button class="fullscreen" aria-label={name} title={`${name} ${t.tast}`} onClick={toggleFullscreen}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={on ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
      </svg>
    </button>
  );
}
