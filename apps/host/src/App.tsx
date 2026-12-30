import type { Difficulty } from "@psalmstar/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "./api";
import { createTauriFeed, isTauri, selectFeed, type GameFeed } from "./feed";
import { HostRoom } from "./room/hostRoom";
import { DevBar } from "./screens/game/DevBar";
import { FullscreenButton } from "./screens/FullscreenButton";
import { GameScreen } from "./screens/game/GameScreen";
import { Lobby } from "./screens/lobby/Lobby";
import { MAX_PLAYERS } from "./screens/start/setup";
import { nextSingers } from "./screens/songs/singers";
import { SongSelect } from "./screens/songs/SongSelect";
import { SyncCheck, type SyncState } from "./screens/sync/SyncCheck";
import { tauriBackend } from "./screens/start/backend";
import { StartScreen } from "./screens/start/StartScreen";
import { useWakeLock } from "./ui";
import { uiText } from "./uiText";
import { createWebBackend, startErrorText } from "./web/backend";
import { startRoomRound } from "./web/roomRound";
import type { WebRound } from "./web/round";
import { applySync, MAX_ADJUST_MS, readSetup, runSyncCheck, saveSetup, type SoundSetup } from "./web/syncCheck";
import { PHONE_LATENCY_MS } from "./room/roster";
import { usePreview } from "./web/preview";
import type { GroupId } from "./web/groups";
import { practiceSong, webSongs, type WebSong } from "./web/songs";

// Tre måter å kjøre storskjermen på:
// - Tauri-appen (parkert): sangvalg → HostEvent-er fra Rust.
// - Nettleser (web-app): lobby med QR → mobilene synger → lyd og poeng i nettleseren (WASM).
//   «Syng uten mobil» gir sangvalget fra W1 med mikrofonen på PC-en.
// - `?feed=fake`: bare spillskjermen med falsk sanger i TypeScript, til utvikling av skjermen.
export function App() {
  const q = new URLSearchParams(location.search);
  if (q.get("feed") === "fake") return <DemoApp />;
  return isTauri() ? (
    <LiveApp />
  ) : (
    <>
      <WebApp />
      <FullscreenButton />
    </>
  );
}

function DemoApp() {
  const feed = useMemo(() => selectFeed(), []);
  return (
    <>
      <GameScreen feed={feed} />
      {feed.kind === "fake" && <DevBar feed={feed} />}
    </>
  );
}

function LiveApp() {
  // Ny feed per runde, så skjermen kaller host_ready og får SongLoaded på nytt.
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);
  const feed = useMemo(() => createTauriFeed(), [round]);

  if (!playing) {
    return (
      <StartScreen
        backend={tauriBackend}
        onStarted={() => {
          setRound((r) => r + 1);
          setPlaying(true);
        }}
      />
    );
  }
  return (
    <>
      <GameScreen key={round} feed={feed} onNewSong={() => void api.stop().finally(() => setPlaying(false))} />
      <button class="corner-button" onClick={() => void api.stop().finally(() => setPlaying(false))}>
        {uiText.start.avslutt}
      </button>
    </>
  );
}

type View = { v: "lobby" } | { v: "sync"; next: "lobby" | "songs"; state: SyncState } | { v: "songs" } | { v: "local" } | { v: "game"; n: number; feed: GameFeed; practice: boolean };

