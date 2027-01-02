// Mobilen i rommet: tilkobling, plass, klokkesynk, mikrofon og hva skjermen skal vise.
import { signal } from "@preact/signals";
import { windowOf, type SymbolId } from "@psalmstar/glass";
import {
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LEN,
  type ClientMessage,
  type PhoneScreen,
  type Player,
  type RejectCode,
  type ServerMessage,
  type WishSong,
} from "@psalmstar/protocol";
import { ClockSync, LiveSocket, type SocketStatus } from "@psalmstar/room";
import { FrameBuffer, levelOf, VoiceCheck } from "./frames";
import { micErrorOf, PhoneMic, type MicError } from "./mic";

const STORE = "psalmstar.mobil";
/** Avvisninger som går over av seg selv. */
const FULL_OR_BUSY: ReadonlySet<RejectCode> = new Set(["roomFull", "tooMuchTraffic"]);
/** Avvisninger der det ikke er noe mer å synge i: mikrofonen og skjermlåsen slippes. */
const OVER: ReadonlySet<RejectCode> = new Set(["kicked", "roomClosed", "roomNotFound"]);
/** Så mange ganger prøver vi selv før vi sier fra. Det tar rundt ett minutt. */
const MAX_RETRIES = 12;
/** Skjermene der storskjermen trenger tonehøydene våre. */
const SENDS: ReadonlySet<PhoneScreen["screen"]> = new Set(["singing", "listening"]);

interface Saved {
  name: string;
  avatar: SymbolId;
  /** Plassen på den siste storskjermen. Den kjenner igjen nøkkelen også i et nytt rom. */
  playerId?: string;
  key?: string;
}

function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<Saved>;
    return { ...s, name: typeof s.name === "string" ? s.name : "", avatar: windowOf({ avatar: String(s.avatar) }).id };
  } catch {
    return { name: "", avatar: "stjerne" };
  }
}

