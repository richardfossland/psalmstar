// Solorunden: én sanger med mikrofonen på denne maskinen, som fyller rosevinduet alene.
import { windowOf } from "@psalmstar/glass";
import type { Difficulty } from "@psalmstar/protocol";
import { uiText } from "../uiText";
import type { RoundOptions, WebRound } from "./round";
import { trackRun, type SoloRun, type SoloState } from "./solo";
import type { WebSong } from "./songs";

export interface SoloRoundOptions extends Pick<RoundOptions, "signal" | "displayDelayMs" | "onStalled" | "melody"> {
  song: WebSong;
  difficulty: Difficulty;
  solo: SoloState;
  best: SoloRun | null;
  /** Hvor mange poeng du ligger foran (eller bak) rekorden, etter hver linje. */
  onPace: (diff: number) => void;
  onLatency: (ms: number) => void;
  onFinished: (run: SoloRun) => void;
}

/** `ctx` må være laget i klikket som startet runden (Safari krever det for lyd). */
export async function startSoloRound(ctx: AudioContext, o: SoloRoundOptions): Promise<WebRound> {
  const { startWebRound } = await import("./round");
  const track = trackRun(o.best, o.onPace);
  const w = windowOf({ avatar: o.solo.avatar, color: "" });
  return startWebRound(
    ctx,
    {
      songDir: o.song.summary.dir,
      difficulty: o.difficulty,
      mode: "singAlong",
      players: [
        { id: "solo", name: uiText.solo.deg, color: w.color, avatar: w.id, latencyMs: o.solo.latencyMs, trackIndex: 0, input: { kind: "host", deviceId: o.solo.mic, channel: 1 } },
      ],
    },
    o.song,
    {
      signal: o.signal,
      displayDelayMs: o.displayDelayMs,
      onStalled: o.onStalled,
      melody: o.melody,
      onLatency: (_, ms) => o.onLatency(ms),
      onEvent: track.event,
      onFinished: () => o.onFinished(track.run()),
    },
  );
}
