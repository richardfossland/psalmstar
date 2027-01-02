import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockSync, LiveSocket, type SocketLike, type SocketStatus } from "./index";

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  accept() {
    this.readyState = 1;
    this.onopen?.({});
  }
  end(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  say(data: string) {
    this.onmessage?.({ data });
  }
}

describe("LiveSocket", () => {
  let sockets: FakeSocket[];
  let status: SocketStatus[];
  let got: unknown[];
  const make = (extra = {}) =>
    new LiveSocket<unknown, unknown>({
      connect: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      onMessage: (m) => got.push(m),
      onStatus: (s) => status.push(s),
      stopOn: [4000],
      keepaliveMs: 4000,
      deadMs: 9000,
      now: () => Date.now(),
      ...extra,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    status = [];
    got = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("kobler til igjen etter brudd, og sender bare når den er åpen", () => {
    const s = make();
    s.start();
    expect(s.send({ a: 1 })).toBe(false);
    sockets[0]!.accept();
    expect(s.send({ a: 1 })).toBe(true);
    sockets[0]!.end();
    expect(s.status).toBe("lost");
    vi.advanceTimersByTime(300);
    expect(sockets).toHaveLength(2);
    sockets[1]!.accept();
    expect(status).toEqual(["connecting", "open", "lost", "open"]);
    s.stop();
  });

  it("oppdager en forbindelse som er død uten å være lukket", () => {
    const s = make();
    s.start();
    sockets[0]!.accept();
    vi.advanceTimersByTime(4000);
    expect(sockets[0]!.sent).toEqual(["ping"]);
    sockets[0]!.say("pong");
    vi.advanceTimersByTime(4000); // ny ping, ikke noe svar
    vi.advanceTimersByTime(12_000);
    expect(sockets.length).toBeGreaterThan(1);
    expect(sockets[0]!.closed).toBe(true);
    s.stop();
  });

  it("prøver igjen når en tilkobling lukkes uten at onclose kommer", () => {
    const s = make();
    s.start();
    sockets[0]!.readyState = 3;
    vi.advanceTimersByTime(4000 + 250);
    expect(sockets).toHaveLength(2);
    s.stop();
  });

  it("gir seg ved 4000 og etter stop", () => {
    const stopped = vi.fn();
    const s = make({ onStopped: stopped });
    s.start();
    sockets[0]!.accept();
    sockets[0]!.end(4000);
    vi.advanceTimersByTime(20_000);
    expect(sockets).toHaveLength(1);
    expect(stopped).toHaveBeenCalledWith(4000);
    expect(s.status).toBe("stopped");
  });

  it("teller avviste tilkoblinger på rad", () => {
    const refused = vi.fn();
    const s = make({ onRefused: refused });
    s.start();
    sockets[0]!.end();
    vi.advanceTimersByTime(300);
    sockets[1]!.end();
    expect(refused.mock.calls).toEqual([[1], [2]]);
    s.stop();
  });

  it("nudge prøver med en gang når forbindelsen er brutt", () => {
    const s = make();
    s.start();
    sockets[0]!.end();
    s.nudge();
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1000); // det gamle forsøket er avlyst
    expect(sockets).toHaveLength(2);
    s.stop();
  });

  it("tåler ugyldig JSON", () => {
    const s = make();
    s.start();
    sockets[0]!.accept();
    sockets[0]!.say("{");
    sockets[0]!.say('{"type":"x"}');
    expect(got).toEqual([{ type: "x" }]);
    s.stop();
  });
});

describe("ClockSync", () => {
  it("finner avviket selv om noen rundturer er trege og skjeve", () => {
    let t = 0;
    const ids: number[] = [];
    const sync = new ClockSync(
      (m) => {
        if (m.type === "ping") ids.push(m.id);
        return true;
      },
      () => t,
    );
    const HOST = 50_000;
    for (let i = 0; i < 10; i++) {
      sync.ping();
      const up = i % 3 === 0 ? 400 : 20; // hver tredje står i kø på vei opp
      t += up;
      const host = t + HOST;
      t += 20;
      sync.pong(ids[i]!, host);
      t += 100;
    }
    expect(sync.offsetMs!).toBeCloseTo(HOST, 0);
    sync.reset();
    expect(sync.offsetMs).toBeNull();
  });
  it("ser bort fra svar den ikke har spurt om", () => {
    const sync = new ClockSync(() => true, () => 0);
    expect(sync.pong(99, 5)).toBeNull();
    expect(sync.offsetMs).toBeNull();
  });
});

describe("LiveSocket etter oppvåkning", () => {
  let sockets: FakeSocket[];
  const live = () => {
    const s = new LiveSocket<unknown, unknown>({
      connect: () => {
        const f = new FakeSocket();
        sockets.push(f);
        return f;
      },
      onMessage: () => {},
      now: () => Date.now(),
    });
    s.start();
    return s;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("en død forbindelse som ser åpen ut, byttes etter to sekunder", () => {
    const s = live();
    sockets[0]!.accept();
    vi.advanceTimersByTime(1500);
    s.nudge();
    s.nudge();
    expect(sockets[0]!.sent).toEqual(["ping"]);
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(2);
    s.stop();
  });

  it("svarer den, blir den stående, også når neste vanlige ping er underveis når fristen går ut", () => {
    const s = live();
    sockets[0]!.accept();
    vi.advanceTimersByTime(3000);
    s.nudge();
    sockets[0]!.say("pong");
    vi.advanceTimersByTime(2500); // den vanlige pingen går etter 4 s, fristen etter 5 s
    expect(sockets[0]!.sent).toEqual(["ping", "ping"]);
    expect(sockets).toHaveLength(1);
    s.stop();
  });

  it("flere hendelser på rad starter ikke flere forsøk", () => {
    const s = live();
    vi.advanceTimersByTime(300);
    s.nudge();
    s.nudge();
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(900);
    s.nudge();
    expect(sockets).toHaveLength(2);
    s.stop();
  });

  it("stop avlyser den korte fristen", () => {
    const s = live();
    sockets[0]!.accept();
    s.nudge();
    s.stop();
    vi.advanceTimersByTime(5000);
    expect(sockets).toHaveLength(1);
  });
});

describe("ClockSync.tick", () => {
  it("pinger tett til ti svar er samlet, så hvert 25. sekund", () => {
    vi.useFakeTimers();
    let pings = 0;
    const clock: ClockSync = new ClockSync(
      (m) => {
        pings++;
        if (m.type === "ping") setTimeout(() => clock.pong(m.id, Date.now()), 10);
        return true;
      },
      () => Date.now(),
    );
    const timer = setInterval(() => clock.tick(), 5000);
    vi.advanceTimersByTime(51_000);
    expect(pings).toBe(10);
    vi.advanceTimersByTime(54_000);
    expect(pings).toBe(12);
    clock.reset();
    vi.advanceTimersByTime(15_000);
    expect(pings).toBe(15);
    clearInterval(timer);
    vi.useRealTimers();
  });
});
