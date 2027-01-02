import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostRoom } from "./hostRoom";

const sockets: FakeWs[] = [];
class FakeWs {
  readyState = 0;
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    sockets.push(this);
  }
  send() {}
  close() {}
  refuse() {
    this.readyState = 3;
    this.onclose?.({ code: 1006 });
  }
}
const made = (code: string) => new Response(JSON.stringify({ protocolVersion: 6, code, hostToken: `t-${code}` }), { status: 201 });
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe("storskjermens rom", () => {
  let room: HostRoom;
  /** En ny fane har tom sessionStorage, men samme localStorage. */
  let newTab: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    sockets.length = 0;
    vi.stubGlobal("WebSocket", FakeWs);
    vi.stubGlobal("location", { protocol: "https:", host: "t", origin: "https://t" });
    const kept = new Map<string, string>();
    const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
    newTab = () => vi.stubGlobal("sessionStorage", store(new Map()));
    vi.stubGlobal("sessionStorage", store(kept));
    vi.stubGlobal("localStorage", store(new Map()));
    room = new HostRoom();
  });
  afterEach(() => {
    room.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("prøver av seg selv igjen når rommet ikke ble laget", async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError("nett")).mockImplementation(async () => made("ABCD"));
    vi.stubGlobal("fetch", f);
    await room.start();
    expect(room.status.value).toBe("failed");
    await tick(10_000);
    expect(room.code.value).toBe("ABCD");
  });

  it("et tregt svar tar ikke over for et nyere rom", async () => {
    let slow: (r: Response) => void = () => {};
    const f = vi.fn().mockImplementationOnce(() => new Promise<Response>((r) => (slow = r))).mockImplementation(async () => made("NYTT"));
    vi.stubGlobal("fetch", f);
    void room.create();
    await room.create();
    slow(made("TREG"));
    await tick();
    expect(room.code.value).toBe("NYTT");
    expect(sockets).toHaveLength(1);
  });

  it("beholder rommet når serveren hikker, og lager nytt bare når rommet er borte", async () => {
    let answer = 503;
    const asked: RequestInit[] = [];
    vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
      if (url === "/api/rooms") return made(sockets.length ? "NYTT" : "ABCD");
      asked.push(o);
      return new Response(null, { status: answer });
    });
    await room.start();
    const refuse = async (n: number) => {
      for (let i = 0; i < n; i++) {
        sockets.at(-1)!.refuse();
        await tick(4000);
      }
    };
    await refuse(5);
    answer = 204;
    await refuse(2);
    expect(room.code.value).toBe("ABCD");
    expect(asked[0]!.headers).toEqual({ Authorization: "Bearer t-ABCD" });
    answer = 403;
    await refuse(1);
    expect(room.code.value).toBe("NYTT");
  });

  const rooms = (...codes: string[]) => vi.fn().mockImplementation(async () => made(codes.shift()!));

  it("tar opp igjen rommet i en ny fane, så lenge det er under tre timer siden", async () => {
    vi.stubGlobal("fetch", rooms("ABCD", "NYTT"));
    await room.start();
    room.stop();
    await tick(2 * 60 * 60_000);
    newTab();
    room = new HostRoom();
    await room.start();
    expect(room.code.value).toBe("ABCD");
  });

  it("lager nytt rom når det har gått mer enn tre timer", async () => {
    vi.stubGlobal("fetch", rooms("ABCD", "NYTT"));
    await room.start();
    room.stop();
    await tick(3 * 60 * 60_000 + 60_000);
    newTab();
    room = new HostRoom();
    await room.start();
    expect(room.code.value).toBe("NYTT");
  });

  it("en fane som er overtatt, sletter ikke rommet for den som tok det", async () => {
    vi.stubGlobal("fetch", rooms("ABCD", "NYTT"));
    await room.start();
    const old = sockets.at(-1)!;
    old.onclose?.({ code: 4000 });
    expect(room.status.value).toBe("replaced");
    newTab();
    const next = new HostRoom();
    await next.start();
    expect(next.code.value).toBe("ABCD");
    next.stop();
  });
});
