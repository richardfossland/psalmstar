// Hele målingen med ekte lydfil og ekte WASM: fanfaren → forsinket, svekket og forstyrret → tonehøyder → forsinkelse.
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import type { PitchFrame } from "@psalmstar/protocol";
// @ts-expect-error – ren JS uten typer
import { NOTES, renderFanfare } from "../../../../../packages/noter/src/lydsjekk.mjs";
import notes from "./fanfare.json";
import initScoring, { syncDelayMs } from "../../../../../crates/psalmstar-wasm/pkg/psalmstar_wasm.js";

const wasm = (p: string) => new URL(`../../../../../crates/${p}`, import.meta.url);
const PITCH = wasm("pitch-wasm/pkg/pitch_wasm_bg.wasm");
const WORKLET = wasm("pitch-wasm/pkg/pitch-worklet.js");
const SCORING = wasm("psalmstar-wasm/pkg/psalmstar_wasm_bg.wasm");

interface Room {
  delayMs: number;
  /** Styrken på fanfaren i mikrofonen (RMS). */
  level?: number;
  /** Støy i forhold til fanfaren (RMS). */
  noise?: number;
  /** Romlyd: ekko med så lang klang (s) og styrke. */
  echo?: { sec: number; gain: number };
  /** En som prater eller synner en tone oppå. */
  hum?: number;
}

let clean: Float32Array;
let rate = 0;

function hear(o: Room, seed = 1): PitchFrame[] {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  const d = Math.round((o.delayMs / 1000) * rate);
  const x = new Float32Array(clean.length + d + rate);
  x.set(clean, d);
  if (o.echo)
    for (let k = 1; k <= 40; k++) {
      const lag = Math.round((k * k * 0.0002 + k * 0.009 + Math.abs(rnd()) * 0.006) * rate);
      const g = o.echo.gain * Math.sign(rnd()) * 10 ** ((-3 * lag) / rate / o.echo.sec);
      for (let i = d + lag; i < x.length; i++) x[i]! += (clean[i - d - lag] ?? 0) * g;
    }
  const g = o.level ?? 0.05;
  let brown = 0;
  for (let i = 0; i < x.length; i++) {
    brown = brown * 0.97 + rnd() * 0.25; // mest dyp støy, som motor og prat
    const hum = o.hum ? Math.sin((2 * Math.PI * 196 * i) / rate) * o.hum * 1.4 : 0;
    x[i] = x[i]! * g + g * ((o.noise ?? 0) * (brown + rnd() * 0.5) * 1.5 + hum);
  }
  return pitches(x);
}

/** Den ekte workleten fra mobilen, i en etterlignet AudioWorkletGlobalScope. */
function pitches(x: Float32Array): PitchFrame[] {
  type Raw = Omit<PitchFrame, "playerId" | "t"> & { type: string; centerTime: number };
  type Proc = { process(i: Float32Array[][]): boolean };
  const out: PitchFrame[] = [];
  let Processor!: new (o: unknown) => Proc;
  const scope: Record<string, unknown> = {
    sampleRate: rate,
    currentTime: 0,
    console,
    AudioWorkletProcessor: class {
      port = {
        onmessage: null,
        postMessage: (m: Raw) => {
          if (m.type === "frame") out.push({ playerId: "a", t: m.centerTime * 1000, midi: m.midi, clarity: m.clarity, rms: m.rms });
        },
      };
    },
    registerProcessor: (_: string, p: typeof Processor) => (Processor = p),
  };
  const ctx = vm.createContext(scope);
  vm.runInContext(readFileSync(WORKLET, "utf8"), ctx);
  const W = vm.runInContext("WebAssembly", ctx) as typeof WebAssembly;
  const proc = new Processor({ processorOptions: { module: new W.Module(readFileSync(PITCH)) } });
  for (let i = 0; i + 128 <= x.length; i += 128) {
    ctx.currentTime = i / rate;
    proc.process([[x.subarray(i, i + 128)]]);
  }
  return out;
}
const measure = (frames: PitchFrame[]) => syncDelayMs(JSON.stringify(notes), JSON.stringify(frames));

describe.skipIf(!existsSync(PITCH) && !process.env.CI)("lydsjekken", () => {
  beforeAll(async () => {
    await initScoring({ module_or_path: readFileSync(SCORING) });
    const f = renderFanfare();
    rate = f.rate;
    clean = f.left.map((v: number, i: number) => (v + f.right[i]!) / 2);
    const rms = Math.sqrt(clean.reduce((a, v) => a + v * v, 0) / clean.length);
    clean = clean.map((v) => v / rms);
  });

  it("notene i lydsjekken er de samme som i lyden", () => expect(notes).toEqual(NOTES));

  const rooms: [string, Omit<Room, "delayMs">][] = [
    ["stille rom", {}],
    ["svak lyd", { level: 0.012 }],
    ["støy", { noise: 0.5 }],
    ["klasserom med ekko", { echo: { sec: 0.6, gain: 0.3 }, noise: 0.15 }],
    ["kirkerom", { echo: { sec: 1.8, gain: 0.3 } }],
    ["bil", { noise: 0.8 }],
    ["noen nynner", { hum: 0.4 }],
  ];
  it.each(rooms)("%s: finner forsinkelsen fra 0 til 950 ms", (_, room) => {
    const got = [0, 60, 180, 450, 950].map((delayMs) => [delayMs, measure(hear({ delayMs, ...room }))] as const);
    for (const [d, m] of got) {
      expect(m, `${d} ms`).toBeDefined();
      expect(Math.abs(m! - d), `${d} ms ga ${m}`).toBeLessThanOrEqual(30);
    }
  }, 20_000); // tung regning, skal ikke falle på en travel maskin

  it("gir ikke svar når mobilen ikke hører fanfaren", () => {
    for (let seed = 1; seed <= 3; seed++) {
      expect(measure(hear({ delayMs: 100, level: 0.002 }, seed))).toBeUndefined();
      expect(measure(hear({ delayMs: 100, noise: 8 }, seed))).toBeUndefined();
      expect(measure(hear({ delayMs: 100, hum: 6 }, seed))).toBeUndefined();
    }
    expect(measure([])).toBeUndefined();
  });

  it("tåler at en del av målingene forsvinner i nettet", () => {
    const frames = hear({ delayMs: 300, noise: 0.2 }).filter((f) => f.t < 1500 || f.t > 2300);
    expect(Math.abs(measure(frames)! - 300)).toBeLessThanOrEqual(30);
  });
});
