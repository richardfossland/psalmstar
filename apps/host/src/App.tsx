import { useMemo, useState } from "preact/hooks";
import { api } from "./api";
import { createTauriFeed, isTauri, selectFeed } from "./feed";
import { DevBar } from "./screens/game/DevBar";
import { FullscreenButton } from "./screens/FullscreenButton";
import { GameScreen } from "./screens/game/GameScreen";
import { tauriBackend } from "./screens/start/backend";
import { StartScreen } from "./screens/start/StartScreen";
import { uiText } from "./uiText";
import { WebApp } from "./WebApp";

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
