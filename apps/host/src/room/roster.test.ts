import type { ClientMessage, HostToRelay, ServerMessage } from "@psalmstar/protocol";
import { PROTOCOL_VERSION } from "@psalmstar/protocol";
import { beforeEach, describe, expect, it } from "vitest";
import { cleanFrames, cleanName, FORGET_MS, PHONE_LATENCY_MS, Roster } from "./roster";

let sent: HostToRelay[];
let t: number;
let r: Roster;
let n = 0;

const join = (conn: string, name: string, avatar = "stjerne", rejoin: { playerId: string; key: string } | null = null) =>
  r.handle({
    type: "fromPlayer",
    conn,
    msg: { type: "join", protocolVersion: PROTOCOL_VERSION, name, color: "", avatar, rejoin },
  });
const to = (conn: string): ServerMessage[] =>
  sent.flatMap((m) => (m.type === "toPlayer" && m.conn === conn ? [m.msg] : []));
const lastScreen = (conn: string) => to(conn).filter((m) => m.type === "state").at(-1);
const welcome = (conn: string) => {
  const w = to(conn).filter((m) => m.type === "welcome").at(-1);
  if (w?.type !== "welcome") throw new Error("ingen welcome");
  return w;
};

beforeEach(() => {
  sent = [];
  t = 1000;
  n = 0;
  r = new Roster({ send: (m) => sent.push(m), now: () => t, randomId: () => `id${++n}`, fallbackName: (i) => `Sanger ${i}` });
});

describe("bli med", () => {
  it("gir plass, vindu, nøkkel og skjerm", () => {
    join("c1", "Ingrid", "fisk");
    expect(welcome("c1").player).toMatchObject({ name: "Ingrid", avatar: "fisk", source: { kind: "phone" }, connected: true });
    expect(lastScreen("c1")).toEqual({ type: "state", screen: { screen: "lobby" } });
  });
  it("gir et ledig vindu når ønsket er tatt, og reservenavn når navnet er tomt", () => {
    join("c1", "A");
    join("c2", "  ");
    expect(welcome("c2").player).toMatchObject({ avatar: "fisk", name: "Sanger 2" });
  });
  it("samme mobil som sender Join to ganger, får én plass", () => {
    join("c1", "A");
    join("c1", "A");
    expect(r.players).toHaveLength(1);
  });
});

describe("ønsker", () => {
  const songs = [
    { id: "a", title: "A", known: true },
    { id: "b", title: "B", known: false },
  ];
  const wish = (conn: string, songId: string | null) => r.handle({ type: "fromPlayer", conn, msg: { type: "wish", songId } });
  beforeEach(() => {
    r = new Roster({ send: (m) => sent.push(m), now: () => t, randomId: () => `id${++n}`, songs });
  });
  it("gir mobilen sanglista, og ett ønske om gangen", () => {
    join("c1", "A");
    expect(to("c1")).toContainEqual({ type: "songs", songs });
    wish("c1", "a");
    wish("c1", "b");
    expect(r.players[0]!.wish).toBe("b");
    expect(to("c1").at(-1)).toEqual({ type: "wished", songId: "b" });
    wish("c1", null);
    expect(r.players[0]!.wish).toBeNull();
  });
  it("tar ikke imot ukjente sanger, eller ønsker fra noen uten plass", () => {
    join("c1", "A");
    wish("c1", "<b>finnes ikke</b>");
    wish("c9", "a");
    expect(r.players[0]!.wish).toBeNull();
  });
  it("ønsket er oppfylt når sangen er sunget, og huskes ellers over omlasting", () => {
    join("c1", "A");
    join("c2", "B");
    wish("c1", "a");
    wish("c2", "b");
    r.fulfil("a");
    expect(to("c1").at(-1)).toEqual({ type: "wished", songId: null });
    const next = new Roster({ send: () => {}, songs });
    next.restore(r.save());
    expect(next.players.map((p) => p.wish)).toEqual([null, "b"]);
  });
});

describe("mange sangere", () => {
  it("alle beholder vinduet sitt når flere enn fire synger", () => {
    for (let i = 0; i < 6; i++) join(`c${i}`, `S${i}`);
    const before = r.players.map((p) => p.player.avatar);
    const ids = r.players.map((p) => p.player.id);
    expect(r.prepareSingers(ids, 12).map((p) => p.avatar)).toEqual(before);
    expect(r.prepareSingers(ids)).toHaveLength(4);
  });
});

