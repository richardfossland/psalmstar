import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneMic } from "./mic";

const fake = vi.hoisted(() => ({
  track: null as unknown as EventTarget & { muted: boolean },
  node: null as unknown as { onRaw: () => void },
}));

vi.mock("@psalmstar/audio-web", () => ({
  AudioContextSource: class {},
  OffsetClock: class {
    poll() {}
    setOffset() {}
  },
  openMic: async () => ({ stream: { getAudioTracks: () => [fake.track] }, source: {}, inputLatencySec: 0, stop() {} }),
  PitchNode: {
    create: async () => (fake.node = { onRaw: () => {}, attach() {}, connectFrom() {}, close() {} } as never),
  },
}));

describe("PhoneMic: dempet spor", () => {
  let lost: number;
  let page: { visibilityState: string };
  let mic: PhoneMic;
  /** Tiden går, og målingene kommer som vanlig. */
  const pass = async (ms: number) => {
    for (let t = 0; t < ms; t += 500) {
      fake.node.onRaw();
      await vi.advanceTimersByTimeAsync(500);
    }
  };
  const track = (type: "mute" | "unmute") => {
    fake.track.muted = type === "mute";
    fake.track.dispatchEvent(new Event(type));
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"] });
    page = { visibilityState: "visible" };
    vi.stubGlobal("document", page);
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        resume = async () => {};
        close = async () => {};
      },
    );
    fake.track = Object.assign(new EventTarget(), { muted: false });
    lost = 0;
    mic = new PhoneMic(
      () => {},
      () => lost++,
    );
    await mic.start();
  });
  afterEach(() => {
    mic.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("regnes som borte når det har vært dempet i to sekunder", async () => {
    track("mute");
    await pass(1500);
    expect(lost).toBe(0);
    await pass(2000);
    expect(lost).toBe(1);
  });
  it("går fint når det slippes opp i tide", async () => {
    track("mute");
    await pass(1000);
    track("unmute");
    await pass(5000);
    expect(lost).toBe(0);
  });
  it("teller ikke mens siden er skjult", async () => {
    page.visibilityState = "hidden";
    track("mute");
    await pass(10_000);
    expect(lost).toBe(0);
    page.visibilityState = "visible";
    await pass(4000);
    expect(lost).toBe(1);
  });
});
