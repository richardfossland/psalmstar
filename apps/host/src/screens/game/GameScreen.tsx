import "pixi.js/unsafe-eval"; // lar oss holde `unsafe-eval` ute av CSP
import { Application } from "pixi.js";
import { roseSvg } from "@psalmstar/glass";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GameFeed } from "../../feed";
import { GameStore } from "../../game/store";
import { GameScene } from "../../scene/GameScene";
import { kirkeglassTheme } from "../../scene/themes/kirkeglass";
import { FONT_STACK, readPalette, type SceneTheme } from "../../scene/theme";
import { Svg } from "../../ui";
import { Hud, type HudProps } from "./Hud";

const ROSE = roseSvg(900, { petals: Array(12).fill(null), inner: 0.36, dim: 0.88 });

interface Props extends Omit<HudProps, "store"> {
  feed: GameFeed;
  /** Bytt tema her når flere finnes (bølge 2). */
  theme?: SceneTheme;
  /** Lar utviklingsverktøy hente ut tilstanden (bare i nettleser). */
  onStore?: (store: GameStore) => void;
}

/** Storskjermens spillskjerm: PixiJS-lerret som tegner `HostEvent`-er fra feeden. */
export function GameScreen({ feed, theme = kirkeglassTheme, onStore, ...hud }: Props) {
  const store = useMemo(() => new GameStore(), [feed]);
  const host = useRef<HTMLDivElement>(null);
  // Feil i tegningen sendes videre til feilgrensen rundt skjermen.
  const [broken, setBroken] = useState<unknown>(null);
  if (broken) throw broken;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let teardown: (() => void) | null = null;

    (async () => {
      const palette = readPalette();
      const app = new Application();
      // Pixi måler teksten én gang, så fontene må være lastet først.
      await Promise.allSettled([500, 800].map((w) => document.fonts.load(`${w} 40px ${FONT_STACK}`, "æøå")));
      await app.init({
        resizeTo: el,
        backgroundAlpha: 0, // rosevinduet ligger bak
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
      });
      if (cancelled) {
        app.destroy(true, { children: true });
        return;
      }
      el.appendChild(app.canvas);

      onStore?.(store);
      const scene = new GameScene(app, store, theme, palette);
      const unsubscribe = feed.subscribe((e) => store.dispatch(e, performance.now()), (e) => setBroken(e ?? new Error("ukjent feil")));
      // Bare i utvikling: lar oss måle bildekostnad fra konsollen (se docs i rapporten).
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__psalmstar = { app, scene, store };
      const onResize = () => scene.resize(app.screen.width, app.screen.height);
      app.renderer.on("resize", onResize);
      app.ticker.add((t) => {
        try {
          scene.update(performance.now(), t.deltaMS);
        } catch (e) {
          app.ticker.stop();
          setBroken(e);
        }
      });

      teardown = () => {
        unsubscribe();
        app.renderer.off("resize", onResize);
        scene.destroy();
        app.destroy(true, { children: true });
      };
    })().catch((e) => !cancelled && setBroken(e ?? new Error("ukjent feil")));

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [feed, theme, store]);

  return (
    <div class="game">
      <Svg class="rose-bg" html={ROSE} />
      <div ref={host} class="game-host" />
      <Hud store={store} {...hud} />
    </div>
  );
}
