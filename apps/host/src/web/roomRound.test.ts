import { describe, expect, it } from "vitest";
import { qrSvg } from "../screens/lobby/Lobby";
import { pickSingers } from "../screens/songs/singers";
import { Roster } from "../room/roster";
import { latecomers, placesOf } from "./roomRound";

describe("runde med mobiler", () => {
  it("like poeng gir samme plass, og alene gir ingen plass", () => {
    const r = (playerId: string, score: number) => ({ playerId, score, title: "" });
    expect([...placesOf([r("a", 50), r("b", 90), r("c", 50), r("d", 10)]).values()]).toEqual([2, 1, 2, 4]);
    expect(placesOf([r("a", 50)]).get("a")).toBeNull();
  });
  it("velger de fire første når ingen er valgt, og aldri flere enn fire", () => {
    const here = ["a", "b", "c", "d", "e"];
    expect(pickSingers(here, null, new Map())).toEqual(["a", "b", "c", "d"]);
    expect(pickSingers(here, ["e", "b", "borte"], new Map())).toEqual(["b", "e"]);
    expect(pickSingers(here, here, new Map())).toHaveLength(4);
  });
  it("den som kommer til mens det synges, får vite at andre synger", () => {
    let n = 0;
    const roster = new Roster({ send: () => {}, randomId: () => `id${++n}` });
    for (const conn of ["a", "b"]) roster.handle({ type: "fromPlayer", conn, msg: { type: "join", protocolVersion: 7, name: conn, color: "", avatar: "", rejoin: null } });
    const [singer, late] = roster.players.map((p) => p.player.id);
    roster.setScreen(singer!, { screen: "singing", songTitle: "", singAlong: false, cue: null, message: null });
    expect(latecomers(roster.players, [singer!])).toEqual([late]);
    // Sangeren som faller ut og inn igjen, har fortsatt sin egen skjerm, og ingen andre får beskjeden to ganger.
    roster.setScreen(late!, { screen: "waiting", message: "" });
    expect(latecomers(roster.players, [singer!])).toEqual([]);
  });
  it("QR-koden har hvit kant på fire ruter", () => {
    const svg = qrSvg("https://psalmstar.sundaysuite.app/m/#KXBR");
    const xs = [...svg.matchAll(/M(\d+) (\d+)h1/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBe(4);
  });
});
