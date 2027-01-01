// Storskjermen i nettleseren: lobby → lydsjekk → sangvalg → spill → avslutning.
import type { Difficulty } from "@psalmstar/protocol";
import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Arrange } from "./screens/arrange/Arrange";
import { CupScreen, roundName } from "./screens/cup/CupScreen";
import { ErrorBoundary } from "./ErrorBoundary";
import type { GameFeed } from "./feed";
import { HostRoom } from "./room/hostRoom";
import { PHONE_LATENCY_MS } from "./room/roster";
import { Finale } from "./screens/finale/Finale";
import { GameScreen } from "./screens/game/GameScreen";
import type { MatchHud, SoloHud } from "./screens/game/Hud";
import { ScreenTiming } from "./screens/game/ScreenTiming";
import { Lobby } from "./screens/lobby/Lobby";
import { Quiz } from "./screens/quiz/Quiz";
import { maxSingers, minPlayers, nextSingers, type PlayMode } from "./screens/songs/singers";
import { SongSelect } from "./screens/songs/SongSelect";
import { SoloSelect } from "./screens/solo/SoloSelect";
import { SoloSetup } from "./screens/solo/SoloSetup";
import { SyncCheck, type SyncState } from "./screens/sync/SyncCheck";
import { useWakeLock } from "./ui";
import { ballotFor } from "./web/party";
import { useVote } from "./web/useVote";
import { uiText } from "./uiText";
import { addQuiz, addVote, addRound, assignTeams, moveToOtherTeam, NEW_EVENING, readEvening, saveEvening, shuffleTeams, standings, teamTurn, turnsOf, type TeamId } from "./web/evening";
import { drawCup, matchOf, nextMatch, readCup, reportOf, saveCup, stepCup, type Cup, type Match } from "./web/cup";
import type { GroupId } from "./web/groups";
import { startRoomRound } from "./web/roomRound";
import { bestOf, readSolo, recordId, saveSolo, withRun, type SoloState } from "./web/solo";
import { startSoloRound } from "./web/soloRound";
import { MAX_MEDLEY, medley, MIN_MEDLEY, shorten, type MedleyPart } from "./web/medley";
import { usePreview } from "./web/preview";
import { practiceSong, webSongs, type WebSong } from "./web/songs";
import { applySync, runSyncCheck } from "./web/syncCheck";
import { useRound } from "./web/useRound";
import { useSound } from "./web/useSound";

type SyncNext = "lobby" | "songs" | "cup";
type View =
  | { v: "lobby" }
  | { v: "sync"; next: SyncNext; state: SyncState }
  /** `match`: salmen gjelder neste kamp i turneringen. */
  | { v: "songs"; match?: boolean }
  | { v: "cup" }
  | { v: "arrange" }
  /** `pause`: ett sitat mellom to salmer. */
  | { v: "quiz"; pause?: boolean }
  /** Vinduet og mikrofonen, eller sangvalget. */
  | { v: "solo"; step: "mic" | "songs" }
  | { v: "finale" }
  | { v: "game"; n: number; feed: GameFeed; practice: boolean; solo?: SoloHud; match?: Match; medley?: readonly MedleyPart[] };

const songOf = (id: string) => webSongs().find((s) => s.summary.id === id);

