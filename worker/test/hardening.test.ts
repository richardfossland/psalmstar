import { SELF, env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { MAX_PLAYERS_PER_ROOM, PROTOCOL_VERSION, type ClientMessage, type RelayToHost, type RoomCreated, type ServerMessage } from "@psalmstar/protocol";
import worker from "../src/index";

// Samme hjelpere som i relay.test.ts, kortere her.
class Sock {
  readonly msgs: unknown[] = [];
  closed: { code: number } | null = null;
  constructor(readonly ws: WebSocket) {
    ws.accept();
    ws.addEventListener("message", (e) => {
      this.msgs.push(e.data === "pong" ? "pong" : JSON.parse(e.data as string));
    });
    ws.addEventListener("close", (e) => {
      this.closed = { code: e.code };
    });
  }
  async until(pred: () => boolean, what: string) {
    const end = Date.now() + 3000;
    while (!pred()) {
      if (Date.now() > end) throw new Error(`Tidsavbrudd: ${what}. Fikk ${JSON.stringify(this.msgs)}`);
      await sleep(10);
    }
  }
  has(pred: (m: any) => boolean) {
    return this.msgs.some(pred);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hostHeaders = (t: string) => ({ "Sec-WebSocket-Protocol": `psalmstar, token.${t}` });

async function createRoom(headers: Record<string, string> = {}): Promise<RoomCreated> {
  const res = await SELF.fetch("https://t/api/rooms", { method: "POST", headers });
  expect(res.status).toBe(201);
  return res.json();
}
async function openHost(r: RoomCreated) {
  const res = await SELF.fetch(`https://t/api/rooms/${r.code}/host`, { headers: { Upgrade: "websocket", ...hostHeaders(r.hostToken) } });
  expect(res.status).toBe(101);
  return new Sock(res.webSocket!);
}
async function openPlayer(code: string) {
  const res = await SELF.fetch(`https://t/api/rooms/${code}/play`, { headers: { Upgrade: "websocket" } });
  expect(res.status).toBe(101);
  return new Sock(res.webSocket!);
}
const join: ClientMessage = { type: "join", protocolVersion: PROTOCOL_VERSION, name: "Ola", color: "#fff", avatar: "a", rejoin: null };

describe("Origin", () => {
  it("avviser fremmed Origin på POST, vert og mobil", async () => {
    const evil = { Origin: "https://evil.example" };
    expect((await SELF.fetch("https://t/api/rooms", { method: "POST", headers: evil })).status).toBe(403);
    const r = await createRoom();
    const up = { Upgrade: "websocket", ...evil };
    expect((await SELF.fetch(`https://t/api/rooms/${r.code}/play`, { headers: up })).status).toBe(403);
    expect((await SELF.fetch(`https://t/api/rooms/${r.code}/host`, { headers: { ...up, ...hostHeaders(r.hostToken) } })).status).toBe(403);
    expect((await SELF.fetch("https://t/api/rooms", { method: "POST", headers: { Origin: "not a url" } })).status).toBe(403);
  });

  it("godtar samme opprinnelse, localhost og manglende Origin", async () => {
    await createRoom({ Origin: "https://t" });
    await createRoom({ Origin: "http://localhost:5173" });
    await createRoom({ Origin: "http://127.0.0.1:8787" });
    await createRoom();
  });
});

describe("er rommet mitt der fortsatt?", () => {
  const ask = async (code: string, token?: string) =>
    (await SELF.fetch(`https://t/api/rooms/${code}/host`, token ? { headers: { Authorization: `Bearer ${token}` } } : {})).status;
  it("svarer ja bare til verten i et åpent rom, og røper ikke om andre rom finnes", async () => {
    const r = await createRoom();
    expect(await ask(r.code, r.hostToken)).toBe(204);
    expect(await ask(r.code, "feil")).toBe(403);
    expect(await ask(r.code === "ZZZZ" ? "YYYY" : "ZZZZ", "feil")).toBe(403);
    expect(await ask(r.code)).toBe(426);
    const host = await openHost(r);
    host.ws.send(JSON.stringify({ type: "close" }));
    await host.until(() => host.closed !== null, "stengt");
    expect(await ask(r.code, r.hostToken)).toBe(403);
  });
});

describe("ratebegrensning", () => {
  const fake = (success: boolean, seen: string[] = []): RateLimit => ({
    limit: async ({ key }) => {
      seen.push(key);
      return { success };
    },
  });

  it("gir 429 på POST /api/rooms når grensen er nådd, med IP som nøkkel", async () => {
    const seen: string[] = [];
    const req = new Request("https://t/api/rooms", { method: "POST", headers: { "CF-Connecting-IP": "203.0.113.7" } });
    const res = await worker.fetch(req, { ...env, RL_ROOMS: fake(false, seen) });
    expect(res.status).toBe(429);
    expect(seen).toEqual(["203.0.113.7"]);
    const ok = await worker.fetch(new Request("https://t/api/rooms", { method: "POST" }), { ...env, RL_ROOMS: fake(true) });
    expect(ok.status).toBe(201);
  });

  it("avviser mobil med tooMuchTraffic når join-grensen er nådd", async () => {
    const r = await createRoom();
    const req = new Request(`https://t/api/rooms/${r.code}/play`, { headers: { Upgrade: "websocket" } });
    const res = await worker.fetch(req, { ...env, RL_JOIN: fake(false) });
    expect(res.status).toBe(101);
    const phone = new Sock(res.webSocket!);
    await phone.until(() => phone.has((m) => m.type === "rejected" && m.code === "tooMuchTraffic"), "tooMuchTraffic");
    // Vert påvirkes ikke av join-grensen
    const host = new Request(`https://t/api/rooms/${r.code}/host`, { headers: { Upgrade: "websocket", ...hostHeaders(r.hostToken) } });
    expect((await worker.fetch(host, { ...env, RL_JOIN: fake(false) })).status).toBe(101);
  });

  it("er av når bindingen mangler", async () => {
    const res = await worker.fetch(new Request("https://t/api/rooms", { method: "POST" }), { ...env, RL_ROOMS: undefined });
    expect(res.status).toBe(201);
  });
});

describe("keepalive og døde tilkoblinger", () => {
  it("svarer pong på ren tekst «ping»", async () => {
    const r = await createRoom();
    const phone = await openPlayer(r.code);
    phone.ws.send("ping");
    await phone.until(() => phone.has((m) => m === "pong"), "pong");
  });

  it("døde mobiler teller ikke mot maks, og verten får beskjed", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const dead: Sock[] = [];
    for (let i = 0; i < MAX_PLAYERS_PER_ROOM; i++) dead.push(await openPlayer(r.code));
    const full = await openPlayer(r.code);
    await full.until(() => full.has((m) => m.code === "roomFull"), "roomFull");

    await sleep(1300); // lenger enn 1000 ms uten et ord
    const fresh = await openPlayer(r.code);
    await fresh.until(() => fresh.has((m) => m.type === "hostStatus"), "ny mobil slapp inn");
    expect(fresh.has((m) => m.type === "rejected")).toBe(false);
    await host.until(() => host.msgs.filter((m: any) => m.type === "playerDisconnected").length === MAX_PLAYERS_PER_ROOM, "alle borte");
    await dead[0]!.until(() => dead[0]!.closed !== null, "død mobil lukket");
    expect(dead[0]!.closed!.code).toBe(1001);
  });

  it("mobil som sender ping holder seg i live", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const alive = await openPlayer(r.code);
    for (let i = 0; i < 8; i++) {
      alive.ws.send("ping");
      await sleep(200);
    }
    await openPlayer(r.code); // utløser opprydding
    expect(alive.closed).toBeNull();
    expect(host.has((m: RelayToHost) => m.type === "playerDisconnected")).toBe(false);
  });

  it("vert som har gått stille regnes som borte når en mobil kobler til", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const phone = await openPlayer(r.code);
    await phone.until(() => phone.has((m) => m.type === "hostStatus" && m.connected), "host til stede");
    // Mobilen holder seg i live med «ping»; verten sier ingenting.
    for (let i = 0; i < 7; i++) {
      phone.ws.send("ping");
      await sleep(200);
    }
    await openPlayer(r.code);
    await phone.until(() => phone.has((m) => m.type === "hostStatus" && !m.connected), "hostStatus false");
    await host.until(() => host.closed !== null, "vert lukket");
  });
});

