import type { ServerMessage } from "@psalmstar/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneSession } from "./session";

const fake = vi.hoisted(() => ({
  sockets: [] as { say: (m: unknown) => void; stopped: boolean }[],
  micStops: 0,
  nudges: 0,
}));

vi.mock("./mic", () => ({
  micErrorOf: () => "feil",
  PhoneMic: class {
    static supported = true;
    start = async () => {};
    stop = () => void fake.micStops++;
    wake() {}
    setOffset() {}
  },
}));
vi.mock("@psalmstar/room", () => ({
  ClockSync: class {
    ping() {}
    reset() {}
  },
  LiveSocket: class {
    stopped = false;
    say: (m: unknown) => void;
    constructor(o: { onMessage: (m: unknown) => void }) {
      this.say = o.onMessage;
      fake.sockets.push(this);
    }
    start() {}
    stop() {
      this.stopped = true;
    }
    send() {
      return true;
    }
    nudge() {
      fake.nudges++;
    }
  },
}));

const welcome = { type: "welcome", protocolVersion: 1, rejoinKey: "k", player: { id: "p", avatar: "stjerne" } } as ServerMessage;

describe("PhoneSession", () => {
  let released: number;
  let heard: Record<string, () => void>;

  beforeEach(() => {
    fake.sockets = [];
    fake.micStops = 0;
    fake.nudges = 0;
    released = 0;
    heard = {};
    const listen = (type: string, f: () => void) => void (heard[type] = f);
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    vi.stubGlobal("location", { hash: "#KXBR", protocol: "https:", host: "t" });
    vi.stubGlobal("window", { addEventListener: listen });
    vi.stubGlobal("document", { addEventListener: listen, visibilityState: "visible" });
    vi.stubGlobal("navigator", {
      wakeLock: { request: async () => ({ released: false, release: async () => void released++ }) },
    });
    return () => vi.unstubAllGlobals();
  });

  const joined = async () => {
    const s = new PhoneSession();
    await s.join("Ola", "stjerne");
    fake.sockets.at(-1)!.say(welcome);
    await new Promise((r) => setTimeout(r));
    return s;
  };

  it("slår av mikrofonen og slipper skjermlåsen når vi blir fjernet", async () => {
    await joined();
    const before = fake.micStops;
    fake.sockets[0]!.say({ type: "rejected", code: "kicked" });
    expect(fake.micStops).toBe(before + 1);
    expect(released).toBe(1);
  });

  it("den gamle fanen gir seg når en ny fane blir med", async () => {
    const first = await joined();
    const second = await joined();
    await vi.waitFor(() => expect(first.step.value).toBe("join"));
    expect(fake.sockets[0]!.stopped).toBe(true);
    expect(fake.sockets[1]!.stopped).toBe(false);
    expect(second.step.value).toBe("soundcheck");
  });

  it.each(["visibilitychange", "online", "pageshow", "focus"])("sjekker forbindelsen ved %s", async (type) => {
    await joined();
    heard[type]!();
    expect(fake.nudges).toBe(1);
  });
});
