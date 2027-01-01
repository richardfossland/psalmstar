import type { PartyPlan, PartyTurn, Player } from "@psalmstar/protocol";
import { describe, expect, it } from "vitest";
import content from "../../../../content/party.nb.json";
import { restsAt, shownTurn, turnAt } from "../game/state";
import { addRound, addVote, NEW_EVENING, QUIZ_BONUS, standings } from "./evening";
import { ballotFor, partyCue } from "./party";

const turn = (kind: PartyTurn["kind"], startMs: number, parts: PartyTurn["parts"] = []): PartyTurn => ({
  kind, variant: 0, firstLine: 0, lastLine: 3, startMs, endMs: startMs + 20_000, noticeMs: Math.max(0, startMs - 4000), parts,
});
const part = (playerIds: string[], startMs: number, endMs: number) => ({ playerIds, startMs, endMs, firstLine: 0, lastLine: 0 });
const plan: PartyPlan = {
  turns: [turn("style", 3000), turn("swap", 24_000, [part(["a", "b"], 24_000, 33_000), part(["c", "d"], 34_000, 44_000)])],
  teams: [["a", "b"], ["c", "d"]],
};
const player = (id: string): Player => ({ id, name: id.toUpperCase(), color: "#fff", avatar: "fisk", source: { kind: "phone" }, latencyMs: 0, connected: true });
const abcd = ["a", "b", "c", "d"].map(player);

describe("party underveis", () => {
  it("varsler neste utfordring mens den forrige synges", () => {
    expect(shownTurn(plan, 0)!.kind).toBe("style");
    expect([shownTurn(plan, 21_000)!.kind, turnAt(plan, 21_000)!.kind]).toEqual(["swap", "style"]);
    expect(partyCue(plan, "a", 21_000)).toEqual({ cue: null, message: `Du er med Orgelpipene\n${content.snart}: Kirkebytte` });
  });
  it("sier fra til den som skal synge, og til den som står over", () => {
    expect([23_500, 25_000, 33_500, 40_000].map((t) => partyCue(plan, "a", t).cue)).toEqual(["ready", "sing", "rest", "rest"]);
    expect([23_500, 25_000, 33_500, 40_000].map((t) => partyCue(plan, "c", t).cue)).toEqual(["rest", "rest", "ready", "sing"]);
    // Ingen får beskjed om å tie før verset er ferdig.
    expect(["a", "c"].map((id) => partyCue(plan, id, 22_900).cue)).toEqual([null, null]);
    expect([10_000, 25_000, 40_000].map((t) => restsAt(plan, "c", t))).toEqual([false, true, false]);
    expect(restsAt(null, "c", 1)).toBe(false);
  });
});

describe("avstemningen", () => {
  it("lagene gir hverandre karakter, så størrelsen på laget ikke avgjør", () => {
    const uneven: PartyPlan = { ...plan, teams: [["a", "b", "c"], ["d"]] };
    const b = ballotFor(uneven, abcd, ["a", "b", "c", "d", "gjest"])!;
    expect([...b.options.keys()]).toEqual(["a", "b", "c", "d"]);
    expect(b.question("d")).toContain("Orgelpipene");
    expect(b.count(new Map([["a", "0"], ["b", "1"], ["c", "1"], ["d", "2"]])).ids).toEqual(["a", "b", "c"]);
    expect(b.count(new Map()).ids).toEqual([]);
  });
  it("ingen kan stemme på seg selv, og uten noe å velge mellom stemmer man ikke", () => {
    const alone: PartyPlan = { ...plan, teams: [] };
    const three = ballotFor(alone, abcd.slice(0, 3), ["a", "b", "c"])!;
    expect(three.options.get("a")!.map((o) => o.id)).toEqual(["b", "c"]);
    expect(three.count(new Map([["a", "b"], ["b", "c"], ["c", "b"]])).names).toEqual(["B"]);
    const two = ballotFor(alone, abcd.slice(0, 2), ["a", "b", "gjest"])!;
    expect([...two.options.keys()]).toEqual(["gjest"]);
    expect(ballotFor({ ...alone, turns: [plan.turns[1]!] }, abcd, ["a"])).toBeNull();
  });
  it("gir litt bonus på topplista", () => {
    const two = [player("a"), player("b")];
    const sung = addRound(NEW_EVENING, { songIds: ["s"], mode: "party", team: 0, together: null, players: two, results: two.map((p) => ({ playerId: p.id, score: 1000, title: "" })) });
    const e = addVote(addVote(sung, [player("a")]), two);
    expect(standings(e).map((s) => [s.id, s.points])).toEqual([["a", 1000 + 2 * QUIZ_BONUS], ["b", 1000 + QUIZ_BONUS]]);
    expect(e.teams).toEqual(NEW_EVENING.teams); // «Lag mot lag» har sin egen stilling
  });
});

describe("tekstene", () => {
  it("er korte nok til linja på storskjermen", () => {
    for (const all of Object.values(content.utfordringer))
      for (const { navn, tekst } of all) expect(navn.length * 1.35 + tekst.length, navn).toBeLessThanOrEqual(66);
  });
});
