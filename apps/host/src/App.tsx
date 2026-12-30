import type { Difficulty } from "@psalmstar/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "./api";
import { createTauriFeed, isTauri, selectFeed, type GameFeed } from "./feed";
import { HostRoom } from "./room/hostRoom";
import { DevBar } from "./screens/game/DevBar";
import { GameScreen } from "./screens/game/GameScreen";
import { Lobby } from "./screens/lobby/Lobby";
import { pickSingers, SongSelect } from "./screens/songs/SongSelect";
import { tauriBackend } from "./screens/start/backend";
import { StartScreen } from "./screens/start/StartScreen";
import { useWakeLock } from "./ui";
import { uiText } from "./uiText";
import { createWebBackend, startErrorText } from "./web/backend";
import { startRoomRound } from "./web/roomRound";
import type { WebRound } from "./web/round";
import { practiceSong, webSongs, type WebSong, withSound, type Sound } from "./web/songs";

// Tre måter å kjøre storskjermen på:
// - Tauri-appen (parkert): sangvalg → HostEvent-er fra Rust.
// - Nettleser (web-app): lobby med QR → mobilene synger → lyd og poeng i nettleseren (WASM).
//   «Syng uten mobil» gir sangvalget fra W1 med mikrofonen på PC-en.
// - `?feed=fake`: bare spillskjermen med falsk sanger i TypeScript, til utvikling av skjermen.
export function App() {
  const q = new URLSearchParams(location.search);
  if (q.get("feed") === "fake") return <DemoApp />;
  return isTauri() ? <LiveApp /> : <WebApp />;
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

type View = { v: "lobby" } | { v: "songs" } | { v: "local" } | { v: "game"; n: number; feed: GameFeed; practice: boolean };

function WebApp() {
  const room = useMemo(() => new HostRoom(), []);
  const [view, setView] = useState<View>({ v: "lobby" });
  const [songId, setSongId] = useState(() => webSongs()[0]?.summary.id ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [sound, setSound] = useState<Sound>("orgel");
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const round = useRef<WebRound | null>(null);
  const lastSingers = useRef<string[]>([]);
  const games = useRef(0);
  /** Den siste runden ble startet uten mobiler. */
  const lastLocal = useRef(false);

  useWakeLock();
  useEffect(() => {
    void room.start();
    return () => room.stop();
  }, [room]);

  const localBackend = useMemo(
    () =>
      createWebBackend((r) => {
        round.current?.stop();
        round.current = r;
      }),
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
        // Bare hvis prøvelinja fortsatt er det som vises.
        onFinished: practice ? () => setTimeout(() => round.current === r && leaveGame("lobby"), 1500) : undefined,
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
  const songOf = (id: string) => {
    const song = webSongs().find((s) => s.summary.id === id);
    return song && withSound(song, sound);
  };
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
            setView({ v: "songs" });
          }}
          onPractice={() => void startRoom(practiceSong(), pickSingers(here(), null), true)}
          onLocal={() => setView({ v: "local" })}
        />
      );
    case "songs":
      return (
        <SongSelect
          room={room}
          songId={songId}
          onSong={setSongId}
          difficulty={difficulty}
          onDifficulty={setDifficulty}
          sound={sound}
          onSound={setSound}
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
      return (
        <>
          <GameScreen
            key={view.n}
            feed={view.feed}
            practice={view.practice}
            isConnected={local ? undefined : isConnected}
            onNewSong={back}
            onAgain={local ? undefined : again}
          />
          <button class="corner-button in-game" onClick={back}>
            {view.practice ? uiText.sangvalg.tilbake : uiText.start.avslutt}
          </button>
        </>
      );
    }
  }
}