describe("fullt rom", () => {
  /** Holder dem i live med «ping» i så lenge. */
  const pingFor = async (socks: Sock[], ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) for (const s of socks) s.ws.send("ping");
  };
  /** Fyller rommet. På en treg maskin tar det over ett sekund, så de som alt er inne (`alive`), pinger underveis og blir ikke ryddet som døde. */
  const fill = async (code: string, alive: Sock[] = []) => {
    const socks: Sock[] = [];
    for (let i = 0; i < MAX_PLAYERS_PER_ROOM; i++) {
      for (const s of [...alive, ...socks]) s.ws.send("ping");
      socks.push(await openPlayer(code));
    }
    return socks;
  };

  it("tause tilkoblinger som bare pinger, må vike for en ny mobil", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const silent = await fill(r.code, [host]);
    await pingFor([host, ...silent], 800); // en taus vert regnes som borte
    const fresh = await openPlayer(r.code);
    await fresh.until(() => fresh.msgs.length > 0, "svar");
    expect(fresh.has((m) => m.type === "rejected")).toBe(false);
    await silent[0]!.until(() => silent[0]!.closed !== null, "eldste lukket");
    expect(silent.filter((s) => s.closed !== null)).toHaveLength(1);
    await host.until(() => host.has((m: RelayToHost) => m.type === "playerDisconnected"), "verten får beskjed");
  });

  it("den som har blitt med, må aldri vike", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const joined = await fill(r.code, [host]);
    for (const s of joined) s.ws.send(JSON.stringify(join));
    await host.until(() => host.msgs.filter((m: any) => m.type === "fromPlayer").length === MAX_PLAYERS_PER_ROOM, "alle med");
    for (const end = Date.now() + 800; Date.now() < end; await sleep(200)) {
      host.ws.send("ping");
      for (const s of joined) s.ws.send("ping");
    }
    const fresh = await openPlayer(r.code);
    await fresh.until(() => fresh.has((m) => m.type === "rejected" && m.code === "roomFull"), "roomFull");
    expect(joined.some((s) => s.closed !== null)).toBe(false);
  });
});

