// Storskjermens rom mot reléet: lager rommet, holder forbindelsen og gir skjermene signaler å tegne av.
import { signal } from "@preact/signals";
import type { HostToRelay, RelayToHost, RoomCreated } from "@psalmstar/protocol";
import { LiveSocket, type SocketStatus } from "@psalmstar/room";
import { uiText } from "../uiText";
import { keep, kept, setOwner, stillHere } from "../web/kept";
import { wishSongs } from "../web/wishes";
import { Roster, type RoomPlayer } from "./roster";

const STORE = "psalmstar.rom" as const;
/** Reléets kode når en nyere fane har tatt over rommet. */
const REPLACED = 4000;
/** Så lenge venter vi på svar fra serveren. */
const ANSWER_MS = 10_000;
/** Så lenge venter vi før vi prøver å lage rommet på nytt. */
const RETRY_MS = 10_000;

type Saved = Pick<RoomCreated, "code" | "hostToken"> & { players: string };

function readSaved(): Saved | null {
  try {
    const s = JSON.parse(kept(STORE) ?? "null") as Partial<Saved> | null;
    return s && s.code && s.hostToken && s.players ? (s as Saved) : null;
  } catch {
    return null;
  }
}

export type RoomStatus = SocketStatus | "failed" | "replaced";

export class HostRoom {
  readonly code = signal<string | null>(null);
  readonly status = signal<RoomStatus>("connecting");
  readonly players = signal<readonly RoomPlayer[]>([]);
  readonly roster: Roster;
  private token = "";
  private socket: LiveSocket<RelayToHost, HostToRelay> | null = null;
  /** Øker for hvert forsøk på å lage rom, så et gammelt svar aldri tar over for et nyere. */
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pruner: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.roster = new Roster({
      send: (m) => void this.socket?.send(m),
      fallbackName: uiText.sangerNavn,
      songs: wishSongs(),
      onChange: () => {
        this.players.value = this.roster.visible;
        this.save();
      },
    });
  }

  /** Adressen mobilen skal til. Romkoden ligger bak #, så den ikke sendes til serveren i sidekallet. */
  get joinUrl(): string {
    return `${location.origin}/m/#${this.code.value ?? ""}`;
  }

  /** Tar opp igjen rommet fra før en omlasting, eller lager et nytt. */
  async start(): Promise<void> {
    // De som har vært borte lenge, forsvinner fra skjermen.
    this.pruner ??= setInterval(() => {
      stillHere();
      const now = this.roster.visible;
      if (now.length !== this.players.value.length) this.players.value = now;
    }, 15_000);
    const saved = readSaved();
    if (saved) {
      try {
        this.roster.restore(saved.players);
        this.players.value = this.roster.visible;
        this.connect(saved);
        return;
      } catch {
        /* ødelagt lagring: lag et nytt rom */
      }
    }
    await this.create();
  }

  /** Nytt rom med ny kode. Mobilene i det gamle får beskjed om at det er stengt, og får
   *  plassen og poengene tilbake når de skanner den nye. */
  async create(): Promise<void> {
    const attempt = ++this.attempt;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.send({ type: "close" });
    this.socket?.stop();
    this.socket = null;
    this.code.value = null;
    this.status.value = "connecting";
    this.roster.disconnectAll();
    try {
      const res = await fetch("/api/rooms", { method: "POST", signal: AbortSignal.timeout(ANSWER_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const made = (await res.json()) as RoomCreated;
      if (attempt === this.attempt) this.connect(made);
    } catch {
      if (attempt !== this.attempt) return;
      this.status.value = "failed";
      this.retry = setTimeout(() => void this.create(), RETRY_MS);
    }
  }

  stop(): void {
    if (this.pruner) clearInterval(this.pruner);
    this.pruner = null;
    this.attempt++;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.stop();
    this.socket = null;
  }

  private connect({ code, hostToken }: Pick<RoomCreated, "code" | "hostToken">): void {
    this.token = hostToken;
    setOwner(true);
    this.code.value = code;
    this.save();
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const socket = new LiveSocket<RelayToHost, HostToRelay>({
      // Tokenet går som under-protokoll, aldri i adressen.
      connect: () =>
        new WebSocket(`${proto}://${location.host}/api/rooms/${code}/host`, ["psalmstar", `token.${hostToken}`]),
      onMessage: (m) => this.roster.handle(m),
      onStatus: (s) => {
        if (this.socket === socket && this.status.value !== "replaced") this.status.value = s;
      },
      stopOn: [REPLACED],
      onStopped: () => {
        this.status.value = "replaced";
        setOwner(false); // den andre fanen eier rommet og kvelden nå
        keep(STORE, null);
      },
      onRefused: (n) => {
        if (n >= 3) void this.checkGone(socket);
      },
    });
    this.socket = socket;
    socket.start();
  }

  /** Avvist flere ganger på rad: er det et hikke, eller er rommet stengt? Bare et klart svar fra rommet selv gir
   *  nytt rom, for da må alle skanne på nytt. */
  private async checkGone(socket: LiveSocket<RelayToHost, HostToRelay>): Promise<void> {
    try {
      const res = await fetch(`/api/rooms/${this.code.value}/host`, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(ANSWER_MS),
      });
      if (res.status !== 403) return;
    } catch {
      return; // nettet er nede, fortsett å prøve
    }
    if (this.socket === socket && socket.status !== "open") await this.create();
  }

  private save(): void {
    if (!this.code.value || this.status.value === "replaced") return;
    const s: Saved = { code: this.code.value, hostToken: this.token, players: this.roster.save() };
    keep(STORE, JSON.stringify(s));
  }
}
