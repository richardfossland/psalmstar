import type { PitchFrame } from "@psalmstar/protocol";
import { describe, expect, it } from "vitest";
import type { StartRequest } from "../api";
import { startErrorText } from "./backend";
import { buildLanes, createFramePump, micDevices, roundConfigJson, toSongTime } from "./roundSetup";
import { buildSongs, parseHeader, practiceSong, webSongs, withSound } from "./songs";

const req: StartRequest = {
  songDir: "duett-test",
  difficulty: "medium",
  mode: "duel",
  players: [
    { id: "a", name: "Ada", color: "#d4a017", avatar: "orgel", trackIndex: 0, latencyMs: 0, input: { kind: "host", deviceId: "default", channel: 1 } },
    { id: "b", name: "Bo", color: "#2563eb", avatar: "due", trackIndex: 1, latencyMs: 0, input: { kind: "fake", accuracy: 1, octaveShift: 0 } },
    { id: "c", name: "Cy", color: "#be123c", avatar: "due", trackIndex: 0, latencyMs: 0, input: { kind: "host", deviceId: "default", channel: 1 } },
  ],
};

describe("web-sanger", () => {
  it("salmene har orgel, piano og band, og testsangene bare sin egen lyd", () => {
    const songs = webSongs();
    const flokk = songs.find((s) => s.summary.id === "den-store-hvite-flokk")!;
    expect(withSound(flokk, "orgel").audioUrl).toBe(flokk.audioUrl);
    expect(withSound(flokk, "piano").audioUrl).toMatch(/piano\.mp3/);
    expect(withSound(flokk, "band").audioUrl).toMatch(/band\.mp3/);
    const duet = songs.find((s) => s.summary.parts.length === 2)!;
    expect(withSound(duet, "band").audioUrl).toBe(duet.audioUrl);
  });
  it("finner norske salmer først, så engelske og så testsangene, med duetten som duett", () => {
    const songs = webSongs();
    const ids = songs.map((s) => s.summary.id);
    const flokk = songs.find((s) => s.summary.id === "den-store-hvite-flokk")!;
    expect(flokk.summary).toMatchObject({ title: "Den store, hvite flokk", parts: [""] });
    expect(ids.indexOf("naermere-deg-min-gud")).toBeLessThan(ids.indexOf("amazing-grace"));
    expect(flokk.audioUrl).toMatch(/audio\.mp3/);
    expect(songs.slice(-3).map((s) => s.summary.id).sort()).toEqual(["blandet-test", "duett-test", "skala-test"]);
    const duet = songs.find((s) => s.summary.id === "duett-test")!;
    expect(duet.summary.title).toBe("Duetten");
    expect(duet.summary.parts).toEqual(["Første", "Andre"]);
    expect(duet.audioUrl).toMatch(/audio\.wav/);
    expect(songs.find((s) => s.summary.id === "skala-test")!.summary.parts).toEqual([""]);
  });

  it("har prøvelinja i bygget, men ikke i sangvalget", () => {
    expect(practiceSong()?.audioUrl).toMatch(/audio\.wav/);
  });

  it("hopper over sanger uten lydfil eller psalmstar.json", () => {
    const txt = "#TITLE:X\n#MP3:a.mp3\n: 0 1 60 la\nE";
    expect(buildSongs({ "/s/x/song.txt": txt }, {}, { "/s/x/a.mp3": "u" })).toEqual([]);
    expect(buildSongs({ "/s/x/song.txt": txt }, { "/s/x/psalmstar.json": "{}" }, {})).toEqual([]);
    expect(buildSongs({ "/s/x/song.txt": txt }, { "/s/x/psalmstar.json": "{}" }, { "/s/x/a.mp3": "u" })[0]!.summary.id).toBe("x");
  });

  it("leser UltraStar-hodet", () => {
    const h = parseHeader("#TITLE: Deilig er jorden \r\n#ARTIST:B. S. Ingemann\n: 0 1 60 x");
    expect(h.get("TITLE")).toBe("Deilig er jorden");
    expect(h.get("ARTIST")).toBe("B. S. Ingemann");
  });
});

describe("web-runde", () => {
  it("lager baner som Tauri, med falsk sanger merket som egen enhet", () => {
    const lanes = buildLanes(req);
    expect(lanes.map((l) => [l.player.id, l.trackIndex])).toEqual([["a", 0], ["b", 1], ["c", 0]]);
    expect(lanes[1]!.player.source).toEqual({ kind: "host", device: "falsk-sanger", channel: 0 });
    expect(JSON.parse(roundConfigJson(req))).toMatchObject({ difficulty: "medium", mode: "duel", followLatency: true });
  });

  it("regner frames fra mobil om til sangtid og kaster dem fra før sangen", () => {
    const f = (t: number): PitchFrame => ({ playerId: "b", t, midi: 60, clarity: 1, rms: 0.2 });
    const clock = { songMsAtPerf: (p: number) => p - 1000 };
    expect(toSongTime([f(900), f(1000), f(1500)], clock).map((x) => x.t)).toEqual([0, 500]);
    expect(toSongTime([f(1500)], { songMsAtPerf: () => null })).toEqual([]);
  });

  it("åpner hver mikrofon én gang selv om flere spillere deler den", () => {
    expect(micDevices(req)).toEqual(["default"]);
  });

  it("slipper falske frames i takt med klokka, hver bare én gang", () => {
    const f = (t: number): PitchFrame => ({ playerId: "b", t, midi: 60, clarity: 1, rms: 0.2 });
    const pump = createFramePump([f(30), f(10), f(20)]);
    expect(pump.due(5)).toEqual([]);
    expect(pump.due(20).map((x) => x.t)).toEqual([10, 20]);
    expect(pump.due(20)).toEqual([]);
    expect(pump.due(1000).map((x) => x.t)).toEqual([30]);
  });
});

describe("feilmeldinger", () => {
  it("gir norsk tekst når mikrofonen nektes eller mangler", () => {
    expect(startErrorText(new DOMException("Permission denied", "NotAllowedError"))).toMatch(/tillatelse/);
    expect(startErrorText(new DOMException("x", "NotFoundError"))).toMatch(/Fant ingen mikrofon/);
    expect(startErrorText(new Error("boom"))).toMatch(/boom/);
  });
});

