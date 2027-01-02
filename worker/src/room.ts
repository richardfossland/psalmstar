// Ett rom = én Durable Object (navn = romkoden), WebSocket Hibernation API.
// Lagrer bare vertstoken og om verten har vært borte (ingen tonehøyde, ingen logging av meldinger).
import { DurableObject } from "cloudflare:workers";
import {
  HOST_GRACE_MS,
  MAX_MESSAGE_BYTES,
  MAX_PLAYERS_PER_ROOM,
  PROTOCOL_VERSION,
  type ClientMessage,
  type HostToRelay,
  type RejectCode,
  type RelayToHost,
  type ServerMessage,
} from "@psalmstar/protocol";
import { isValidRoomCode, randomConnId, tokensEqual } from "./codes";

/** Mobiler som over tid sender oftere enn dette (meldinger per sekund) blir avvist med tooMuchTraffic. */
const DEFAULT_RATE_PER_SEC = 60;
/** Verten får sende større meldinger enn mobilene (`MAX_MESSAGE_BYTES`): den snakker for hele spillet. */
const MAX_HOST_MESSAGE_BYTES = 256 * 1024;
/** Så mange kan komme på en gang, f.eks. når nettet har hopet dem opp. */
const DEFAULT_BURST = 200;
/** Er rommet fullt, må en tilkobling som ikke har sendt `Join` etter så lenge (ms), vike for en ny. */
const UNJOINED_MS = 15_000;
/** Når et lukket rom ryddes helt bort (ms). Så lenge svarer det roomClosed. */
const CLOSED_KEEP_MS = 10 * 60 * 1000;

/** `at` = sist vi hørte fra tilkoblingen (ms). `gone` = vi har allerede meldt den borte.
 *  `since` = når mobilen koblet til. `joined` = en gyldig `Join` er sendt videre til verten. */
type Attachment =
  | { role: "host"; at: number; gone?: true }
  | { role: "player"; conn: string; at: number; since: number; joined?: true; gone?: true };

/** Tilkoblinger som har vært stille så lenge regnes som døde (klienter sender "ping" hvert fjerde sekund, og tiden noteres hvert femte). */
const DEAD_AFTER_MS = 75_000;
/** Så ofte ser rommet etter døde tilkoblinger så lenge noen er koblet til. */
const SWEEP_EVERY_MS = 30_000;

/** Er rommet fullt, ryddes de som har vært stille så lenge (klientene pinger hvert fjerde sekund og
 *  regner selv 9 s uten svar som dødt). Dette er tilkoblinger fra før et nettbrudd. De skal ikke stenge
 *  ute de samme mobilene når de kommer tilbake. */
const DEAD_WHEN_FULL_MS = 12_000;

const TYPES_FROM_PLAYER = new Set(["join", "ping", "frames", "wish", "answer", "vote"]);

/** Bare meldingstypene en mobil har lov til å sende, med en grov sjekk av formen. Resten droppes. */
function validFromPlayer(msg: unknown): msg is ClientMessage {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as { type?: unknown; frames?: unknown; id?: unknown; songId?: unknown; round?: unknown; bible?: unknown; protocolVersion?: unknown };
  if (typeof m.type !== "string" || !TYPES_FROM_PLAYER.has(m.type)) return false;
  if (m.type === "frames") return Array.isArray(m.frames);
  if (m.type === "wish") return m.songId === null || typeof m.songId === "string";
  if (m.type === "answer") return typeof m.round === "number" && typeof m.bible === "boolean";
  if (m.type === "vote") return typeof m.id === "string";
  if (m.type === "ping") return typeof m.id === "number";
  return typeof m.protocolVersion === "number";
}

export class Room extends DurableObject<Env> {
  /** Ratebegrensning per tilkobling. Nullstilles av dvale, og det er greit. */
  private buckets = new WeakMap<WebSocket, { at: number; tokens: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keepalive uten å vekke objektet: klienten sender teksten "ping" (ikke JSON) og får "pong".
    // Svaret teller som levetegn (getWebSocketAutoResponseTimestamp), se sweepDead.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------- HTTP ----------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/create" && request.method === "POST") return this.create(request);

    const m = /^\/api\/rooms\/([A-Za-z]+)\/(host|play)$/.exec(url.pathname);
    if (!m) return new Response("not found", { status: 404 });
    const code = (m[1] ?? "").toUpperCase();
    const role = m[2];

    const kv = this.ctx.storage.kv;
    const token = kv.get<string>("token");
    const closed = kv.get<boolean>("closed") === true;

    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      // Verten spør om rommet fortsatt er dens. Feil token og ukjent rom gir samme svar.
      const given = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
      if (role !== "host" || !given) return new Response("websocket required", { status: 426 });
      return new Response(null, { status: token && !closed && tokensEqual(given, token) ? 204 : 403 });
    }

