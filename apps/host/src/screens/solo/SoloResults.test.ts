import type { LineRating, SongView } from "@psalmstar/protocol";
import { expect, it } from "vitest";
import { weakLines } from "./SoloResults";

const line = (...text: string[]) => ({ startMs: 0, endMs: 1, notes: text.map((x) => ({ startMs: 0, endMs: 1, midi: 60, kind: "normal" as const, text: x })) });
const song: SongView = { id: "a", title: "A", artist: "", durationMs: 1, theme: "", tracks: [[line("En"), line("Stjer", "ne", "~", "ne ", "to"), line("Tre"), line("Fire"), line("Fem")]] };

it("viser de tre svakeste linjene i sangens rekkefølge", () => {
  const ratings = new Map<number, LineRating>([[0, "ok"], [1, "ok"], [2, "perfect"], [3, "poor"], [4, "poor"]]);
  expect(weakLines(song, { trackIndex: 0, ratings })).toEqual(["En", "Fire", "Fem"]);
  expect(weakLines(song, { trackIndex: 0, ratings: new Map([0, 2, 3, 4].map((i) => [i, "good"])) })).toEqual(["Stjernene to"]);
});