function WebApp() {
  const room = useMemo(() => new HostRoom(), []);
  const [view, setView] = useState<View>({ v: "lobby" });
  const [songId, setSongId] = useState(() => webSongs()[0]?.summary.id ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [group, setGroup] = useState<GroupId>("kjent");
  /** Hvor mange sanger hver har sunget, så turen går på omgang. */
  const [turns, setTurns] = useState<ReadonlyMap<string, number>>(new Map());
  const [sung, setSung] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const round = useRef<WebRound | null>(null);
  const lastSingers = useRef<string[]>([]);
  const games = useRef(0);
  /** Den siste runden ble startet uten mobiler. */
  const lastLocal = useRef(false);

  /** Lydanlegget: leses av runden hver ramme, så «Tidligere» og «Senere» virker mens sangen går. */
  const [setup, setSetup] = useState(readSetup);
  const setupNow = useRef(setup);
  const changeSetup = (c: Partial<SoundSetup>) => {
    setupNow.current = { ...setupNow.current, ...c };
    saveSetup(setupNow.current);
    setSetup(setupNow.current);
  };
  const displayDelayMs = useCallback(() => setupNow.current.speakerMs + setupNow.current.adjustMs, []);
  const syncAbort = useRef<AbortController | null>(null);

  const preview = usePreview();
  useEffect(() => preview.stop, [view.v]);
  const togglePreview = (id: string) => {
    const song = songOf(id);
    if (preview.id === id || !song) preview.stop();
    else preview.play(song);
  };

  useWakeLock();
  useEffect(() => {
    room.roster.startLatencyMs = PHONE_LATENCY_MS + setupNow.current.speakerMs;
    void room.start();
    return () => room.stop();
  }, [room]);

  const localBackend = useMemo(
    () =>
      createWebBackend((r) => {
        round.current?.stop();
        round.current = r;
      }, displayDelayMs),
    [],
  );
  const showRound = (practice: boolean) => {
    if (round.current) setView({ v: "game", n: ++games.current, feed: round.current.feed, practice });
  };
  const leaveGame = (to: "lobby" | "songs" | "local") => {
    round.current?.stop();
    round.current = null;
    room.roster.allToLobby();
    setView({ v: to });
  };

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const startRoom = async (song: WebSong | undefined, singers: string[], practice: boolean) => {
    if (!song || busy) return;
    preview.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    setBusy(true);
    setError(null);
    round.current?.stop();
    round.current = null;
    try {
      const r: WebRound = await startRoomRound(ctx, room.roster, {
        song,
        singers,
        difficulty: practice ? "easy" : difficulty,
        practice,
        displayDelayMs,
        // Bare hvis prøvelinja fortsatt er det som vises.
        onFinished: practice
          ? () => setTimeout(() => round.current === r && leaveGame("lobby"), 1500)
          : () => {
              setTurns((t) => new Map([...t, ...singers.map((id) => [id, (t.get(id) ?? 0) + 1] as const)]));
              setSung((s) => new Set([...s, song.summary.id]));
              // Får ikke alle plass samtidig, er det noen andre sin tur.
              if (here().length > MAX_PLAYERS) setChosen(null);
            },
      });
      round.current = r;
      if (!practice) lastSingers.current = singers;
      showRound(practice);
    } catch (e) {
      console.error(e);
      if (ctx.state !== "closed") void ctx.close();
      setError(startErrorText(e));
      setView({ v: practice ? "lobby" : "songs" });
    } finally {
      setBusy(false);
    }
  };
  /** Kalles rett fra klikket, som `startRoom`. */
  const runSync = async (next: "lobby" | "songs") => {
    syncAbort.current?.abort();
    const abort = (syncAbort.current = new AbortController());
    const ctx = new AudioContext({ latencyHint: "interactive" });
    setError(null);
    setView({ v: "sync", next, state: { s: "running" } });
    try {
      const result = await runSyncCheck(ctx, room.roster, abort.signal);
      if (!result || abort.signal.aborted) return;
      const speakerMs = applySync(room.roster, result);
      // Ny måling gjelder et nytt oppsett, så den gamle finjusteringen passer ikke lenger.
      changeSetup(speakerMs === null ? { asked: true } : { speakerMs, adjustMs: 0, asked: true });
      setView({ v: "sync", next, state: { s: "done", result } });
    } catch (e) {
      console.error(e);
      if (abort.signal.aborted) return;
      setError(startErrorText(e));
      setView({ v: "sync", next, state: { s: "offer" } });
    }
  };
  const leaveSync = (to: "lobby" | "songs") => {
    syncAbort.current?.abort();
    room.roster.allToLobby();
    changeSetup({ asked: true });
    setError(null);
    setView({ v: to });
  };
  const songOf = (id: string) => webSongs().find((s) => s.summary.id === id);
  const isConnected = useCallback(
    (id: string) => room.roster.players.find((p) => p.player.id === id)?.player.connected ?? true,
    [room],
  );
  const here = () => room.roster.players.filter((p) => p.player.connected).map((p) => p.player.id);

  switch (view.v) {
    case "lobby":
      return (
        <Lobby
          room={room}
          busy={busy}
          error={error}
          onSongs={() => {
            setError(null);
            setView(setup.asked ? { v: "songs" } : { v: "sync", next: "songs", state: { s: "offer" } });
          }}
          onPractice={() => void startRoom(practiceSong(), nextSingers(here(), turns), true)}
          onSync={() => {
            setError(null);
            setView({ v: "sync", next: "lobby", state: { s: "offer" } });
          }}
          onLocal={() => setView({ v: "local" })}
        />
      );
    case "sync":
      return (
        <SyncCheck
          room={room}
          state={view.state}
          error={error}
          next={view.next === "songs" ? uiText.lobby.velgSang : uiText.sangvalg.tilbake}
          onRun={() => void runSync(view.next)}
          onNext={() => leaveSync(view.next)}
        />
      );
    case "songs":
      return (
        <SongSelect
          room={room}
          songId={songId}
          group={group}
          onGroup={setGroup}
          sung={sung}
          turns={turns}
          onSong={(id) => {
            setSongId(id);
            // Den som hører på et utdrag og velger en ny sang, vil høre den nye.
            if (preview.id && preview.id !== id) togglePreview(id);
          }}
          previewing={preview.id === songId}
          onPreview={() => togglePreview(songId)}
          difficulty={difficulty}
          onDifficulty={setDifficulty}
          chosen={chosen}
          onChosen={setChosen}
          busy={busy}
          error={error}
          onBack={() => setView({ v: "lobby" })}
          onStart={(ids) => {
            lastLocal.current = false;
            void startRoom(songOf(songId), ids, false);
          }}
        />
      );
    case "local":
      return (
        <>
          <StartScreen
            backend={localBackend}
            preview={{ id: preview.id, toggle: togglePreview }}
            onStarted={() => {
              lastLocal.current = true;
              showRound(false);
            }}
          />
          <button class="corner-button" onClick={() => setView({ v: "lobby" })}>
            {uiText.sangvalg.tilbake}
          </button>
        </>
      );
    case "game": {
      const local = lastLocal.current && !view.practice;
      const back = () => leaveGame(view.practice ? "lobby" : local ? "local" : "songs");
      // «Syng igjen» gjelder dem som fortsatt er her.
      const again = () => {
        const ids = lastSingers.current.filter((id) => here().includes(id));
        if (ids.length) void startRoom(songOf(songId), ids, false);
        else back();
      };
      const connected = room.players.value.filter((p) => p.player.connected).map((p) => p.player);
      const nextIds = nextSingers(connected.map((p) => p.id), turns);
      const next = local || connected.length <= MAX_PLAYERS ? [] : connected.filter((p) => nextIds.includes(p.id));
      return (
        <>
          <GameScreen
            key={view.n}
            next={next}
            feed={view.feed}
            practice={view.practice}
            isConnected={local ? undefined : isConnected}
            onNewSong={back}
            onAgain={local ? undefined : again}
          />
          <ScreenTiming
            adjustMs={setup.adjustMs}
            onAdjust={(ms) => changeSetup({ adjustMs: Math.min(MAX_ADJUST_MS, Math.max(-MAX_ADJUST_MS, ms)) })}
          />
          <button class="corner-button in-game" onClick={back}>
            {view.practice ? uiText.sangvalg.tilbake : uiText.start.avslutt}
          </button>
        </>
      );
    }
  }
}

const ADJUST_STEP_MS = 40;

/** Finjustering av bildet mot lyden i rommet, mens sangen går. */
function ScreenTiming({ adjustMs, onAdjust }: { adjustMs: number; onAdjust: (ms: number) => void }) {
  const t = uiText.bildet;
  return (
    <div class="timing" role="group" aria-label={t.navn}>
      <span>{t.navn}</span>
      <button title={t.tidligereHjelp} onClick={() => onAdjust(adjustMs - ADJUST_STEP_MS)}>
        {t.tidligere}
      </button>
      <output>{adjustMs > 0 ? `+${adjustMs}` : adjustMs} ms</output>
      <button title={t.senereHjelp} onClick={() => onAdjust(adjustMs + ADJUST_STEP_MS)}>
        {t.senere}
      </button>
    </div>
  );
}