export function WebApp() {
  const room = useMemo(() => new HostRoom(), []);
  const [view, setView] = useState<View>({ v: "lobby" });
  const [songId, setSongId] = useState(() => webSongs()[0]?.summary.id ?? "");
  /** Sangene i potpurriet, eller `null` når det er én vanlig salme. */
  const [picks, setPicks] = useState<readonly string[] | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [group, setGroup] = useState<GroupId>("kjent");
  const [mode, setMode] = useState<PlayMode>("duel");
  /** Party i to lag, eller hver for seg. */
  const [partyTeams, setPartyTeams] = useState(true);
  const most = maxSingers(mode, partyTeams);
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
  const lastSong = useRef<WebSong | undefined>(undefined);
  const games = useRef(0);
  const [solo, setSolo] = useState(readSolo);
  useEffect(() => saveSolo(solo), [solo]);
  const changeSolo = (c: Partial<SoloState>) => setSolo((s) => ({ ...s, ...c }));
  const [cup, setCup] = useState(readCup);
  useEffect(() => saveCup(cup), [cup]);
  /** En turnering som ikke er ferdig, går foran vanlig sangvalg. */
  const mainView = (): View => (cup && !cup.view.champion ? { v: "cup" } : { v: "songs" });
  /** Er turneringen avsluttet imens, skal den ikke dukke opp igjen. */
  const cupStepped = (next: Cup) => setCup((c) => c && next);
  const cupNow = useRef(cup);
  cupNow.current = cup;
  /** Turneringen før kampen som vises, så den kan synges om igjen. */
  const cupBefore = useRef<Cup | null>(null);
  /** Mikrofonen er prøvd i denne fanen. */
  const micReady = useRef(false);

  const sound = useSound();
  const round = useRound(room.roster, sound.displayDelayMs, sound.melody);
  const vote = useVote(room, (won) => {
    const winners = room.roster.players.map((p) => p.player).filter((p) => won.includes(p.id));
    setEvening((e) => addVote(e, winners));
  });
  const syncAbort = useRef<AbortController | null>(null);
  const preview = usePreview();
  const step = view.v === "solo" ? view.step : "";
  useEffect(() => preview.stop, [view.v, step]); // også før mikrofonen prøves i solo
  const togglePreview = (id: string) => {
    const song = songOf(id);
    if (preview.id === id || !song) preview.stop();
    else preview.play(song);
  };

  /** Kalles rett fra klikket (Safari). Nettopp valgt sang spilles, om det ikke er slått av. */
  const browse = (id: string) => {
    setSongId(id);
    const song = songOf(id);
    if (!song || round.busy || preview.id === id) return;
    if (sound.setup.autoPreview || preview.id) preview.play(song);
  };
  /** Salmen slik den er valgt nå: hel eller kort. */
  const chosenSong = () => {
    const song = songOf(songId);
    return song && sound.setup.short ? shorten(song) : song;
  };
  const potpourri = useMemo(() => {
    const songs = (picks ?? []).flatMap((id) => songOf(id) ?? []);
    return songs.length >= MIN_MEDLEY ? medley(songs, sound.setup.short, uiText.potpurri.navn) : undefined;
  }, [picks, sound.setup.short]);
  const changePicks = (next: readonly string[] | null) => {
    if (round.busy) return;
    preview.stop();
    setPicks(next);
  };
  /** Trykk på en sang i lista. I et potpurri legges den til, eller tas bort. */
  const pick = (id: string) => {
    if (!picks) return browse(id);
    if (picks.includes(id)) return changePicks(picks.filter((x) => x !== id));
    if (round.busy || picks.length >= MAX_MEDLEY || !songOf(id)?.organ) return;
    setPicks([...picks, id]);
    browse(id);
  };
  const setAutoPreview = (autoPreview: boolean) => {
    sound.change({ autoPreview });
    const song = songOf(songId);
    if (!autoPreview) preview.stop();
    else if (song && !preview.id) preview.play(song);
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
  const hasPoints = standings(evening).length > 0;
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
    vote.end();
    round.stop();
    setView(to);
  };
  const showRound = (feed: GameFeed, practice: boolean, more: { solo?: SoloHud; match?: Match; medley?: readonly MedleyPart[] } = {}) => setView({ v: "game", n: ++games.current, feed, practice, ...more });

  const here = () => room.roster.players.filter((p) => p.player.connected).map((p) => p.player.id);

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const startRoom = async (song: WebSong | undefined, singers: string[], practice: boolean, team: TeamId = 0, match?: Match) => {
    if (!song || round.busy) return;
    // Orgelet improviserer overgangene på nytt hver gang, også når dere synger om igjen.
    if (song.medley) song = medley(song.medley.flatMap((m) => songOf(m.id) ?? []), !!song.short, song.summary.title);
    preview.stop();
    vote.end();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const how = practice || match ? "duel" : mode;
    const ids = song.medley?.map((m) => m.id) ?? [song.summary.id];
    if (match) cupBefore.current = cupNow.current;
    const r = await round.start(ctx, (base) =>
      startRoomRound(ctx, room.roster, {
        ...base,
        song,
        singers,
        difficulty: practice ? "easy" : difficulty,
        mode: how,
        partyTeams,
        practice,
        onFinished: practice
          ? // Bare hvis prøvelinja fortsatt er det som vises.
            () => setTimeout(() => round.round.current === r && go({ v: "lobby" }), 1500)
          : ({ results, together }, players, party) => {
              before.current = latest.current;
              setEvening((k) => addRound(k, { songIds: ids, mode: how, players, results, together, team }));
              for (const id of ids) room.roster.fulfil(id);
              if (match && cupBefore.current) void stepCup(cupBefore.current, reportOf(match, results)).then(cupStepped, round.report);
              // Får ikke alle plass samtidig, er det noen andre sin tur.
              if (!match && here().length > most) setChosen(null);
              if (party) vote.begin(ballotFor(party, players, here()));
            },
      }),
    );
    if (!r) {
      // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
      setView((v) => (v.v === "game" ? (practice ? { v: "lobby" } : { v: "songs", match: !!match }) : v));
      return;
    }
    if (!practice) {
      lastSingers.current = singers;
      lastSong.current = song;
    }
    vote.clear();
    setSingingTeam(how === "teams" ? team : null);
    showRound(r.feed, practice, { match, medley: song.medley });
  };

  /** Kalles rett fra klikket, som `startRoom`. */
  const startSolo = async () => {
    const song = chosenSong();
    if (!song || round.busy) return;
    preview.stop();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const best = bestOf(solo, recordId(song), difficulty);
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
        onFinished: (run) => setSolo((s) => withRun(s, recordId(song), difficulty, run)),
      }),
    );
    if (r) showRound(r.feed, false, { solo: { best, pace, onMic: () => go({ v: "solo", step: "mic" }) } });
    // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
    else setView((v) => (v.v === "game" ? { v: "solo", step: "songs" } : v));
  };

  /** Kalles rett fra klikket, som `startRoom`. */
  const runSync = async (next: SyncNext) => {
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
  const openSync = (next: SyncNext) => {
    round.setError(null);
    go({ v: "sync", next, state: { s: "offer" } });
  };
  const leaveSync = (to: SyncNext) => {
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

  const upcoming = nextMatch(cup);
  // De to som skal synge nå, får beskjed på mobilen.
  const calling = view.v === "cup" || (view.v === "songs" && view.match) ? upcoming?.ids.join() : undefined;
  useEffect(() => {
    if (!calling || !upcoming || !cup) return;
    const runde = uiText.turnering.runder[cup.view.kinds[upcoming.match.id.round]!].bestemt;
    const name = (id: string) => room.roster.players.find((p) => p.player.id === id)?.player.name ?? cup.entrants.find((e) => e.id === id)!.name;
    const [a, b] = upcoming.ids;
    for (const [id, other] of [[a, b], [b, a]] as const)
      room.roster.setScreen(id, { screen: "waiting", message: uiText.turnering.mobil.replace("{navn}", () => name(other)).replace("{runde}", runde) });
    return () => {
      for (const id of [a, b]) if (room.roster.players.find((p) => p.player.id === id)?.screen.screen === "waiting") room.roster.setScreen(id, { screen: "lobby" });
    };
  }, [calling, upcoming?.match.id.round]);

  const screen = (): ComponentChildren => {
    const match = view.v === "songs" && view.match ? upcoming : null;
    switch (view.v) {
      case "lobby":
        return (
          <Lobby
            room={room}
            busy={round.busy}
            error={round.error}
            onSongs={() => {
              const to = mainView();
              if (!sound.setup.asked) return openSync(to.v === "cup" ? "cup" : "songs");
              round.setError(null);
              go(to);
            }}
            onCup={() => {
              if (!sound.setup.asked) return openSync("cup");
              round.setError(null);
              go({ v: "cup" });
            }}
            onArrange={() => go({ v: "arrange" })}
            onQuiz={() => go({ v: "quiz" })}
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
            next={view.next === "songs" ? uiText.lobby.velgSang : view.next === "cup" ? uiText.turnering.tilTurnering : uiText.sangvalg.tilbake}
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
            partyTeams={partyTeams}
            onPartyTeams={(on) => {
              setPartyTeams(on);
              setChosen(null);
            }}
            onMode={(m) => {
              setMode(m);
              setChosen(null);
            }}
            onMove={(id) => setEvening((e) => moveToOtherTeam(e, id))}
            onShuffle={() => setEvening((e) => shuffleTeams(e, here()))}
            onFinale={openFinale}
            turns={turns}
            onSong={match ? browse : pick}
            short={sound.setup.short}
            onShort={(short) => sound.change({ short })}
            picks={picks}
            onPicks={changePicks}
            medley={potpourri}
            previewing={preview.id === songId}
            onPreview={() => togglePreview(songId)}
            autoPreview={sound.setup.autoPreview}
            onAutoPreview={setAutoPreview}
            melody={sound.setup.melody}
            onMelody={(melody) => sound.change({ melody })}
            difficulty={difficulty}
            onDifficulty={setDifficulty}
            chosen={chosen}
            onChosen={setChosen}
            busy={round.busy}
            error={round.error}
            match={match ? { label: roundName(cup?.view.kinds[match.match.id.round]), ids: match.ids } : undefined}
            onBack={() => go({ v: match ? "cup" : "lobby" })}
            onStart={(singers) => {
              // Rekkefølgen fra oppsettet: den øverste står til venstre.
              if (match) void startRoom(chosenSong(), match.ids, false, 0, match.match);
              else void startRoom(picks ? potpourri : chosenSong(), singers, false, teamTurn(evening, here()));
            }}
          />
        );
      case "arrange":
        return <Arrange onBack={() => go({ v: "lobby" })} />;
      case "quiz":
        return <Quiz room={room} pause={!!view.pause} auto={sound.setup.autoQuiz} onAuto={(autoQuiz) => sound.change({ autoQuiz })} onRight={(right) => setEvening((e) => addQuiz(e, right))} onSongs={() => go(mainView())} onBack={() => go({ v: "lobby" })} />;
      case "cup":
        return (
          <CupScreen
            cup={cup}
            here={connected}
            turns={turns}
            onDraw={(players) => {
              round.setError(null);
              drawCup(players).then(setCup, round.report);
            }}
            onStep={(s) => cup && void stepCup(cup, s).then(cupStepped, round.report)}
            onSing={() => {
              round.setError(null);
              go({ v: "songs", match: true });
            }}
            onEnd={() => setCup(null)}
            onBack={() => go({ v: "lobby" })}
            error={round.error}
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
              setCup(null);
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
            onSong={browse}
            short={sound.setup.short}
            onShort={(short) => sound.change({ short })}
            group={group}
            onGroup={setGroup}
            difficulty={difficulty}
            onDifficulty={setDifficulty}
            previewing={preview.id === songId}
            onPreview={() => togglePreview(songId)}
            autoPreview={sound.setup.autoPreview}
            onAutoPreview={setAutoPreview}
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

  const matchHud = ({ id }: Match): MatchHud => {
    const t = uiText.turnering;
    if (!cup) return { label: "", outcome: "" };
    const label = roundName(cup.view.kinds[id.round]);
    const m = matchOf(cup, id);
    if (m.scoreA === null) return { label, outcome: "" };
    if (!m.winner) return { label, outcome: t.uavgjort };
    const name = connected.find((p) => p.id === m.winner)?.name ?? cup.entrants.find((e) => e.id === m.winner)?.name ?? "";
    const next = cup.view.kinds[id.round + 1];
    return { label, outcome: (next ? t.videre.replace("{runde}", t.runder[next].bestemt) : t.vant).replace("{navn}", () => name) };
  };

  const game = (g: Extract<View, { v: "game" }>) => {
    const alone = g.solo !== undefined;
    const back = () => go(g.match ? { v: "cup" } : alone ? { v: "solo", step: "songs" } : { v: g.practice ? "lobby" : "songs" });
    const quizNext = sound.setup.autoQuiz && !alone && !g.match && !g.practice && ids.length > 0;
    // «Syng igjen» gjelder dem som fortsatt er her.
    const again = () => {
      if (g.match) {
        // Omkampen erstatter resultatet som står.
        if (lastSingers.current.some((id) => !ids.includes(id)) || !cupBefore.current) return back();
        setCup(cupBefore.current);
        cupNow.current = cupBefore.current;
        void startRoom(lastSong.current, lastSingers.current, false, 0, g.match);
        return;
      }
      const left = lastSingers.current.filter((id) => ids.includes(id));
      if (left.length >= minPlayers(mode)) void startRoom(lastSong.current, left, false);
      else back();
    };
    const nextTeam = teamTurn(evening, ids);
    const nextIds = mode === "teams" ? nextSingers(ids.filter((id) => evening.teamOf[id] === nextTeam), turns) : nextSingers(ids, turns, most);
    const next = alone || g.match || (mode !== "teams" && connected.length <= most) ? [] : connected.filter((p) => nextIds.includes(p.id));
    return (
      <>
        <GameScreen
          key={g.n}
          next={next}
          solo={g.solo}
          medley={g.medley}
          match={g.match && matchHud(g.match)}
          evening={alone || g.match ? undefined : evening}
          before={before.current}
          vote={vote.text}
          team={singingTeam === null ? undefined : uiText.lag[singingTeam]}
          onFinale={alone || g.match ? undefined : openFinale}
          onQuiz={alone || g.match ? undefined : () => go({ v: "quiz" })}
          feed={g.feed}
          practice={g.practice}
          isConnected={alone ? undefined : isConnected}
          onNewSong={quizNext ? () => go({ v: "quiz", pause: true }) : back}
          // Lagene synger annenhver gang, så da er det ingen omkamp på samme lag.
          onAgain={alone ? () => void startSolo() : singingTeam !== null ? undefined : again}
        />
        <ScreenTiming adjustMs={sound.setup.adjustMs} onAdjust={sound.adjust} />
        <button class="corner-button in-game" onClick={back}>
          {g.practice ? uiText.sangvalg.tilbake : g.match ? uiText.turnering.tilTurnering : uiText.start.avslutt}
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
  const t = uiText.lobby;
  // Har alle falt ut (stengt rom, nettet borte), står koden her, så ingen må lete etter lobbyen.
  const empty = link === "open" && room.players.value.length > 0 && !ids.length;
  const notice = link === "lost" ? t.brutt : link === "replaced" ? t.overtatt : link === "failed" ? t.feilet : empty ? t.ingenHer.replace("{kode}", room.code.value ?? "") : "";
  return (
    <>
      <ErrorBoundary key={view.v === "game" ? `game${view.n}` : view.v} onReload={reload} onBack={() => go(view.v === "game" ? (view.match ? { v: "cup" } : view.solo ? { v: "solo", step: "songs" } : { v: "songs" }) : { v: "lobby" })}>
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
        notice && (
          <div class="notice-bar" role="status">
            {notice}
          </div>
        )
      )}
    </>
  );
}
