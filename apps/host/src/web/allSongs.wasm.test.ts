// Alle sangene gjennom den ekte poengmotoren, hele og korte, i alle spillemåter med så mange som får være med.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameMode, HostEvent, PitchFrame } from "@psalmstar/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import type { ScoringEngine } from "../feed/webFeed";
import { maxSingers, minPlayers, MODES } from "../screens/songs/singers";
import { medley, shorten, singableLines, surprise } from "./medley";
import { challengeOf } from "./party";
import { webSongs, type WebSong } from "./songs";

const PKG = resolve(__dirname, "../../../../crates/psalmstar-wasm/pkg");
const WASM = resolve(PKG, "psalmstar_wasm_bg.wasm");

interface Wasm {
  WasmSession: new (song: string, meta: string, config: string) => ScoringEngine;
  fakeFramesJson(song: string, part: number, player: string, accuracy: number, lateMs: number, seed: number): string;
  initSync(m: { module: BufferSource }): unknown;
}

describe.skipIf(!existsSync(WASM))("alle sangene", () => {
  let w: Wasm;
  beforeAll(async () => {
    w = (await import(/* @vite-ignore */ resolve(PKG, "psalmstar_wasm.js"))) as Wasm;
    w.initSync({ module: readFileSync(WASM) });
  });

  const start = (song: WebSong, mode: GameMode, n: number, seed: number, partyTeams = false) => {
    const lanes = Array.from({ length: n }, (_, i) => ({
      player: { id: `p${i}`, name: "x", color: "#fff", avatar: "fisk", source: { kind: "phone" }, latencyMs: 0, connected: true },
      trackIndex: mode === "singAlong" || mode === "passTheMic" || mode === "party" ? 0 : i % song.summary.parts.length,
    }));
    return new w.WasmSession(song.txt, song.metaJson, JSON.stringify({ lanes, difficulty: "medium", mode, followLatency: true, seed, partyTeams }));
  };
  const loaded = (e: ScoringEngine) => JSON.parse(e.songLoadedJson()) as Extract<HostEvent, { type: "songLoaded" }>;

  it("starter i alle spillemåter, og alle i stafetten får en tur", () => {
    for (const whole of webSongs())
      for (const song of new Set([whole, shorten(whole)]))
        for (const mode of MODES)
          for (const n of new Set([minPlayers(mode), maxSingers(mode)])) {
            const e = start(song, mode, n, 7);
            const { legs, song: view } = loaded(e);
            expect(view.durationMs).toBeGreaterThan(0);
            if (mode === "passTheMic") {
              // Klarskjermen teller linjene selv, og må komme til det samme som motoren.
              const turns = Math.min(n, singableLines(song.txt));
              expect(new Set(legs.map((l) => l.playerId)).size, `${song.summary.id} ${n}`).toBe(turns);
              const done = (JSON.parse(e.finish()) as HostEvent[]).at(-1)!;
              expect(done.type === "finished" && done.results.length, `${song.summary.id} ${n}`).toBe(turns);
            }
            e.free!();
          }
  });

  it("trekker utfordringer til alle sangene, med en tekst til hver", () => {
    const songs = webSongs();
    const mix = medley(songs.slice(0, 4), true, "x");
    for (const whole of [...songs, mix])
      for (const song of new Set(whole === mix ? [mix] : [whole, shorten(whole)]))
        for (const [n, teams] of [[2, false], [4, false], [30, true]] as const) {
          const e = start(song, "party", n, 11, teams);
          const { party, song: view } = loaded(e);
          expect(party!.teams.flat()).toHaveLength(teams ? n : 0);
          let line = -1;
          for (const t of party!.turns) {
            expect(t.firstLine, song.summary.id).toBeGreaterThan(line);
            line = t.lastLine;
            expect(t.endMs).toBeGreaterThan(t.startMs);
            expect(challengeOf(t).navn).not.toBe("");
          }
          expect(line).toBeLessThan(view.tracks[0]!.length);
          e.free!();
        }
  });

  it("gir nesten full pott til en som synger rent, også i kort versjon og potpurri", () => {
    const songs = webSongs().filter((s) => !s.test);
    const mixes = Array.from({ length: 6 }, (_, i) => medley(surprise(songs, new Set()).map((id) => songs.find((s) => s.summary.id === id)!), i % 2 === 0, "x"));
    for (const song of [...songs, ...songs.map(shorten), ...mixes]) {
      const e = start(song, "duel", 1, 1);
      const frames = JSON.parse(w.fakeFramesJson(song.txt, 0, "p0", 1, 0, 1)) as PitchFrame[];
      // I biter, som fra en mobil.
      for (let t = 0, i = 0; i < frames.length; t += 1000) {
        const to = frames.findIndex((f, k) => k >= i && f.t > t + 1000);
        const end = to < 0 ? frames.length : to;
        e.pushFrames(JSON.stringify(frames.slice(i, end)));
        e.tick(t + 1000);
        i = end;
      }
      const done = (JSON.parse(e.finish()) as HostEvent[]).at(-1)!;
      expect(done.type === "finished" && done.results[0]!.score, song.summary.title).toBeGreaterThan(9000);
      e.free!();
    }
  }, 60_000);
});
