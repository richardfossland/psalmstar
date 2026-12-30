// Storskjermen i nettleseren: lobby → lydsjekk → sangvalg → spill → avslutning.
import type { Difficulty } from "@psalmstar/protocol";
import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ErrorBoundary } from "./ErrorBoundary";
import type { GameFeed } from "./feed";
import { HostRoom } from "./room/hostRoom";
import { PHONE_LATENCY_MS } from "./room/roster";
import { Finale } from "./screens/finale/Finale";
import { GameScreen } from "./screens/game/GameScreen";
import { ScreenTiming } from "./screens/game/ScreenTiming";
import { Lobby } from "./screens/lobby/Lobby";
import { maxSingers, minPlayers, nextSingers, type PlayMode } from "./screens/songs/singers";
import { SongSelect } from "./screens/songs/SongSelect";
import { StartScreen } from "./screens/start/StartScreen";
import { SyncCheck, type SyncState } from "./screens/sync/SyncCheck";
import { useWakeLock } from "./ui";
import { uiText } from "./uiText";
import { createWebBackend } from "./web/backend";
import { addRound, assignTeams, moveToOtherTeam, NEW_EVENING, readEvening, saveEvening, shuffleTeams, standings, teamTurn, turnsOf, type TeamId } from "./web/evening";
import type { GroupId } from "./web/groups";
import { usePreview } from "./web/preview";
import { practiceSong, webSongs, type WebSong } from "./web/songs";
import { applySync, runSyncCheck } from "./web/syncCheck";
import { useRound } from "./web/useRound";
import { useSound } from "./web/useSound";

type View =
  | { v: "lobby" }
  | { v: "sync"; next: "lobby" | "songs"; state: SyncState }
  | { v: "songs" }
  | { v: "local" }
  | { v: "finale" }
  | { v: "game"; n: number; feed: GameFeed; practice: boolean };

const songOf = (id: string) => webSongs().find((s) => s.summary.id === id);