/** Romkoden fra adressen (`/m/#KXBR`) eller tastaturet. `null` når den ikke er gyldig. */
export function parseCode(raw: string): string | null {
  const c = raw.replace(/^#/, "").trim().toUpperCase();
  return c.length === ROOM_CODE_LEN && [...c].every((x) => ROOM_CODE_ALPHABET.includes(x)) ? c : null;
}

export type Step = "code" | "join" | "starting" | "soundcheck" | "in";

export class PhoneSession {
  readonly code = signal<string | null>(parseCode(location.hash));
  readonly step = signal<Step>(this.code.value ? "join" : "code");
  readonly player = signal<Player | null>(null);
  readonly screen = signal<PhoneScreen>({ screen: "lobby" });
  readonly link = signal<SocketStatus>("stopped");
  readonly hostHere = signal(true);
  readonly rejected = signal<RejectCode | null>(null);
  readonly micError = signal<MicError | null>(null);
  readonly micLost = signal(false);
  /** Lyden nå (0–1), til lyset i glasset. */
  readonly level = signal(0);
  readonly heard = signal(false);
  /** Vi ønsket et vindu som var tatt, og fikk et annet. */
  readonly swapped = signal(false);

  /** Sangene som kan ønskes, og ønsket storskjermen har notert for oss. */
  readonly songs = signal<readonly WishSong[]>([]);
  readonly wish = signal<string | null>(null);
  readonly wishing = signal(false);

  readonly saved = readSaved();
  private socket: LiveSocket<ServerMessage, ClientMessage> | null = null;
  private readonly sync = new ClockSync((m) => this.socket?.send(m) ?? false);
  private readonly frames = new FrameBuffer();
  private voice = new VoiceCheck();
  /** Verten har gitt oss plassen på denne tilkoblingen. */
  private joined = false;
  private micTry = 0;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private wakeLock: WakeLockSentinel | null = null;
  /** Fanene på samme mobil. Den som sist ble med, beholder plassen. */
  private readonly tabs = typeof BroadcastChannel === "function" ? new BroadcastChannel(STORE) : null;
  private readonly mic = new PhoneMic(
    (f, synced) => {
      const l = levelOf(f.rms);
      this.level.value = Math.max(l, this.level.value * 0.9); // myk nedtoning
      if (!this.heard.value && this.step.value === "soundcheck" && this.voice.push(f.midi !== null)) this.heard.value = true;
      if (synced && SENDS.has(this.screen.value.screen)) this.frames.push(f);
    },
    () => {
      this.level.value = 0;
      this.micLost.value = true;
    },
  );

  constructor() {
    window.addEventListener("hashchange", () => location.reload()); // ny QR-kode i samme fane
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      this.mic.wake();
      this.socket?.nudge();
      // Klokka kan ha stått stille mens mobilen sov.
      if (this.joined) this.measure();
      void this.keepAwake();
    });
    for (const type of ["online", "pageshow", "focus"]) window.addEventListener(type, () => this.socket?.nudge());
    if (this.tabs) this.tabs.onmessage = () => this.stepDown();
    setInterval(() => this.flush(), 100);
    setInterval(() => {
      if (!this.joined) return;
      // Tett bare når tonene skal stemples. Ellers får rommet hvile.
      if (SENDS.has(this.screen.value.screen)) this.sync.ping();
      else this.sync.tick();
    }, 5000);
  }

  setCode(raw: string): boolean {
    const c = parseCode(raw);
    if (!c) return false;
    history.replaceState(null, "", `#${c}`);
    this.code.value = c;
    this.rejected.value = null;
    this.step.value = "join";
    return true;
  }

  /** Trykket på «Slå på mikrofonen». Vi blir med i rommet først når mikrofonen virker. */
  async join(name: string, avatar: SymbolId): Promise<void> {
    this.saved.name = name.trim();
    this.saved.avatar = avatar;
    const { playerId, key } = readSaved(); // en annen fane kan ha fått en nyere plass
    if (key) Object.assign(this.saved, { playerId, key });
    this.save();
    if (!(await this.startMic())) return;
    this.tabs?.postMessage("tatt over");
    this.voice = new VoiceCheck();
    this.heard.value = false;
    this.step.value = "soundcheck";
    this.connect();
    void this.keepAwake();
  }

  /** Ett ønske om gangen. Det samme en gang til tar det tilbake. */
  toggleWish(songId: string): void {
    if (this.joined) this.socket?.send({ type: "wish", songId: this.wish.value === songId ? null : songId });
  }

  /** Svaret låses når storskjermen har notert det. */
  answer(bible: boolean): void {
    const s = this.screen.value;
    if (this.joined && s.screen === "quiz") this.socket?.send({ type: "answer", round: s.round, bible });
  }

  /** Stemmen låses når storskjermen har notert den. */
  vote(id: string): void {
    if (this.joined) this.socket?.send({ type: "vote", id });
  }

  soundcheckDone(): void {
    if (this.step.value === "soundcheck") this.step.value = "in";
  }

  /** Slår på mikrofonen igjen etter at den stoppet. Må kalles fra et trykk. */
  async startMic(): Promise<boolean> {
    if (!PhoneMic.supported) {
      this.micError.value = "ustottet";
      return false;
    }
    const before = this.step.value;
    if (before === "join") this.step.value = "starting";
    this.micError.value = null;
    const attempt = ++this.micTry;
    try {
      await this.mic.start();
      this.micLost.value = false;
      return true;
    } catch (e) {
      if (attempt !== this.micTry) return false; // et nyere trykk har tatt over
      console.error(e);
      this.micError.value = micErrorOf(e);
      if (before === "join") this.step.value = "join";
      return false;
    }
  }

  /** Etter en avvisning: prøv samme rom igjen, eller gå til kodefeltet. */
  retry(newCode: boolean): void {
    this.rejected.value = null;
    this.retries = 0;
    if (newCode) {
      this.mic.stop();
      this.level.value = 0;
      history.replaceState(null, "", location.pathname);
      this.code.value = null;
      this.player.value = null;
      this.step.value = "code";
    } else this.connect();
  }

  // ---------- Tilkobling ----------

  private connect(): void {
    clearTimeout(this.retryTimer);
    this.socket?.stop();
    this.joined = false;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const code = this.code.value!;
    this.socket = new LiveSocket<ServerMessage, ClientMessage>({
      connect: () => new WebSocket(`${proto}://${location.host}/api/rooms/${code}/play`),
      onMessage: (m) => this.handle(m),
      onStatus: (s) => {
        if (s !== "open") this.joined = false;
        this.link.value = s;
      },
    });
    this.socket.start();
  }

  private handle(m: ServerMessage): void {
    switch (m.type) {
      case "hostStatus":
        this.hostHere.value = m.connected;
        this.joined = false;
        if (m.connected) this.sendJoin();
        return;
      case "welcome": {
        this.joined = true;
        this.retries = 0;
        this.swapped.value = m.player.avatar !== this.saved.avatar;
        this.player.value = m.player;
        Object.assign(this.saved, { playerId: m.player.id, key: m.rejoinKey });
        this.save();
        return;
      }
      case "pong": {
        const offset = this.sync.pong(m.id, m.hostTime);
        if (offset !== null) this.mic.setOffset(offset);
        return;
      }
      case "state": {
        const was = this.screen.value.screen;
        if (SENDS.has(was) && !SENDS.has(m.screen.screen)) this.flush();
        if (!SENDS.has(was)) this.frames.clear();
        this.screen.value = m.screen;
        // Runden, lydsjekken og quizen venter ikke på lydprøven.
        if (SENDS.has(m.screen.screen) || m.screen.screen === "quiz" || m.screen.screen === "vote") {
          this.soundcheckDone();
          this.wishing.value = false;
        }
        // Et lite dytt i hånda når turen nærmer seg (Android).
        if (m.screen.screen === "singing" && m.screen.cue === "ready") navigator.vibrate?.(200);
        return;
      }
      case "songs":
        this.songs.value = m.songs;
        return;
      case "wished":
        this.wish.value = m.songId;
        return;
      case "arm":
        return;
      case "rejected":
        this.socket?.stop();
        if (this.player.value && FULL_OR_BUSY.has(m.code) && this.retries++ < MAX_RETRIES) {
          // Vi har alt en plass. Hele rommet kobler nok til på nytt samtidig, så vi prøver igjen om litt.
          this.link.value = "lost";
          this.retryTimer = setTimeout(() => this.connect(), 3000 + Math.random() * 5000);
          return;
        }
        this.rejected.value = m.code;
        // Er rommet stengt, kan storskjermen ha laget et nytt der plassen vår fortsatt gjelder.
        if (m.code === "kicked") {
          delete this.saved.key;
          this.save();
        }
        if (OVER.has(m.code)) this.release();
    }
  }

  /** Mikrofonen av, og skjermen får sovne igjen. */
  private release(): void {
    this.micTry++; // et forsøk som pågår, skal ikke melde feil
    this.mic.stop();
    this.level.value = 0;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  /** En annen fane har blitt med. Vi slipper alt og står igjen på «bli med», uten å koble til igjen. */
  private stepDown(): void {
    if (this.step.value === "code" || this.step.value === "join") return;
    clearTimeout(this.retryTimer);
    this.socket?.stop();
    this.socket = null;
    this.joined = false;
    this.release();
    this.player.value = null;
    this.rejected.value = null;
    this.micError.value = null;
    this.micLost.value = false;
    this.wishing.value = false;
    this.screen.value = { screen: "lobby" };
    this.step.value = this.code.value ? "join" : "code";
  }

  private sendJoin(): void {
    const s = this.saved;
    this.socket?.send({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      name: s.name,
      color: windowOf(s).color,
      avatar: s.avatar,
      rejoin: s.key && s.playerId ? { playerId: s.playerId, key: s.key } : null,
    });
    // Verten kan være lastet på nytt, og da er klokka dens en annen.
    this.measure();
  }

  /** Ny måleserie: de gamle tallene kastes, og pingene kommer tett. */
  private measure(): void {
    this.sync.reset();
    for (let i = 0; i < 10; i++) setTimeout(() => this.sync.ping(), i * 100);
  }

  private flush(): void {
    if (!this.joined) return;
    for (const frames of this.frames.take()) this.socket?.send({ type: "frames", frames });
  }

  private async keepAwake(): Promise<void> {
    if (this.step.value === "code" || this.step.value === "join" || (this.rejected.value && OVER.has(this.rejected.value))) return;
    try {
      if (!this.wakeLock || this.wakeLock.released) this.wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      /* ikke støttet eller avslått (strømsparing): spillet virker uten */
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify(this.saved));
    } catch {
      /* privat fane: plassen huskes bare til siden lukkes */
    }
  }
}
