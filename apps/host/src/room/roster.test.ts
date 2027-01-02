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
    r.setScreen(r.players[0]!.player.id, { screen: "listening" });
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

describe("frames fra mobilen", () => {
  const packet = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: "", t: i, midi: 60, clarity: 1, rms: 0.1 }));
  const frames = (n: number) => r.handle({ type: "fromPlayer", conn: "c1", msg: { type: "frames", frames: packet(n) } });
  let got: number;
  beforeEach(() => {
    got = 0;
    r.onFrames((f) => (got += f.length));
    join("c1", "A");
  });
  const sing = () => r.setScreen(r.players[0]!.player.id, { screen: "singing", songTitle: "X", singAlong: false, cue: null, message: null });

  it("slippes bare inn mens spilleren synger eller blir lyttet til", () => {
    frames(5);
    r.setScreen(r.players[0]!.player.id, { screen: "result", score: 1, title: "", place: null });
    frames(5);
    expect(got).toBe(0);
    sing();
    frames(5);
    r.setScreen(r.players[0]!.player.id, { screen: "listening" });
    frames(5);
    expect(got).toBe(10);
  });
  it("en ærlig mobil mister aldri noe, heller ikke etter et rykk på ti sekunder", () => {
    sing();
    for (let i = 0; i < 600; i++) {
      t += 100;
      frames(5);
    }
    t += 10_000;
    for (let i = 0; i < 5; i++) frames(100);
    expect(got).toBe(3500);
  });
  it("en flom kappes til 150 i sekundet etter bøtta", () => {
    sing();
    for (let i = 0; i < 100; i++) frames(100);
    expect(got).toBe(600);
    for (let i = 0; i < 100; i++) {
      t += 100;
      frames(100);
    }
    expect(got).toBe(600 + 1500);
  });
});

describe("navn", () => {
  const names = () => r.players.map((p) => p.player.name);
  it("uten et eneste synlig tegn gir reservenavnet", () => {
    for (const invisible of ["\u3164", "\u2800\u2800", "\u0301\u0301", "\u115F\uFFA0\u200D", "\u034F\uFE0F"])
      expect(cleanName(invisible)).toBe("");
    join("c1", "\u3164\u2800");
    expect(names()).toEqual(["Sanger 1"]);
  });
  it("har høyst to merker per bokstav", () => {
    expect(cleanName("a\u0300\u0301\u0302\u0303\u0304\u0305b")).toBe("à\u0301\u0302b");
  });
  it("holder sammensatte emoji hele, og teller dem som ett tegn", () => {
    const family = "👨\u200D👩\u200D👧\u200D👦";
    expect(cleanName(family)).toBe(family);
    expect(cleanName("🏳️\u200D🌈 👩🏽\u200D🎤")).toBe("🏳️\u200D🌈 👩🏽\u200D🎤");
    expect(cleanName("🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}")).toHaveLength(14);
    expect(cleanName(family.repeat(20))).toBe(family.repeat(14));
    expect(cleanName("Per\u200DOla")).toBe("Per Ola");
    expect(cleanName(Array(30).fill("👨").join("\u200D"))).toBe("");
  });
  it("to like navn får nummer, og beholder det etter ny tilkobling", () => {
    join("c1", "Ola");
    join("c2", "ola");
    join("c3", "Ola");
    expect(names()).toEqual(["Ola", "ola 2", "Ola 3"]);
    const first = welcome("c1");
    const second = welcome("c2");
    r.handle({ type: "playerDisconnected", conn: "c1" });
    r.handle({ type: "playerDisconnected", conn: "c2" });
    join("c5", "ola", "stjerne", { playerId: second.player.id, key: second.rejoinKey });
    join("c4", "Ola", "stjerne", { playerId: first.player.id, key: first.rejoinKey });
    expect(names()).toEqual(["Ola", "ola 2", "Ola 3"]);
  });
  it("navnet til en som nettopp falt ut, holdes av", () => {
    join("c1", "Ola");
    const { player, rejoinKey } = welcome("c1");
    r.handle({ type: "playerDisconnected", conn: "c1" });
    join("c2", "Ola");
    join("c3", "Ola", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(names()).toEqual(["Ola", "Ola 2"]);
  });
  it("nummeret får plass innenfor lengden", () => {
    join("c1", "x".repeat(14));
    join("c2", "x".repeat(14));
    expect(names()[1]).toBe(`${"x".repeat(12)} 2`);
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

describe("blunk i nettet", () => {
  it("den som nettopp falt ut, regnes fortsatt som med", () => {
    join("c1", "A");
    join("c2", "B");
    r.handle({ type: "playerDisconnected", conn: "c2" });
    t += 19_000;
    expect(r.present.map((p) => p.player.name)).toEqual(["A", "B"]);
    t += 2_000;
    expect(r.present.map((p) => p.player.name)).toEqual(["A"]);
  });
});

describe("sanglista", () => {
  const songs = [{ id: "a", title: "A", known: true }];
  const lists = (conn: string) => to(conn).filter((m) => m.type === "songs").length;
  beforeEach(() => {
    r = new Roster({ send: (m) => sent.push(m), now: () => t, randomId: () => `id${++n}`, songs });
  });
  it("sendes bare ved første Join på en tilkobling", () => {
    join("c1", "A");
    join("c1", "A");
    join("c1", "B");
    expect(lists("c1")).toBe(1);
    const { player, rejoinKey } = welcome("c1");
    r.handle({ type: "playerDisconnected", conn: "c1" });
    join("c2", "A", "stjerne", { playerId: player.id, key: rejoinKey });
    expect(lists("c2")).toBe(1);
  });
});