describe("meldinger fra mobil", () => {
  it("videresender ikke ukjente typer eller feil form", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const phone = await openPlayer(r.code);
    await host.until(() => host.has((m: RelayToHost) => m.type === "playerConnected"), "connected");
    for (const bad of [
      { type: "toPlayer", conn: "x", msg: {} },
      { type: "ready", code: "AAAA", conns: [] },
      { type: "__proto__" },
      { type: 7 },
      { type: "frames" }, // mangler frames-liste
      { type: "ping", id: "ikke et tall" },
      { type: "join" }, // mangler protocolVersion
      [1, 2, 3],
      null,
    ]) phone.ws.send(JSON.stringify(bad));
    phone.ws.send(JSON.stringify(join));
    await host.until(() => host.has((m: RelayToHost) => m.type === "fromPlayer"), "join videresendt");
    expect(host.msgs.filter((m: any) => m.type === "fromPlayer")).toHaveLength(1);
  });
});

describe("SPA-reserve under /m/", () => {
  const assets = (calls: string[]): Fetcher =>
    ({
      fetch: async (input: RequestInfo | URL) => {
        const u = new URL(input instanceof Request ? input.url : String(input));
        calls.push(u.pathname);
        return u.pathname === "/m/" ? new Response("<html>mobil</html>") : new Response("nei", { status: 404 });
      },
    }) as unknown as Fetcher;

  it("gir mobilappen for ukjent navigasjon, men 404 for manglende filer", async () => {
    const calls: string[] = [];
    const nav = new Request("https://t/m/rom/ABCD", { headers: { Accept: "text/html,application/xhtml+xml" } });
    const res = await worker.fetch(nav, { ...env, ASSETS: assets(calls) });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("mobil");
    const file = await worker.fetch(new Request("https://t/m/app.js", { headers: { Accept: "*/*" } }), { ...env, ASSETS: assets([]) });
    expect(file.status).toBe(404);
  });
});


