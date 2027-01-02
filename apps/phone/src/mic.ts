// Mikrofonen i mobilen: Web Audio, tonehøyde i en AudioWorklet (WASM) og tidsstempel mot vertens klokke.
import { AudioContextSource, OffsetClock, openMic, PitchNode, type Mic } from "@psalmstar/audio-web";
import type { PitchFrame } from "@psalmstar/protocol";
import pitchWasmUrl from "../../../crates/pitch-wasm/pkg/pitch_wasm_bg.wasm?url";
import workletUrl from "../../../crates/pitch-wasm/pkg/pitch-worklet.js?url";

export type MicError = "nektet" | "opptatt" | "mangler" | "ustottet" | "feil";

export function micErrorOf(e: unknown): MicError {
  const name = e instanceof Error || e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "nektet";
  if (name === "NotReadableError" || name === "AbortError") return "opptatt";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "mangler";
  return "feil";
}

/** Kommer det ingen målinger på så lenge mens siden er synlig, har mikrofonen stoppet. */
const SILENT_MS = 2500;
/** iPhone kan dempe sporet etter låsing eller en samtale uten å si at det er slutt. Så lenge venter vi. */
const MUTED_MS = 2000;

export class PhoneMic {
  private ctx: AudioContext | null = null;
  private mic: Mic | null = null;
  private node: PitchNode | null = null;
  private clock: OffsetClock | null = null;
  private offset: number | null = null;
  private lastFrame = 0;
  /** Når sporet ble dempet, eller `null`. */
  private mutedAt: number | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;

  constructor(
    /** `t` er vertens klokke når `synced`, ellers er den uten mening. */
    private readonly onFrame: (f: PitchFrame, synced: boolean) => void,
    private readonly onLost: () => void,
  ) {}

  static get supported(): boolean {
    return (
      typeof AudioContext !== "undefined" &&
      typeof AudioWorkletNode !== "undefined" &&
      typeof WebAssembly !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia
    );
  }

  /** Må kalles rett fra et trykk: lydkonteksten lages før første `await` (Safari krever det). */
  async start(): Promise<void> {
    this.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    void ctx.resume().catch(() => {}); // `check` prøver igjen
    try {
      const mic = await openMic(ctx);
      // Ble vi stoppet eller startet på nytt imens, må denne mikrofonen slås av igjen.
      if (this.ctx !== ctx) {
        mic.stop();
        throw new DOMException("avbrutt", "AbortError");
      }
      this.mic = mic;
      const node = await PitchNode.create(ctx, { workletUrl, wasmUrl: pitchWasmUrl });
      if (this.ctx !== ctx) {
        node.close();
        throw new DOMException("avbrutt", "AbortError");
      }
      this.node = node;
      const clock = new OffsetClock(new AudioContextSource(ctx), mic.inputLatencySec);
      this.clock = clock;
      clock.poll();
      // Uten synk stempler vi med vår egen tid. Målingen brukes da bare til lyset på skjermen.
      clock.setOffset(this.offset ?? 0);
      node.onRaw = () => {
        clock.poll();
        this.lastFrame = performance.now();
      };
      node.attach("", clock, (f) => this.onFrame(f, this.offset !== null));
      node.connectFrom(mic.source);
      const track = mic.stream.getAudioTracks()[0];
      // Et spor vi har byttet ut, har ikke noe å si lenger.
      const ours = (): boolean => this.mic === mic;
      track?.addEventListener("ended", () => ours() && this.lost());
      track?.addEventListener("mute", () => ours() && (this.mutedAt = performance.now()));
      track?.addEventListener("unmute", () => ours() && (this.mutedAt = null));
      this.mutedAt = track?.muted ? performance.now() : null;
      if (ctx.state !== "running") await ctx.resume();
      this.lastFrame = performance.now();
      this.watch = setInterval(() => this.check(), 1000);
    } catch (e) {
      if (this.ctx === ctx) this.stop();
      throw e;
    }
  }

  /** «Vertens klokke minus vår» fra klokkesynken. */
  setOffset(ms: number): void {
    this.offset = ms;
    this.clock?.setOffset(ms);
  }

  /** Siden ble synlig igjen. iPhone setter lyden på pause i bakgrunnen. */
  wake(): void {
    if (!this.ctx) return;
    this.lastFrame = performance.now(); // gi den en ny frist
    if (this.mutedAt !== null) this.mutedAt = this.lastFrame;
    void this.ctx.resume().catch(() => {});
  }

  stop(): void {
    if (this.watch) clearInterval(this.watch);
    this.watch = null;
    this.node?.close();
    this.mic?.stop();
    void this.ctx?.close().catch(() => {});
    this.node = this.mic = this.ctx = this.clock = null;
    this.mutedAt = null;
  }

  private check(): void {
    if (document.visibilityState !== "visible") {
      this.lastFrame = performance.now();
      if (this.mutedAt !== null) this.mutedAt = this.lastFrame;
      return;
    }
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    const now = performance.now();
    if (now - this.lastFrame > SILENT_MS || (this.mutedAt !== null && now - this.mutedAt >= MUTED_MS)) this.lost();
  }

  private lost(): void {
    if (!this.ctx) return;
    this.stop();
    this.onLost();
  }
}
