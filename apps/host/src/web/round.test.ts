// Feil fra poengmotoren skal komme mens klarskjermen ennå vises, ikke etter at spillet har tatt over.
import { describe, expect, it, vi } from "vitest";
import { uiText } from "../uiText";
import { startErrorText } from "./backend";
import { startWebRound } from "./round";

vi.mock("@psalmstar/audio-web", () => ({
  AudioContextSource: class {},
  PitchNode: {},
  compilePitchWasm: async () => undefined,
  SongClock: class {},
  SongPlayer: class {
    stop() {}
  },
  fetchAudio: async () => new ArrayBuffer(0),
  loadAudio: async () => ({}),
  openMic: async () => ({}),
  playGuide: () => () => {},
}));
vi.mock("../../../../crates/psalmstar-wasm/pkg/psalmstar_wasm.js", () => ({
  default: async () => {},
  WasmSession: class {
    constructor() {
      throw new Error("rundeoppsett: unknown field `x` at line 1");
    }
  },
  drawTournament: () => "",
  fakeFramesJson: () => "[]",
  stepTournament: () => "",
  syncDelayMs: () => 0,
}));

const ctx = { close: async () => {} } as unknown as AudioContext;

describe("en runde som ikke kan starte", () => {
  it("sier fra før skjermen bytter til spillet", async () => {
    const req = { songDir: "x", difficulty: "medium", mode: "duel", players: [] } as const;
    await expect(startWebRound(ctx, { ...req, players: [] }, { audioUrl: "", txt: "", metaJson: "" } as never)).rejects.toThrow("rundeoppsett");
  });

  it("viser en fast norsk setning, ikke det nettleseren sa", () => {
    expect(startErrorText(new Error("recursive use of an object detected"))).toBe(uiText.start.startFeilet);
    expect(uiText.start.startFeilet).not.toMatch(/[{}]/);
  });
});
