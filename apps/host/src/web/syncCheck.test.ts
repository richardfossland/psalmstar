import type { HostToRelay } from "@psalmstar/protocol";
import { PROTOCOL_VERSION } from "@psalmstar/protocol";
import { describe, expect, it } from "vitest";
import { PHONE_LATENCY_MS, Roster } from "../room/roster";
import { applySync, speakerDelay } from "./syncCheck";

const join = (r: Roster, conn: string) =>
  r.handle({ type: "fromPlayer", conn, msg: { type: "join", protocolVersion: PROTOCOL_VERSION, name: conn, color: "", avatar: "fisk", rejoin: null } });

describe("lydsjekken på storskjermen", () => {
  it("høyttaleren er det den raskeste mobilen har for mye", () => {
    expect(speakerDelay(new Map([["a", 330], ["b", 290], ["c", null]]))).toBe(290 - PHONE_LATENCY_MS);
    expect(speakerDelay(new Map([["a", 50]]))).toBe(0);
    expect(speakerDelay(new Map([["a", null]]))).toBeNull();
  });

  it("gir hver mobil sin verdi, og et anslag til dem som ikke hørte eller kommer senere", () => {
    const sent: HostToRelay[] = [];
    let n = 0;
    const r = new Roster({ send: (m) => sent.push(m), now: () => 0, randomId: () => `id${++n}` });
    join(r, "c1");
    join(r, "c2");
    const [a, b] = r.players.map((p) => p.player.id) as [string, string];
    expect(applySync(r, new Map([[a, 300], [b, null]]))).toBe(220);
    join(r, "c3");
    expect(r.players.map((p) => p.player.latencyMs)).toEqual([300, 300, 300]);
    expect(r.players.map((p) => p.screen.screen)).toEqual(["lobby", "waiting", "lobby"]);
  });

  it("endrer ingenting når ingen hørte", () => {
    const r = new Roster({ send: () => {}, now: () => 0, randomId: () => "x" });
    join(r, "c1");
    expect(applySync(r, new Map([["x", null]]))).toBeNull();
    expect(r.players[0]!.player.latencyMs).toBe(PHONE_LATENCY_MS);
  });
});