export function WebApp() {
  const room = useMemo(() => new HostRoom(), []);
  const [view, setView] = useState<View>({ v: "lobby" });
  const [songId, setSongId] = useState(() => webSongs()[0]?.summary.id ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [group, setGroup] = useState<GroupId>("kjent");
  const [mode, setMode] = useState<PlayMode>("duel");
  /** Poeng, lag og hvem som har sunget, siden kvelden startet. */
  const [evening, setEvening] = useState(readEvening);
  useEffect(() => saveEvening(evening), [evening]);
  const turns = turnsOf(evening);
  /** Kvelden før den siste salmen. */
  const before = useRef(evening);
  const latest = useRef(evening);
  latest.current = evening;
  /** Laget som synger i runden som vises. `null` når det ikke er lagspill. */
  const [singingTeam, setSingingTeam] = useState<TeamId | null>(null);
  const lastSingers = useRef<string[]>([]);
  const games = useRef(0);
  /** Den siste runden ble startet uten mobiler. */
  const lastLocal = useRef(false);

  const sound = useSound();
  const round = useRound(room.roster, sound.displayDelayMs, sound.melody);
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
    room.roster.startLatencyMs = PHONE_LATENCY_MS + sound.setup.speakerMs;
    void room.start();
    // Hent motoren mens folk blir med, så «Syng!» ikke er avhengig av nettet akkurat da.
    import("./web/round").then((m) => m.loadScoring()).catch(() => {});
    return () => room.stop();
  }, [room]);

  // Lukkes fanen, er poengene borte. Nettleseren spør først.
  const reloading = useRef(false);
  const hasPoints = evening.singers.length > 0;
  useEffect(() => {
    if (!hasPoints) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (!reloading.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [hasPoints]);
  const reload = () => {
    reloading.current = true;
    location.reload();
  };

  /** Bytter skjerm. Det som går eller lastes, stoppes, så det ikke dukker opp senere. */
  const go = (to: View) => {
    round.stop();
    setView(to);
  };
  const showRound = (feed: GameFeed, practice: boolean) => setView({ v: "game", n: ++games.current, feed, practice });

  const localBackend = useMemo(
    () => {
      let life: AbortSignal | undefined;
      return createWebBackend(
        () => {
          const o = round.begin();
          life = o.signal;
          return o;
        },
        (r) => {
          if (life?.aborted) return false;
          round.adopt(r);
          return true;
        },
      );
    },
    [],
  );

  const here = () => room.roster.players.filter((p) => p.player.connected).map((p) => p.player.id);

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const startRoom = async (song: WebSong | undefined, singers: string[], practice: boolean, team: TeamId = 0) => {
    if (!song || round.busy) return;
    preview.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const r = await round.start(ctx, {
      song,
      singers,
      difficulty: practice ? "easy" : difficulty,
      mode: practice ? "duel" : mode,
      practice,
      onFinished: practice
        ? // Bare hvis prøvelinja fortsatt er det som vises.
          () => setTimeout(() => round.round.current === r && go({ v: "lobby" }), 1500)
        : ({ results, together }, players) => {
            before.current = latest.current;
            setEvening((k) => addRound(k, { songId: song.summary.id, mode, players, results, together, team }));
            room.roster.fulfil(song.summary.id);
            // Får ikke alle plass samtidig, er det noen andre sin tur.
            if (here().length > maxSingers(mode)) setChosen(null);
          },
    });
    if (!r) {
      // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
      setView((v) => (v.v === "game" ? { v: practice ? "lobby" : "songs" } : v));
      return;
    }
    if (!practice) lastSingers.current = singers;
    setSingingTeam(!practice && mode === "teams" ? team : null);
    showRound(r.feed, practice);
  };

  /** Kalles rett fra klikket, som `startRoom`. */
  const runSync = async (next: "lobby" | "songs") => {
    syncAbort.current?.abort();
    const abort = (syncAbort.current = new AbortController());
    const ctx = new AudioContext({ latencyHint: "interactive" });
    round.setError(null);
    setView({ v: "sync", next, state: { s: "running" } });
    try {
      const result = await runSyncCheck(ctx, room.roster, abort.signal);
      if (!result || abort.signal.aborted) return;
      const speakerMs = applySync(room.roster, result);
      // Ny måling gjelder et nytt oppsett, så den gamle finjusteringen passer ikke lenger.
      sound.change(speakerMs === null ? { asked: true } : { speakerMs, adjustMs: 0, asked: true });
      setView({ v: "sync", next, state: { s: "done", result } });
    } catch (e) {
      if (abort.signal.aborted) return;
      round.report(e);
      setView({ v: "sync", next, state: { s: "offer" } });
    }
  };
  const openSync = (next: "lobby" | "songs") => {
    round.setError(null);
    go({ v: "sync", next, state: { s: "offer" } });
  };
  const leaveSync = (to: "lobby" | "songs") => {
    syncAbort.current?.abort();
    room.roster.allToLobby();
    sound.change({ asked: true });
    round.setError(null);
    go({ v: to });
  };

  const isConnected = useCallback(
    (id: string) => room.roster.players.find((p) => p.player.id === id)?.player.connected ?? true,
    [room],
  );
  const connected = room.players.value.filter((p) => p.player.connected).map((p) => p.player);
  const ids = connected.map((p) => p.id);
  // Alle som er her, har et lag, også de som kommer sent.
  useEffect(() => {
    if (mode === "teams") setEvening((e) => assignTeams(e, ids));
  }, [mode, ids.join()]);

  const openFinale = () => {
    go({ v: "finale" });
    room.roster.allToLobby();
    // Mobilene viser hver sin samlede poengsum mens storskjermen feirer.
    const rows = standings(evening);
    const equal = rows.every((s) => s.place === 1);
    for (const s of rows)
      room.roster.setScreen(s.id, { screen: "result", score: s.points, title: uiText.kvelden.mobil, place: equal ? null : s.place });
  };

  const screen = (): ComponentChildren => {
    switch (view.v) {
      case "lobby":
        return (
          <Lobby
            room={room}
            busy={round.busy}
            error={round.error}
            onSongs={() => {
              if (!sound.setup.asked) return openSync("songs");
              round.setError(null);
              go({ v: "songs" });
            }}
            onPractice={() => void startRoom(practiceSong(), nextSingers(here(), turns), true)}
            onSync={() => openSync("lobby")}
            onLocal={() => go({ v: "local" })}
          />
        );
      case "sync":
        return (
          <SyncCheck
            room={room}
            state={view.state}
            error={round.error}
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
            evening={evening}
            mode={mode}
            onMode={(m) => {
              setMode(m);
              setChosen(null);
            }}
            onMove={(id) => setEvening((e) => moveToOtherTeam(e, id))}
            onShuffle={() => setEvening((e) => shuffleTeams(e, here()))}
            onFinale={openFinale}
            turns={turns}
            onSong={(id) => {
              setSongId(id);
              // Den som hører på et utdrag og velger en ny sang, vil høre den nye.
              if (preview.id && preview.id !== id) togglePreview(id);
            }}
            previewing={preview.id === songId}
            onPreview={() => togglePreview(songId)}
            melody={sound.setup.melody}
            onMelody={(melody) => sound.change({ melody })}
            difficulty={difficulty}
            onDifficulty={setDifficulty}
            chosen={chosen}
            onChosen={setChosen}
            busy={round.busy}
            error={round.error}
            onBack={() => go({ v: "lobby" })}
            onStart={(singers) => {
              lastLocal.current = false;
              void startRoom(songOf(songId), singers, false, teamTurn(evening, here()));
            }}
          />
        );
      case "finale":
        return (
          <Finale
            evening={evening}
            onMore={() => {
              room.roster.allToLobby();
              go({ v: "songs" });
            }}
            onNew={() => {
              setEvening(NEW_EVENING);
              setChosen(null);
              room.roster.forgetGone();
              room.roster.allToLobby();
              go({ v: "lobby" });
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
                if (round.round.current) showRound(round.round.current.feed, false);
              }}
            />
            <button class="corner-button" onClick={() => go({ v: "lobby" })}>
              {uiText.sangvalg.tilbake}
            </button>
          </>
        );
      case "game":
        return game(view);
    }
  };

  const game = (g: Extract<View, { v: "game" }>) => {
    const local = lastLocal.current && !g.practice;
    const back = () => go({ v: g.practice ? "lobby" : local ? "local" : "songs" });
    // «Syng igjen» gjelder dem som fortsatt er her.
    const again = () => {
      const left = lastSingers.current.filter((id) => ids.includes(id));
      if (left.length >= minPlayers(mode)) void startRoom(songOf(songId), left, false);
      else back();
    };
    const nextTeam = teamTurn(evening, ids);
    const nextIds = mode === "teams" ? nextSingers(ids.filter((id) => evening.teamOf[id] === nextTeam), turns) : nextSingers(ids, turns, maxSingers(mode));
    const next = local || (mode !== "teams" && connected.length <= maxSingers(mode)) ? [] : connected.filter((p) => nextIds.includes(p.id));
    return (
      <>
        <GameScreen
          key={g.n}
          next={next}
          evening={local ? undefined : evening}
          before={before.current}
          team={singingTeam === null ? undefined : uiText.lag[singingTeam]}
          onFinale={local ? undefined : openFinale}
          feed={g.feed}
          practice={g.practice}
          isConnected={local ? undefined : isConnected}
          onNewSong={back}
          // Lagene synger annenhver gang, så da er det ingen omkamp på samme lag.
          onAgain={local || singingTeam !== null ? undefined : again}
        />
        <ScreenTiming adjustMs={sound.setup.adjustMs} onAdjust={sound.adjust} />
        <button class="corner-button in-game" onClick={back}>
          {g.practice ? uiText.sangvalg.tilbake : uiText.start.avslutt}
        </button>
        {round.stalled && (
          <div class="overlay">
            <div class="message" role="alert">
              <h1>{uiText.avbrutt.tittel}</h1>
              <p>{uiText.avbrutt.tekst}</p>
              <div>
                <button class="primary" onClick={() => round.round.current?.resume()}>
                  {uiText.avbrutt.fortsett}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  const link = room.status.value;
  return (
    <>
      <ErrorBoundary key={view.v === "game" ? `game${view.n}` : view.v} onReload={reload} onBack={() => go({ v: view.v === "game" ? "songs" : "lobby" })}>
        {screen()}
      </ErrorBoundary>
      {round.outdated ? (
        <div class="notice-bar" role="alert">
          {uiText.feil.utdatert}
          <button onClick={reload}>{uiText.feil.lastPaaNytt}</button>
        </div>
      ) : (
        view.v !== "lobby" &&
        view.v !== "local" &&
        (link === "lost" || link === "replaced") && (
          <div class="notice-bar" role="status">
            {link === "lost" ? uiText.lobby.brutt : uiText.lobby.overtatt}
          </div>
        )
      )}
    </>
  );
}
