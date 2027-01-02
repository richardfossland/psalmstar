// WebSocket mot reléet som kobler til igjen av seg selv og oppdager døde forbindelser.
// Telefoner som bytter nett eller sovner, lukker ofte aldri socketen. Derfor sender vi teksten «ping»
// (reléet svarer «pong» uten å vekke rommet) og regner forbindelsen som død når svaret uteblir.

/** Den delen av `WebSocket` vi bruker, så tester kan ha sin egen. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: any) => void) | null;
  onmessage: ((ev: any) => void) | null;
  onclose: ((ev: any) => void) | null;
}

export type SocketStatus = "connecting" | "open" | "lost" | "stopped";

export interface LiveSocketOptions<In> {
  /** Lager en ny tilkobling. Kalles på nytt etter hvert brudd. */
  connect: () => SocketLike;
  onMessage: (msg: In) => void;
  onStatus?: (status: SocketStatus) => void;
  /** Lukkekoder som betyr «ikke prøv igjen» (f.eks. 4000: erstattet av en annen fane). */
  stopOn?: readonly number[];
  onStopped?: (code: number) => void;
  /** Kalles når en tilkobling lukkes uten å ha vært åpen, med antall slike på rad. */
  onRefused?: (inARow: number) => void;
  keepaliveMs?: number;
  /** Så lenge kan et svar utebli før forbindelsen regnes som død. */
  deadMs?: number;
  now?: () => number;
}

const RETRY_MS = [250, 500, 1000, 2000, 4000] as const;
const OPEN = 1;
const CLOSED = 3;
/** Fristen for svar på pinget etter en oppvåkning. */
const NUDGE_DEAD_MS = 2000;
/** Et forsøk som er så ferskt, får stå i fred: flere oppvåkningshendelser kommer gjerne på rad. */
const FRESH_MS = 1000;

export class LiveSocket<In, Out> {
  private ws: SocketLike | null = null;
  private opened = false;
  private refused = 0;
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Den korte fristen etter `nudge`. */
  private probe: ReturnType<typeof setTimeout> | null = null;
  private triedAt = 0;
  /** Når vi begynte å vente på livstegn (tilkobling eller «pong»). `null` = ingenting utestående. */
  private waitingSince: number | null = null;
  private _status: SocketStatus = "stopped";
  private readonly now: () => number;

  constructor(private readonly opts: LiveSocketOptions<In>) {
    this.now = opts.now ?? (() => performance.now());
  }

  get status(): SocketStatus {
    return this._status;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.beat(), this.opts.keepaliveMs ?? 4000);
    this.open();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.drop();
    this.setStatus("stopped");
  }

  /** Gir `false` når meldingen ikke kunne sendes (ingen forbindelse nå). */
  send(msg: Out): boolean {
    if (!this.ws || this.ws.readyState !== OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /** Mobilen våknet eller fikk nett igjen: sjekk forbindelsen nå i stedet for å vente på neste runde. */
  nudge(): void {
    if (!this.timer) return;
    if (this.ws && !this.opened && this.now() - this.triedAt < FRESH_MS) return;
    if (this._status !== "open") {
      this.attempt = 0;
      this.open();
    } else if (this.ws?.readyState !== OPEN) this.beat();
    else if (!this.probe) {
      // Ser åpen ut, men kan være død etter dvale eller nettbytte: spør, og vent bare kort.
      this.ws.send("ping");
      this.waitingSince = this.now();
      this.probe = setTimeout(() => this.open(), NUDGE_DEAD_MS);
    }
  }

  private endProbe(): void {
    if (this.probe) clearTimeout(this.probe);
    this.probe = null;
  }

  private setStatus(s: SocketStatus): void {
    if (s === this._status) return;
    this._status = s;
    this.opts.onStatus?.(s);
  }

  /** Slipper den gamle tilkoblingen uten å bry seg om hva den melder etterpå. */
  private drop(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.endProbe();
    this.waitingSince = null;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    try {
      ws.close(1000);
    } catch {
      /* allerede lukket */
    }
  }

  private open(): void {
    this.drop();
    this.opened = false;
    this.setStatus(this._status === "stopped" ? "connecting" : this._status === "open" ? "lost" : this._status);
    let ws: SocketLike;
    try {
      ws = this.opts.connect();
    } catch {
      this.again();
      return;
    }
    this.ws = ws;
    this.waitingSince = this.triedAt = this.now();
    ws.onopen = () => {
      this.opened = true;
      this.refused = 0;
      this.waitingSince = null;
      this.setStatus("open");
    };
    ws.onmessage = (ev: { data: unknown }) => {
      this.endProbe(); // livstegn: fristen skal ikke gå ut på en senere ping
      this.waitingSince = null;
      this.attempt = 0;
      if (typeof ev.data !== "string" || ev.data === "pong") return;
      let msg: In;
      try {
        msg = JSON.parse(ev.data) as In;
      } catch {
        return;
      }
      this.opts.onMessage(msg);
    };
    ws.onclose = (ev: { code: number }) => {
      this.endProbe();
      this.ws = null;
      this.waitingSince = null;
      if (this.opts.stopOn?.includes(ev.code)) {
        this.stop();
        this.opts.onStopped?.(ev.code);
        return;
      }
      if (!this.opened) this.opts.onRefused?.(++this.refused);
      // `onRefused` kan ha stoppet oss.
      if (this.timer) this.again();
    };
  }

  private again(): void {
    this.setStatus("lost");
    const wait = RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)]!;
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => this.open(), wait);
  }

  private beat(): void {
    if (!this.ws) return; // venter på nytt forsøk
    // En tilkobling som blir blokkert (f.eks. av CSP), lukkes uten at `onclose` kommer.
    if (this.ws.readyState === CLOSED) {
      this.ws = null;
      this.waitingSince = null;
      this.again();
      return;
    }
    if (this.waitingSince !== null) {
      if (this.now() - this.waitingSince > (this.opts.deadMs ?? 9000)) this.open();
      return;
    }
    if (this.ws.readyState !== OPEN) return;
    this.ws.send("ping");
    this.waitingSince = this.now();
  }
}