describe("alarmen rydder selv", () => {
  const stubOf = (code: string) => env.ROOM.get(env.ROOM.idFromName(code));
  const alarmAt = (code: string) => runInDurableObject(stubOf(code), (_, state) => state.storage.getAlarm());
  /** Lang frist for borte vert, så den ikke går ut midt i testen. */
  const HOUR = 60 * 60 * 1000;
  const longGrace = (code: string) =>
    runInDurableObject(stubOf(code), (room) => {
      const r = room as unknown as { env: Env };
      r.env = { ...r.env, HOST_GRACE_MS_OVERRIDE: String(HOUR) };
    });

  it("fjerner en død mobil uten at noen kobler til, og går igjen så lenge noen er der", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const phone = await openPlayer(r.code);
    await phone.until(() => phone.msgs.length > 0, "inne");
    await sleep(1300); // lenger enn 1000 ms uten et ord fra mobilen
    host.ws.send("ping");
    await host.until(() => host.has((m) => m === "pong"), "pong");
    const before = Date.now();
    expect(await runDurableObjectAlarm(stubOf(r.code))).toBe(true);
    await phone.until(() => phone.closed !== null, "død mobil lukket");
    expect(phone.closed!.code).toBe(1001);
    await host.until(() => host.has((m: RelayToHost) => m.type === "playerDisconnected"), "verten får beskjed");
    expect(host.closed).toBeNull();
    const next = (await alarmAt(r.code))!;
    expect(next).toBeGreaterThanOrEqual(before + 30_000);
    expect(next).toBeLessThanOrEqual(Date.now() + 30_000);
  });

  it("et tomt rom får ingen ryddealarm, bare fristen for borte vert", async () => {
    const r = await createRoom();
    await longGrace(r.code);
    const host = await openHost(r);
    await host.until(() => host.msgs.length > 0, "ready");
    await sleep(1300);
    const before = Date.now();
    await runDurableObjectAlarm(stubOf(r.code)); // verten er taus og ryddes
    await host.until(() => host.closed !== null, "vert lukket");
    expect((await alarmAt(r.code))!).toBeGreaterThanOrEqual(before + HOUR);
  });

  it("fristen for borte vert står fast selv om alarmen også rydder", async () => {
    const r = await createRoom();
    await longGrace(r.code);
    const host = await openHost(r);
    await host.until(() => host.msgs.length > 0, "ready");
    const phone = await openPlayer(r.code);
    await phone.until(() => phone.msgs.length > 0, "inne");
    host.ws.close(1000);
    await phone.until(() => phone.has((m) => m.type === "hostStatus" && !m.connected), "verten borte");
    // Mens mobilen er der, går ryddealarmen først.
    expect((await alarmAt(r.code))!).toBeLessThanOrEqual(Date.now() + 30_000);
    // Når fristen er ute, stenges rommet, og den alarmen røres ikke av ryddingen.
    await runInDurableObject(stubOf(r.code), (_, state) => state.storage.kv.put("hostGoneAt", Date.now() - HOUR));
    const before = Date.now();
    await runDurableObjectAlarm(stubOf(r.code));
    await phone.until(() => phone.has((m) => m.type === "rejected" && m.code === "roomClosed"), "roomClosed");
    expect((await alarmAt(r.code))!).toBeGreaterThanOrEqual(before + 10 * 60_000);
  });
});

describe("fullt rom etter et nettbrudd", () => {
  it("rydder dem som har vært stille i 13 sekunder, også de som har blitt med", async () => {
    const r = await createRoom();
    const host = await openHost(r);
    const gone: Sock[] = [];
    for (let i = 0; i < MAX_PLAYERS_PER_ROOM; i++) gone.push(await openPlayer(r.code));
    await host.until(() => host.msgs.length === 1 + MAX_PLAYERS_PER_ROOM, "alle inne");
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(r.code)), (room, state) => {
      // Den vanlige fristen (75 s), ikke testenes korte.
      const o = room as unknown as { env: Env };
      o.env = { ...o.env, DEAD_AFTER_MS_OVERRIDE: undefined };
      for (const ws of state.getWebSockets()) {
        const att = ws.deserializeAttachment();
        if (att.role === "player") ws.serializeAttachment({ ...att, joined: true, at: Date.now() - 13_000 });
      }
    });
    const fresh = await openPlayer(r.code);
    await fresh.until(() => fresh.msgs.length > 0, "svar");
    expect(fresh.has((m) => m.type === "rejected")).toBe(false);
    await gone[0]!.until(() => gone[0]!.closed !== null, "død mobil lukket");
  });
});
