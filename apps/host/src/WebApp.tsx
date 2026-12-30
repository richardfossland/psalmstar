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
import type { SoloHud } from "./screens/game/Hud";
import { ScreenTiming } from "./screens/game/ScreenTiming";
import { Lobby } from "./screens/lobby/Lobby";
import { maxSingers, minPlayers, nextSingers, type PlayMode } from "./screens/songs/singers";
import { SongSelect } from "./screens/songs/SongSelect";
import { SoloSelect } from "./screens/solo/SoloSelect";
import { SoloSetup } from "./screens/solo/SoloSetup";
import { SyncCheck, type SyncState } from "./screens/sync/SyncCheck";
import { useWakeLock } from "./ui";
import { uiText } from "./uiText";
import { addRound, assignTeams, moveToOtherTeam, NEW_EVENING, readEvening, saveEvening, shuffleTeams, standings, teamTurn, turnsOf, type TeamId } from "./web/evening";
import type { GroupId } from "./web/groups";
import { startRoomRound } from "./web/roomRound";
import { bestOf, readSolo, saveSolo, withRun, type SoloState } from "./web/solo";
import { startSoloRound } from "./web/soloRound";
import { usePreview } from "./web/preview";
import { practiceSong, webSongs, type WebSong } from "./web/songs";
import { applySync, runSyncCheck } from "./web/syncCheck";
import { useRound } from "./web/useRound";
import { useSound } from "./web/useSound";

type View =
  | { v: "lobby" }
  | { v: "sync"; next: "lobby" | "songs"; state: SyncState }
  | { v: "songs" }
  /** Vinduet og mikrofonen, eller sangvalget. */
  | { v: "solo"; step: "mic" | "songs" }
  | { v: "finale" }
  | { v: "game"; n: number; feed: GameFeed; practice: boolean; solo?: SoloHud };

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
  const [solo, setSolo] = useState(readSolo);
  useEffect(() => saveSolo(solo), [solo]);
  const changeSolo = (c: Partial<SoloState>) => setSolo((s) => ({ ...s, ...c }));
  /** Mikrofonen er prøvd i denne fanen. */
  const micReady = useRef(false);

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
  const showRound = (feed: GameFeed, practice: boolean, solo?: SoloHud) => setView({ v: "game", n: ++games.current, feed, practice, solo });

  const here = () => room.roster.players.filter((p) => p.player.connected).map((p) => p.player.id);

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const startRoom = async (song: WebSong | undefined, singers: string[], practice: boolean, team: TeamId = 0) => {
    if (!song || round.busy) return;
    preview.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const r = await round.start(ctx, (base) =>
      startRoomRound(ctx, room.roster, {
        ...base,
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
      }),
    );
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
  const startSolo = async () => {
    const song = songOf(songId);
    if (!song || round.busy) return;
    preview.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const best = bestOf(solo, songId, difficulty);
    const pace: SoloHud["pace"] = { current: null };
    const r = await round.start(ctx, (base) =>
      startSoloRound(ctx, {
        ...base,
        song,
        difficulty,
        solo,
        best,
        onPace: (diff) => (pace.current = diff),
        onLatency: (latencyMs) => changeSolo({ latencyMs }),
        onFinished: (run) => setSolo((s) => withRun(s, song.summary.id, difficulty, run)),
      }),
    );
    if (r) showRound(r.feed, false, { best, pace, onMic: () => go({ v: "solo", step: "mic" }) });
    // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
    else setView((v) => (v.v === "game" ? { v: "solo", step: "songs" } : v));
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
            onSolo={() => {
              round.setError(null);
              go({ v: "solo", step: micReady.current ? "songs" : "mic" });
            }}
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
      case "solo":
        return view.step === "mic" ? (
          <SoloSetup
            solo={solo}
            onChange={changeSolo}
            auto={micReady.current}
            onReady={() => {
              micReady.current = true;
              go({ v: "solo", step: "songs" });
            }}
            onBack={() => go({ v: "lobby" })}
          />
        ) : (
          <SoloSelect
            solo={solo}
            songId={songId}
            onSong={setSongId}
            group={group}
            onGroup={setGroup}
            difficulty={difficulty}
            onDifficulty={setDifficulty}
            previewing={preview.id === songId}
            onPreview={() => togglePreview(songId)}
            melody={sound.setup.melody}
            onMelody={(melody) => sound.change({ melody })}
            onMic={() => go({ v: "solo", step: "mic" })}
            onBack={() => go({ v: "lobby" })}
            onStart={() => void startSolo()}
            busy={round.busy}
            error={round.error}
          />
        );
      case "game":
        return game(view);
    }
  };

  const game = (g: Extract<View, { v: "game" }>) => {
    const alone = g.solo !== undefined;
    const back = () => go(alone ? { v: "solo", step: "songs" } : { v: g.practice ? "lobby" : "songs" });
    // «Syng igjen» gjelder dem som fortsatt er her.
    const again = () => {
      const left = lastSingers.current.filter((id) => ids.includes(id));
      if (left.length >= minPlayers(mode)) void startRoom(songOf(songId), left, false);
      else back();
    };
    const nextTeam = teamTurn(evening, ids);
    const nextIds = mode === "teams" ? nextSingers(ids.filter((id) => evening.teamOf[id] === nextTeam), turns) : nextSingers(ids, turns, maxSingers(mode));
    const next = alone || (mode !== "teams" && connected.length <= maxSingers(mode)) ? [] : connected.filter((p) => nextIds.includes(p.id));
    return (
      <>
        <GameScreen
          key={g.n}
          next={next}
          solo={g.solo}
          evening={alone ? undefined : evening}
          before={before.current}
          team={singingTeam === null ? undefined : uiText.lag[singingTeam]}
          onFinale={alone ? undefined : openFinale}
          feed={g.feed}
          practice={g.practice}
          isConnected={alone ? undefined : isConnected}
          onNewSong={back}
          // Lagene synger annenhver gang, så da er det ingen omkamp på samme lag.
          onAgain={alone ? () => void startSolo() : singingTeam !== null ? undefined : again}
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
      <ErrorBoundary key={view.v === "game" ? `game${view.n}` : view.v} onReload={reload} onBack={() => go(view.v === "game" ? (view.solo ? { v: "solo", step: "songs" } : { v: "songs" }) : { v: "lobby" })}>
        {screen()}
      </ErrorBoundary>
      {round.outdated ? (
        <div class="notice-bar" role="alert">
          {uiText.feil.utdatert}
          <button onClick={reload}>{uiText.feil.lastPaaNytt}</button>
        </div>
      ) : (
        view.v !== "lobby" &&
        view.v !== "solo" &&
        !(view.v === "game" && view.solo) &&
        (link === "lost" || link === "replaced") && (
          <div class="notice-bar" role="status">
            {link === "lost" ? uiText.lobby.brutt : uiText.lobby.overtatt}
          </div>
        )
      )}
    </>
  );
}
