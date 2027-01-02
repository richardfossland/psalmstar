// Klokkesynk på mobilen: hvor mye vertens `performance.now()` ligger foran vår egen.
import type { ClientMessage } from "@psalmstar/protocol";

const KEEP = 10;
/** Så lenge mellom pingene når målingene er samlet. */
const CALM_MS = 25_000;

/**
 * Sender `Ping` og regner avviket av `Pong`. Bare den raskeste halvparten av de siste rundturene
 * brukes, og av dem medianen: en treg rundtur er som regel skjev (køen står bare den ene veien).
 */
export class ClockSync {
  private nextId = 1;
  private readonly sent = new Map<number, number>();
  private samples: { rtt: number; offset: number }[] = [];
  private pingedAt = -Infinity;

  constructor(
    private readonly send: (msg: ClientMessage) => boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Kalles jevnlig: pinger hver gang til nok svar er samlet, deretter bare av og til. */
  tick(): void {
    if (this.samples.length < KEEP || this.now() - this.pingedAt >= CALM_MS) this.ping();
  }

  ping(): void {
    const id = this.nextId++;
    const t = this.now();
    if (!this.send({ type: "ping", id, clientSent: t })) return;
    this.sent.set(id, t);
    this.pingedAt = t;
    if (this.sent.size > 30) this.sent.delete(this.sent.keys().next().value!);
  }

  /** Tar imot svaret og gir nytt avvik (ms), eller `null` når svaret ikke er til oss. */
  pong(id: number, hostTime: number): number | null {
    const t0 = this.sent.get(id);
    if (t0 === undefined || !Number.isFinite(hostTime)) return null;
    this.sent.delete(id);
    const rtt = this.now() - t0;
    this.samples.push({ rtt, offset: hostTime - (t0 + rtt / 2) });
    if (this.samples.length > KEEP) this.samples.shift();
    return this.offsetMs;
  }

  /** «Vertens klokke minus vår», eller `null` før første svar. */
  get offsetMs(): number | null {
    if (this.samples.length === 0) return null;
    const best = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, Math.ceil(this.samples.length / 2));
    const o = best.map((s) => s.offset).sort((a, b) => a - b);
    const m = o.length >> 1;
    return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
  }

  /** Verten kan være lastet på nytt, og da begynner klokka dens på null igjen. */
  reset(): void {
    this.samples = [];
    this.sent.clear();
  }
}
