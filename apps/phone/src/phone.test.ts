import type { PitchFrame } from "@salmestar/protocol";
import { MAX_MESSAGE_BYTES } from "@salmestar/protocol";
import { describe, expect, it } from "vitest";
import guide from "../../../content/guide.nb.json";
import { FrameBuffer, levelOf, MAX_BUFFER, MAX_PER_PACKET, VoiceCheck } from "./frames";
import { fill, platform } from "./text";

const frame = (t: number): PitchFrame => ({ playerId: "hemmelig", t, midi: 69.123456, clarity: 0.987654, rms: 0.123456 });

describe("FrameBuffer", () => {
  it("deler opp etter et brudd, så ingen pakke blir for stor for reléet", () => {
    const b = new FrameBuffer();
    for (let i = 0; i < 400; i++) b.push(frame(123_456_789.123 + i * 20));
    const packets = b.take();
    expect(packets.flat()).toHaveLength(MAX_BUFFER);
    expect(packets.flat().at(-1)!.t).toBeCloseTo(123_456_789.1 + 399 * 20, 1); // de nyeste beholdes
    for (const frames of packets) {
      expect(frames.length).toBeLessThanOrEqual(MAX_PER_PACKET);
      expect(JSON.stringify({ type: "frames", frames }).length).toBeLessThan(MAX_MESSAGE_BYTES);
    }
    expect(b.take()).toEqual([]);
  });
  it("beholder stillhet som null", () => {
    const b = new FrameBuffer();
    b.push({ ...frame(1), midi: null });
    expect(b.take()[0]![0]).toEqual({ playerId: "", t: 1, midi: null, clarity: 0.988, rms: 0.1235 });
  });
});

describe("lydprøven", () => {
  it("krever en tone som varer, ikke bare et smell", () => {
    const v = new VoiceCheck(5);
    expect([true, false, true, false].some((x) => v.push(x))).toBe(false);
    expect([1, 2, 3, 4, 5].map(() => v.push(true)).at(-1)).toBe(true);
  });
  it("nivået er 0 ved stillhet og aldri over 1", () => {
    expect(levelOf(0)).toBe(0);
    expect(levelOf(1)).toBe(1);
    expect(levelOf(0.1)).toBeGreaterThan(0.4);
  });
});

describe("tekst", () => {
  it("fyller inn og lar ukjente stå", () => {
    expect(fill("Hei {navn} {x}", { navn: "Per" })).toBe("Hei Per {x}");
  });
  it("kjenner igjen telefonen, også iPad som later som den er en Mac", () => {
    expect(platform("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)", 5)).toBe("iphone");
    expect(platform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("iphone");
    expect(platform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 0)).toBe("annet");
    expect(platform("Mozilla/5.0 (Linux; Android 16)", 5)).toBe("android");
  });
  it("har tekst for hver avvisning reléet kan gi", () => {
    for (const c of ["roomNotFound", "roomFull", "roomClosed", "wrongVersion", "kicked", "tooMuchTraffic"] as const)
      expect(guide.mobil.avvist[c]).not.toBe("");
  });
});