    if (role === "host") {
      // Tokenet ligger i Sec-WebSocket-Protocol (["psalmstar", "token.<token>"]), aldri i URL-en,
      // siden URL-er havner i logger. Feil token avvises før oppgradering, uten å røpe om rommet finnes.
      const offered = (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((p) => p.trim());
      const given = offered.find((p) => p.startsWith("token."))?.slice("token.".length) ?? "";
      if (!offered.includes("psalmstar") || !isValidRoomCode(code) || !token || closed || !tokensEqual(given, token)) {
        return new Response("forbidden", { status: 403 });
      }
      return this.acceptHost(code);
    }
    return this.acceptPlayer(closed ? "roomClosed" : token === undefined ? "roomNotFound" : null);
  }

  private async create(request: Request): Promise<Response> {
    const kv = this.ctx.storage.kv;
    if (kv.get("token") !== undefined || kv.get("closed") === true) return new Response("taken", { status: 409 });
    const { token } = (await request.json()) as { token: string };
    kv.put("token", token);
    // Verten regnes som borte til den kobler til første gang.
    await this.markHostGone();
    return new Response("created", { status: 201 });
  }

  // ---------- Tilkoblinger ----------

  /**
   * Én vert om gangen: en ny tilkobling erstatter den gamle, som lukkes med kode 4000 («replaced»).
   * Vertsklienten må IKKE koble til automatisk på nytt når den ser 4000: da har en annen fane eller
   * enhet overtatt rommet, og to faner ville slått hverandre ut i det uendelige.
   */
  private async acceptHost(code: string): Promise<Response> {
    await this.sweepDead();
    for (const old of this.ctx.getWebSockets("host")) {
      try {
        old.close(4000, "replaced");
      } catch {
        /* allerede lukket */
      }
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.serializeAttachment({ role: "host", at: Date.now() } satisfies Attachment);
    // Gamle verts-sockets er lukket over, men kan fortsatt stå i listen til lukkingen er ferdig.
    this.ctx.acceptWebSocket(server, ["host"]);

    this.ctx.storage.kv.delete("hostGoneAt");
    await this.ctx.storage.deleteAlarm();
    await this.schedule();

    const conns = this.playerSockets().map(([, conn]) => conn);
    this.sendToHost(server, { type: "ready", code, conns });
    this.broadcastPlayers({ type: "hostStatus", connected: true });
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": "psalmstar" } });
  }

  private async acceptPlayer(early: RejectCode | null): Promise<Response> {
    if (!early) await this.sweepDead();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    let reject: RejectCode | null = early;
    const full = () => this.playerSockets().length >= MAX_PLAYERS_PER_ROOM;
    if (!reject && full()) {
      await this.sweepDead(Math.min(DEAD_WHEN_FULL_MS, this.deadAfter()));
      if (full() && !this.evictUnjoined()) reject = "roomFull";
    }
    if (reject) {
      // Vi må godta oppgraderingen for at mobilen skal få se koden.
      server.accept();
      server.send(JSON.stringify({ type: "rejected", code: reject } satisfies ServerMessage));
      server.close(1008, reject);
      return new Response(null, { status: 101, webSocket: client });
    }

    const conn = randomConnId();
    server.serializeAttachment({ role: "player", conn, at: Date.now(), since: Date.now() } satisfies Attachment);
    this.ctx.acceptWebSocket(server, [`p:${conn}`]);
    server.send(JSON.stringify({ type: "hostStatus", connected: this.hostSocket() !== null } satisfies ServerMessage));
    this.notifyHost({ type: "playerConnected", conn });
    await this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- Hibernation-handlere ----------

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    this.touch(ws, att);

    const size = typeof data === "string" ? new TextEncoder().encode(data).byteLength : data.byteLength;
    if (size > (att.role === "host" ? MAX_HOST_MESSAGE_BYTES : MAX_MESSAGE_BYTES)) return this.tooMuchTraffic(ws, att);
    if (typeof data !== "string") return; // vi snakker bare JSON-tekst

    if (att.role === "host") return this.fromHost(data);

    if (!this.withinRate(ws)) return this.tooMuchTraffic(ws, att);
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data) as ClientMessage;
    } catch {
      return;
    }
    if (!validFromPlayer(msg)) return;
    if (msg.type === "join" && msg.protocolVersion !== PROTOCOL_VERSION) {
      this.reject(ws, "wrongVersion");
      return;
    }
    // Merket ligger i vedlegget, så det overlever dvale. Leses på nytt: `touch` kan ha skrevet.
    if (msg.type === "join" && this.hostSocket() !== null) {
      const now = ws.deserializeAttachment() as Attachment;
      if (now.role === "player" && !now.joined) ws.serializeAttachment({ ...now, joined: true });
    }
    this.notifyHost({ type: "fromPlayer", conn: att.conn, msg });
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      /* allerede lukket */
    }
    await this.afterDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "error");
    } catch {
      /* allerede lukket */
    }
    await this.afterDisconnect(ws);
  }

  private async afterDisconnect(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    if (att.gone) return; // allerede meldt (reject, kick eller sweepDead)
    if (att.role === "player") {
      this.notifyHost({ type: "playerDisconnected", conn: att.conn });
      return;
    }
    // Verts-socket: er det en annen (nyere) vert igjen, skjer det ingenting.
    if (this.hostSocket(ws) !== null) return;
    if (this.ctx.storage.kv.get("closed") === true) return;
    await this.markHostGone();
    this.broadcastPlayers({ type: "hostStatus", connected: false });
  }

  // ---------- Vert → mobiler ----------

  private fromHost(raw: string): void {
    let msg: HostToRelay;
    try {
      msg = JSON.parse(raw) as HostToRelay;
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "toPlayer": {
        const target = this.ctx.getWebSockets(`p:${msg.conn}`)[0];
        if (target) this.sendJson(target, msg.msg);
        break;
      }
      case "toAll":
        this.broadcastPlayers(msg.msg);
        break;
      case "kick": {
        const target = this.ctx.getWebSockets(`p:${msg.conn}`)[0];
        if (target) this.reject(target, "kicked");
        break;
      }
      case "close":
        void this.closeRoom();
        break;
    }
  }

  // ---------- Alarmen: frist for borte vert og jevnlig opprydding ----------

  private graceMs(): number {
    const o = this.env.HOST_GRACE_MS_OVERRIDE;
    return o !== undefined ? Number(o) : HOST_GRACE_MS;
  }

  private async markHostGone(): Promise<void> {
    const kv = this.ctx.storage.kv;
    if (kv.get<number>("hostGoneAt") === undefined) kv.put("hostGoneAt", Date.now());
    await this.schedule();
  }

  /**
   * Objektet har bare én alarm, så den settes til det som kommer først: fristen for en borte vert,
   * eller neste opprydding. Uten tilkoblinger ryddes det ikke, så et tomt rom får sove. Et stengt rom
   * har alarmen til closeRoom, og den røres ikke.
   */
  private async schedule(): Promise<void> {
    const kv = this.ctx.storage.kv;
    if (kv.get("closed") === true) return;
    const due: number[] = [];
    const goneAt = kv.get<number>("hostGoneAt");
    if (goneAt !== undefined) due.push(goneAt + this.graceMs());
    if (this.ctx.getWebSockets().some((ws) => ws.readyState === WebSocket.OPEN)) due.push(Date.now() + SWEEP_EVERY_MS);
    if (!due.length) return;
    const next = Math.min(...due);
    const set = await this.ctx.storage.getAlarm();
    if (set === null || next < set) await this.ctx.storage.setAlarm(next);
  }

  async alarm(): Promise<void> {
    const kv = this.ctx.storage.kv;
    if (kv.get("closed") === true) {
      // Etter oppbevaringstiden ryddes rommet helt bort, så koden kan brukes igjen.
      await this.ctx.storage.deleteAll();
      return;
    }
    const goneAt = kv.get<number>("hostGoneAt");
    // Først fristen: et rom som skal stenges, skal si roomClosed til alle, ikke rydde dem bort først.
    if (goneAt !== undefined && this.hostSocket() === null && Date.now() >= goneAt + this.graceMs()) return this.closeRoom();
    await this.sweepDead();
    await this.schedule();
  }

  private async closeRoom(): Promise<void> {
    const kv = this.ctx.storage.kv;
    kv.put("closed", true);
    kv.delete("token");
    kv.delete("hostGoneAt");
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.role === "player") this.reject(ws, "roomClosed");
      else {
        try {
          ws.close(1000, "closed");
        } catch {
          /* allerede lukket */
        }
      }
    }
    await this.ctx.storage.setAlarm(Date.now() + CLOSED_KEEP_MS);
  }

  // ---------- Levetegn ----------

  private deadAfter(): number {
    const o = this.env.DEAD_AFTER_MS_OVERRIDE;
    return o !== undefined ? Number(o) : DEAD_AFTER_MS;
  }

  /** Husk at vi hørte fra tilkoblingen. Skrives sjelden, siden frames kommer ti ganger i sekundet. */
  private touch(ws: WebSocket, att: Attachment): void {
    const now = Date.now();
    if (now - att.at > Math.min(5000, this.deadAfter() / 4)) ws.serializeAttachment({ ...att, at: now });
  }

  /**
   * Rydder bort tilkoblinger som har vært helt stille (ingen melding, ingen "ping") lenger enn fristen.
   * Telefoner som mister nettet lukker ofte aldri socketen, og slike spøkelser skal ikke ta plass
   * mot MAX_PLAYERS_PER_ROOM eller holde rommet i live med en «vert» som er borte.
   */
  private async sweepDead(limit = this.deadAfter()): Promise<void> {
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att || att.gone || ws.readyState !== WebSocket.OPEN) continue;
      const lastAuto = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (now - Math.max(att.at, lastAuto) <= limit) continue;
      ws.serializeAttachment({ ...att, gone: true });
      try {
        ws.close(1001, "timeout");
      } catch {
        /* allerede lukket */
      }
      if (att.role === "player") this.notifyHost({ type: "playerDisconnected", conn: att.conn });
      else if (this.hostSocket(ws) === null && this.ctx.storage.kv.get("closed") !== true) {
        await this.markHostGone();
        this.broadcastPlayers({ type: "hostStatus", connected: false });
      }
    }
  }

  /** Gjør plass ved å lukke den eldste tilkoblingen som aldri ble med. De som er med, røres aldri.
   *  Ellers kunne tause tilkoblinger som bare sender "ping", holde hele rommet. */
  private evictUnjoined(): boolean {
    const o = this.env.UNJOINED_MS_OVERRIDE;
    const before = Date.now() - (o !== undefined ? Number(o) : UNJOINED_MS);
    let oldest: { ws: WebSocket; att: Extract<Attachment, { role: "player" }> } | null = null;
    for (const [ws] of this.playerSockets()) {
      const att = ws.deserializeAttachment() as Attachment;
      if (att.role !== "player" || att.joined || att.since >= before) continue;
      if (!oldest || att.since < oldest.att.since) oldest = { ws, att };
    }
    if (!oldest) return false;
    oldest.ws.serializeAttachment({ ...oldest.att, gone: true });
    try {
      oldest.ws.close(1001, "timeout");
    } catch {
      /* allerede lukket */
    }
    this.notifyHost({ type: "playerDisconnected", conn: oldest.att.conn });
    return true;
  }

  // ---------- Hjelpere ----------

  private hostSocket(except?: WebSocket): WebSocket | null {
    for (const ws of this.ctx.getWebSockets("host")) {
      if (ws !== except && ws.readyState === WebSocket.OPEN) return ws;
    }
    return null;
  }

  private playerSockets(): [WebSocket, string][] {
    const out: [WebSocket, string][] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.role === "player" && ws.readyState === WebSocket.OPEN) out.push([ws, att.conn]);
    }
    return out;
  }

  private broadcastPlayers(msg: ServerMessage): void {
    const raw = JSON.stringify(msg);
    for (const [ws] of this.playerSockets()) {
      try {
        ws.send(raw);
      } catch {
        /* mobilen er på vei ut */
      }
    }
  }

  private notifyHost(msg: RelayToHost): void {
    const host = this.hostSocket();
    if (host) this.sendToHost(host, msg);
  }

  private sendToHost(ws: WebSocket, msg: RelayToHost): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* verten er på vei ut */
    }
  }

  private sendJson(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* ignorer */
    }
  }

  private reject(ws: WebSocket, code: RejectCode): void {
    this.sendJson(ws, { type: "rejected", code });
    try {
      ws.close(1008, code);
    } catch {
      /* allerede lukket */
    }
    // Vi varsler verten selv og merker tilkoblingen, så den ikke meldes borte to ganger.
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att?.role === "player" && !att.gone) {
      ws.serializeAttachment({ ...att, gone: true });
      this.notifyHost({ type: "playerDisconnected", conn: att.conn });
    }
  }

  private tooMuchTraffic(ws: WebSocket, att: Attachment): void {
    if (att.role === "player") this.reject(ws, "tooMuchTraffic");
    else {
      try {
        ws.close(1009, "message too big");
      } catch {
        /* allerede lukket */
      }
    }
  }

  /** Bøtte med poletter: `rate` per sekund i snitt, og inntil `burst` på en gang. */
  private withinRate(ws: WebSocket): boolean {
    const o = this.env.RATE_LIMIT_OVERRIDE;
    const rate = o ? Number(o) : DEFAULT_RATE_PER_SEC;
    const burst = o ? Number(o) : DEFAULT_BURST;
    const now = Date.now();
    const b = this.buckets.get(ws) ?? { at: now, tokens: burst };
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) * rate) / 1000);
    b.at = now;
    this.buckets.set(ws, b);
    if (b.tokens < 1) return false;
    b.tokens--;
    return true;
  }
}