describe("forsinkelse", () => {
  it("starter med standardverdien, og husker det som ble målt også etter ny tilkobling", () => {
    join("c1", "A");
    const w = welcome("c1");
    expect(w.player.latencyMs).toBe(PHONE_LATENCY_MS);
    r.setLatency(w.player.id, 170);
    join("c2", "A", "stjerne", { playerId: w.player.id, key: w.rejoinKey });
    expect(welcome("c2").player.latencyMs).toBe(170);
  });
});

describe("ny tilkobling", () => {
  it("gir plassen og skjermen tilbake med riktig nøkkel", () => {
    join("c1", "Ingrid");
    const { player, rejoinKey } = welcome("c1");
    r.setScreen(player.id, { screen: "singing", songTitle: "X", singAlong: false, cue: null, message: null });
    r.handle({ type: "playerDisconnected", conn: "c1" });
    expect(r.players[0]!.player.connected).toBe(false);
    join("c9", "Ingrid", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(r.players).toHaveLength(1);
    expect(r.players[0]!.player).toMatchObject({ id: player.id, connected: true });
    expect(lastScreen("c9")).toMatchObject({ type: "state", screen: { screen: "singing" } });
  });
  it("feil nøkkel gir en ny plass, ikke den gamle", () => {
    join("c1", "Ingrid");
    const id = welcome("c1").player.id;
    join("c2", "Tyv", "stjerne", { playerId: id, key: "gjett" });
    expect(r.players).toHaveLength(2);
    expect(welcome("c2").player.id).not.toBe(id);
  });
  it("overtar en gammel tilkobling som ikke er meldt borte, og ser bort fra den etterpå", () => {
    join("c1", "Ingrid");
    const { player, rejoinKey } = welcome("c1");
    join("c2", "Ingrid", "stjerne", { playerId: player.id, key: rejoinKey });
    r.handle({ type: "playerDisconnected", conn: "c1" }); // den døde meldes borte sent
    expect(r.players[0]!.player.connected).toBe(true);
  });
  it("tåler at storskjermen lastes på nytt", () => {
    join("c1", "Ingrid");
    const { player, rejoinKey } = welcome("c1");
    const json = r.save();
    r = new Roster({ send: (m) => sent.push(m), now: () => t });
    r.restore(json);
    expect(r.players[0]!.player.connected).toBe(false);
    r.handle({ type: "ready", code: "ABCD", conns: ["c1"] });
    join("c1", "Ingrid", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(r.players).toHaveLength(1);
    expect(r.players[0]!.player).toMatchObject({ id: player.id, connected: true });
  });
  it("skjuler den som har vært borte lenge, men ikke midt i en runde", () => {
    join("c1", "A");
    join("c2", "B");
    r.prepareSingers([r.players[0]!.player.id]);
    r.handle({ type: "ready", code: "ABCD", conns: [] });
    t += FORGET_MS + 1;
    expect(r.visible.map((p) => p.player.name)).toEqual(["A"]);
    r.allToLobby();
    expect(r.visible).toEqual([]);
  });
  it("en mobil som har ligget låst i lomma lenge, får tilbake plassen sin", () => {
    join("c1", "A");
    const { player, rejoinKey } = welcome("c1");
    r.handle({ type: "playerDisconnected", conn: "c1" });
    t += 20 * FORGET_MS;
    join("c2", "B"); // tar det ledige feltet i rosevinduet
    join("c3", "A", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(welcome("c3").player.id).toBe(player.id);
    expect(new Set(r.visible.map((p) => p.petal)).size).toBe(2);
  });
  it("nytt rom: nøkkelen gjelder fortsatt, til kvelden er slutt", () => {
    join("c1", "A");
    const { player, rejoinKey } = welcome("c1");
    r.disconnectAll();
    expect(r.visible[0]!.player.connected).toBe(false);
    join("c2", "A", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(r.players.map((p) => p.player.id)).toEqual([player.id]);
    r.disconnectAll();
    r.forgetGone();
    expect(r.players).toEqual([]);
  });
});

describe("sangere og frames", () => {
  it("gir hver sanger sitt eget vindu, og sier fra til den som må bytte", () => {
    for (let i = 0; i < 6; i++) join(`c${i}`, `N${i}`, "stjerne");
    sent = [];
    const ids = r.players.map((p) => p.player.id);
    const s = r.prepareSingers([ids[0]!, ids[4]!, ids[5]!]);
    expect(new Set(s.map((p) => p.avatar)).size).toBe(3);
    expect(s[0]!.avatar).toBe("stjerne");
    expect(to("c0")).toEqual([]);
    expect(to("c4")[0]).toMatchObject({ type: "welcome", player: { avatar: s[1]!.avatar } });
  });
  it("setter playerId selv og kaster frames uten plass", () => {
    const got: unknown[] = [];
    r.onFrames((f) => got.push(...f));
    const frames = [{ playerId: "noen andre", t: 5, midi: 60, clarity: 0.9, rms: 0.1 }];
    r.handle({ type: "fromPlayer", conn: "x", msg: { type: "frames", frames } });
    expect(got).toEqual([]);
    join("c1", "A");
    r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "frames", frames } });
    expect(got).toEqual([{ ...frames[0], playerId: r.players[0]!.player.id }]);
  });
  it("svarer på klokkesynk også før Join", () => {
    r.handle({ type: "fromPlayer", conn: "x", msg: { type: "ping", id: 7, clientSent: 3 } satisfies ClientMessage });
    expect(to("x")).toEqual([{ type: "pong", id: 7, clientSent: 3, hostTime: 1000 }]);
  });
  it("fjerner en mobil for godt", () => {
    join("c1", "A");
    const { player, rejoinKey } = welcome("c1");
    r.kick(player.id);
    expect(sent.at(-1)).toEqual({ type: "kick", conn: "c1" });
    join("c2", "A", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(r.players[0]!.player.id).not.toBe(player.id);
  });
});

describe("data fra nettet", () => {
  it("vasker navn", () => {
    expect(cleanName("  Per\u0000\n  Olav \u202e ")).toBe("Per Olav");
    expect(cleanName("x".repeat(50))).toHaveLength(14);
    expect(cleanName(5)).toBe("");
  });
  it("kaster ugyldige frames og klemmer verdier", () => {
    const ok = { playerId: "", t: 1, midi: 60, clarity: 2, rms: -1 };
    expect(cleanFrames([null, {}, { ...ok, t: "1" }, { ...ok, t: Infinity }, { ...ok, rms: NaN }], "p")).toEqual([]);
    expect(cleanFrames([ok, { ...ok, midi: "a" }], "p")).toEqual([
      { playerId: "p", t: 1, midi: 60, clarity: 1, rms: 0 },
      { playerId: "p", t: 1, midi: null, clarity: 1, rms: 0 },
    ]);
    expect(cleanFrames("nei", "p")).toEqual([]);
  });
});

it("quiz: bare første svar på sitatet som vises, teller", () => {
  const sent: HostToRelay[] = [];
  const r = new Roster({ send: (m) => sent.push(m), now: () => 0 });
  r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "join", protocolVersion: PROTOCOL_VERSION, name: "Ada", color: "", avatar: "fisk", rejoin: null } });
  const answer = (round: number, bible: boolean) => r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "answer", round, bible } });
  const chosen = () => (r.players[0]!.screen as { chosen?: boolean | null }).chosen;
  answer(1, true);
  expect(r.players[0]!.screen.screen).toBe("lobby");
  r.setScreen(r.players[0]!.player.id, { screen: "quiz", round: 2, chosen: null, bible: null });
  answer(1, true); // for sent ute, gjelder forrige sitat
  expect(chosen()).toBeNull();
  answer(2, false);
  answer(2, true);
  expect(chosen()).toBe(false);
});

it("avstemning: bare første stemme på et svar som finnes, teller", () => {
  const r = new Roster({ send: () => {}, now: () => 0 });
  r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "join", protocolVersion: PROTOCOL_VERSION, name: "Ada", color: "", avatar: "fisk", rejoin: null } });
  const vote = (id: string) => r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "vote", id } });
  const chosen = () => (r.players[0]!.screen as { chosen?: string | null }).chosen;
  vote("x");
  expect(r.players[0]!.screen.screen).toBe("lobby");
  r.setScreen(r.players[0]!.player.id, { screen: "vote", question: "?", options: [{ id: "x", label: "X" }, { id: "y", label: "Y" }], chosen: null });
  vote("z");
  expect(chosen()).toBeNull();
  vote("y");
  vote("x");
  expect(chosen()).toBe("y");
});
