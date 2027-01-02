// Storskjermen i nettleseren: lobby → lydsjekk → spillemåte → salme → spill → avslutning.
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
import { Help } from "./screens/menu/Help";
import type { Bar } from "./screens/menu/Menu";
import { PartyWho, What } from "./screens/menu/What";
import { Quiz, QuizIntro } from "./screens/quiz/Quiz";
import { maxSingers, minPlayers, nextSingers, type PlayMode } from "./screens/songs/singers";
import { START, type Step } from "./screens/songs/SongMenu";
import { SongSelect } from "./screens/songs/SongSelect";
import { SoloSelect } from "./screens/solo/SoloSelect";
import { SoloSetup } from "./screens/solo/SoloSetup";
import { SyncCheck, type SyncState } from "./screens/sync/SyncCheck";
import { Sure, useWakeLock } from "./ui";
import { ballotFor } from "./web/party";
import { useVote } from "./web/useVote";
import { uiText } from "./uiText";
import { addQuiz, addVote, addRound, assignTeams, finaleScreens, moveToOtherTeam, NEW_EVENING, readEvening, redoRound, saveEvening, shuffleTeams, standings, teamTurn, turnsOf, undoRound, type TeamId } from "./web/evening";
import { drawCup, matchOf, nextMatch, readCup, reportOf, saveCup, stepCup, type Cup, type Match } from "./web/cup";
import { startRoomRound } from "./web/roomRound";
import { LEVEL } from "./web/roundSetup";
import { audioSession } from "./web/audioSession";
import { bestOf, readSolo, recordId, saveSolo, withRun, type SoloState } from "./web/solo";
import { startSoloRound } from "./web/soloRound";
import { MAX_MEDLEY, medley, MIN_MEDLEY, shorten, singableLines, type MedleyPart } from "./web/medley";
import { usePreview } from "./web/preview";
import { practiceSong, webSongs, type WebSong } from "./web/songs";
import { applySync, runSyncCheck } from "./web/syncCheck";
import { useRound } from "./web/useRound";
import { useSound } from "./web/useSound";

type View =
  | { v: "lobby" }
  /** «Hva vil dere gjøre?» `party`: to lag eller alle mot alle. */
  | { v: "what"; party?: boolean }
  /** `next`: dit man går etterpå. */
  | { v: "sync"; next: View; state: SyncState }
  /** `match`: salmen gjelder neste kamp i turneringen. */
  | { v: "songs"; who: "room" | "match" | "solo"; steps: readonly Step[] }
  | { v: "cup" }
  | { v: "arrange"; from: View }
  | { v: "quizIntro" }
  /** `pause`: ett sitat mellom to salmer. */
  | { v: "quiz"; pause?: boolean }
  /** Vinduet og mikrofonen før solo. */
  | { v: "mic" }
  | { v: "finale" }
  | { v: "game"; n: number; feed: GameFeed; practice: boolean; solo?: SoloHud; match?: Match; medley?: readonly MedleyPart[] };

const SONGS: View = { v: "songs", who: "room", steps: START };
const SOLO: View = { v: "songs", who: "solo", steps: START };
/** Siste skjerm før sangen, der en feil ved starten vises. */
const readyFor = (who: "room" | "match" | "solo", songId: string, mix = false): View => ({ v: "songs", who, steps: [...START, ...(mix ? [{ at: "mix" } as const] : []), { at: "ready", songs: mix ? [] : [songId], mix }] });

const songOf = (id: string) => webSongs().find((s) => s.summary.id === id);

export function WebApp() {
  const room = useMemo(() => new HostRoom(), []);
  const [view, setView] = useState<View>({ v: "lobby" });
  const [songId, setSongId] = useState(() => webSongs()[0]?.summary.id ?? "");
  /** Salmene i potpurriet. */
  const [picks, setPicks] = useState<readonly string[]>([]);
  const [help, setHelp] = useState(false);
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [mode, setMode] = useState<PlayMode>("duel");
  /** Party i to lag, eller hver for seg. */
  const [partyTeams, setPartyTeams] = useState(true);
  /** Så mange kan synge `song` samtidig i spillemåten. */
  const mostFor = (song: WebSong | undefined, how: PlayMode = mode) => maxSingers(how, partyTeams, song && singableLines(song.txt));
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
  /** Sangen som vises, er ferdig, så knappen i hjørnet avbryter ingenting. */
  const [sung, setSung] = useState(false);
  /** Det som lastes, er prøvelinja. Den har ingen egen knapp som kan vise det. */
  const practicing = useRef(false);
  const games = useRef(0);
  const [solo, setSolo] = useState(readSolo);
  useEffect(() => saveSolo(solo), [solo]);
  const changeSolo = (c: Partial<SoloState>) => setSolo((s) => ({ ...s, ...c }));
  const [cup, setCup] = useState(readCup);
  useEffect(() => saveCup(cup), [cup]);
  /** En turnering som ikke er ferdig, går foran resten av menyen. */
  const mainView = (): View => (cup && !cup.view.champion ? { v: "cup" } : { v: "what" });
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
  useEffect(() => preview.stop, [view.v]);
  /** Prøvelinja kan startes fra hvor som helst. */
  const practiceFrom = useRef<View>({ v: "lobby" });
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
    const songs = picks.flatMap((id) => songOf(id) ?? []);
    return songs.length >= MIN_MEDLEY ? medley(songs, sound.setup.short, uiText.potpurri.navn) : undefined;
  }, [picks, sound.setup.short]);
  const changePicks = (next: readonly string[]) => {
    if (round.busy) return;
    preview.stop();
    setPicks(next);
  };
  /** Trykk på en salme i lista. I et potpurri legges den til, eller tas bort. */
  const pick = (id: string) => {
    if (view.v !== "songs" || view.steps.at(-1)!.at !== "mix") return browse(id);
    if (picks.includes(id)) return changePicks(picks.filter((x) => x !== id));
    if (picks.length >= MAX_MEDLEY || !songOf(id)?.organ) return;
    setPicks([...picks, id]);
    browse(id);
  };
  const setAutoPreview = (autoPreview: boolean) => {
    sound.change({ autoPreview });
    if (!autoPreview) preview.stop();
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
    preview.stop();
    // Ble ikke kampen ført, skal feilen fortsatt stå når man kommer til kampene.
    if (!(view.v === "game" && to.v === "cup")) round.setError(null);
    setView(to);
  };
  const showRound = (feed: GameFeed, practice: boolean, more: { solo?: SoloHud; match?: Match; medley?: readonly MedleyPart[] } = {}) => {
    setSung(false);
    setView({ v: "game", n: ++games.current, feed, practice, ...more });
  };

  /** De som kan synge: her nå, eller nettopp falt ut (mobilen kobler seg på igjen). */
  const here = () => room.roster.present.map((p) => p.player.id);

  /** Kalles rett fra klikket: lydkonteksten må lages før første `await` (Safari). */
  const startRoom = async (song: WebSong | undefined, singers: string[], practice: boolean, team: TeamId = 0, match?: Match, rematch?: Cup) => {
    if (!song || round.busy) return;
    // Orgelet improviserer overgangene på nytt hver gang, også når dere synger om igjen.
    if (song.medley) song = medley(song.medley.flatMap((m) => songOf(m.id) ?? []), !!song.short, song.summary.title);
    preview.stop();
    vote.end();
    audioSession();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const how = practice || match ? "duel" : mode;
    const ids = song.medley?.map((m) => m.id) ?? [song.summary.id];
    practicing.current = practice;
    // Ved omkamp står det forrige resultatet til den nye runden faktisk er i gang.
    const cupWas = rematch ?? cupNow.current;
    const r = await round.start(ctx, (base) =>
      startRoomRound(ctx, room.roster, {
        ...base,
        song,
        singers,
        difficulty: practice ? "easy" : LEVEL,
        mode: how,
        partyTeams,
        practice,
        onFinished: practice
          ? // Bare hvis prøvelinja fortsatt er det som vises.
            () => setTimeout(() => round.round.current === r && go(practiceFrom.current), 1500)
          : ({ results, together }, players, party) => {
              setSung(true);
              const done = { songIds: ids, mode: how, players, results, together, team };
              if (rematch) setEvening((k) => redoRound(k, before.current, done));
              else {
                before.current = latest.current;
                setEvening((k) => addRound(k, done));
              }
              for (const id of ids) room.roster.fulfil(id);
              if (match && cupBefore.current) void stepCup(cupBefore.current, reportOf(match, results)).then(cupStepped, round.report);
              // Får ikke alle plass samtidig, er det noen andre sin tur.
              if (!match && here().length > mostFor(song, how === "duel" ? mode : how)) setChosen(null);
              if (party) vote.begin(ballotFor(party, players, here()));
            },
      }),
    );
    if (!r) {
      // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
      setView((v) => (v.v === "game" ? (practice ? practiceFrom.current : rematch ? { v: "cup" } : readyFor(match ? "match" : "room", songId, !!song.medley)) : v));
      return;
    }
    if (match) cupBefore.current = cupWas;
    if (rematch) {
      setCup(rematch);
      cupNow.current = rematch;
      // Poengene fra kampen går ut sammen med resultatet, så de ikke telles igjen om omkampen avbrytes.
      setEvening((k) => undoRound(k, before.current));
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
    audioSession(true);
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const best = bestOf(solo, recordId(song), LEVEL);
    const pace: SoloHud["pace"] = { current: null };
    practicing.current = false;
    const r = await round.start(ctx, (base) =>
      startSoloRound(ctx, {
        ...base,
        song,
        difficulty: LEVEL,
        solo,
        best,
        onPace: (diff) => (pace.current = diff),
        onLatency: (latencyMs) => changeSolo({ latencyMs }),
        onFinished: (run) => {
          setSung(true);
          setSolo((s) => withRun(s, recordId(song), LEVEL, run));
        },
      }),
    );
    if (r) showRound(r.feed, false, { solo: { best, pace, onMic: () => go({ v: "mic" }) } });
    // «Syng igjen» som ikke startet: tilbake til sangvalget, der feilen står.
    else setView((v) => (v.v === "game" ? readyFor("solo", songId) : v));
  };

  /** Kalles rett fra klikket, som `startRoom`. */
  const runSync = async (next: View) => {
    syncAbort.current?.abort();
    const abort = (syncAbort.current = new AbortController());
    audioSession();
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
  const openSync = (next: View) => {
    go({ v: "sync", next, state: { s: "offer" } });
  };
  const leaveSync = (to: View) => {
    syncAbort.current?.abort();
    room.roster.allToLobby();
    sound.change({ asked: true });
    go(to);
  };

  const isConnected = useCallback(
    (id: string) => room.roster.players.find((p) => p.player.id === id)?.player.connected ?? true,
    [room],
  );
  const connected = room.players.value.filter((p) => p.player.connected).map((p) => p.player);
  const ids = connected.map((p) => p.id);
  // Alle som er her, har et lag, også de som kommer sent, og etter «Ny kveld». `assignTeams` gir
  // samme objekt tilbake når ingen mangler lag, så det går ikke i ring.
  useEffect(() => {
    if (mode === "teams") setEvening((e) => assignTeams(e, ids));
  }, [mode, ids.join(), evening.teamOf]);

  const openFinale = () => {
    go({ v: "finale" });
    room.roster.allToLobby();
  };
  // Mobilene viser hver sin samlede poengsum mens storskjermen feirer. Etter opptellingen, for
  // stemmene fra siste salme kommer først med når skjermen byttes.
  useEffect(() => {
    if (view.v !== "finale") return;
    for (const [id, screen] of finaleScreens(evening, uiText.kvelden.mobil)) room.roster.setScreen(id, screen);
  }, [view.v, evening]);

  const upcoming = nextMatch(cup);
  // De to som skal synge nå, får beskjed på mobilen.
  const calling = view.v === "cup" || (view.v === "songs" && view.who === "match") ? upcoming?.ids.join() : undefined;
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

  const bar: Bar = { room, onHelp: () => setHelp(true) };
  const songs = (v: Extract<View, { v: "songs" }>) => {
    const match = v.who === "match" ? upcoming : null;
    const menu = {
      steps: v.steps,
      onSteps: (steps: readonly Step[]) => go({ ...v, steps }),
      songId,
      onSong: pick,
      previewing: preview.id === songId,
      previewFailed: preview.failed,
      onPreview: () => togglePreview(songId),
      short: sound.setup.short,
      onShort: (short: boolean) => sound.change({ short }),
      melody: sound.setup.melody,
      onMelody: (melody: boolean) => sound.change({ melody }),
      busy: round.busy,
      error: round.error,
    };
    if (v.who === "solo")
      return (
        <SoloSelect
          {...menu}
          bar={{ name: uiText.solo.tittel, link: { text: uiText.solo.sjekk, go: () => go({ v: "mic" }) }, onHelp: bar.onHelp }}
          solo={solo}
          onBack={() => go({ v: "lobby" })}
          onStart={() => void startSolo()}
        />
      );
    const { navn } = uiText.spillemaate[mode];
    const party = uiText.spillemaate.party;
    const mix = v.steps.some((s) => s.at === "mix");
    return (
      <SongSelect
        {...menu}
        bar={match ? { ...bar, name: roundName(cup?.view.kinds[match.match.id.round]) } : { ...bar, name: mode === "party" ? `${navn}: ${(partyTeams ? party.lag : party.alene).toLowerCase()}` : navn, link: { text: uiText.meny.bytt, go: () => go({ v: "what" }) } }}
        room={room}
        evening={evening}
        mode={mode}
        most={mostFor(mix ? potpourri : chosenSong())}
        onMove={(id) => setEvening((e) => moveToOtherTeam(e, id))}
        onShuffle={() => setEvening((e) => shuffleTeams(e, here()))}
        turns={turns}
        picks={picks}
        onPicks={changePicks}
        medley={potpourri}
        chosen={chosen}
        onChosen={setChosen}
        match={match ? { ids: match.ids } : undefined}
        onBack={() => go({ v: match ? "cup" : "what" })}
        onStart={(singers) => {
          // Rekkefølgen fra oppsettet: den øverste står til venstre.
          if (match) void startRoom(chosenSong(), match.ids, false, 0, match.match);
          else {
            const still = here();
            void startRoom(mix ? potpourri : chosenSong(), singers.filter((id) => still.includes(id)), false, teamTurn(evening, still));
          }
        }}
      />
    );
  };

  const screen = (): ComponentChildren => {
    switch (view.v) {
      case "lobby":
        return (
          <Lobby
            room={room}
            error={round.error}
            onStart={() => (sound.setup.asked ? go(mainView()) : openSync(mainView()))}
            onSolo={() => go(micReady.current ? SOLO : { v: "mic" })}
            onHelp={bar.onHelp}
          />
        );
      case "what":
        return view.party ? (
          <PartyWho
            bar={bar}
            error={round.error}
            onPick={(teams) => {
              setPartyTeams(teams);
              setMode("party");
              setChosen(null);
              go(SONGS);
            }}
            onBack={() => go({ v: "what" })}
          />
        ) : (
          <What
            bar={bar}
            error={round.error}
            onMode={(m) => {
              if (m === "party") return go({ v: "what", party: true });
              setMode(m);
              setChosen(null);
              go(SONGS);
            }}
            onGame={(g) => go({ v: g === "quiz" ? "quizIntro" : "cup" })}
            onFinale={hasPoints ? openFinale : undefined}
            onBack={() => go({ v: "lobby" })}
          />
        );
      case "sync":
        return <SyncCheck room={room} state={view.state} error={round.error} next={uiText.lydsjekk.videre} onRun={() => void runSync(view.next)} onNext={() => leaveSync(view.next)} />;
      case "songs":
        return songs(view);
      case "mic":
        return (
          <SoloSetup
            solo={solo}
            onChange={changeSolo}
            auto={micReady.current}
            onReady={() => {
              micReady.current = true;
              go(SOLO);
            }}
            onBack={() => go({ v: "lobby" })}
          />
        );
      case "arrange":
        return <Arrange onBack={() => go(view.from)} />;
      case "quizIntro":
        return <QuizIntro bar={bar} ready={ids.length > 0} error={round.error} onGo={() => go({ v: "quiz" })} onBack={() => go({ v: "what" })} />;
      case "quiz":
        return <Quiz room={room} pause={!!view.pause} auto={sound.setup.autoQuiz} onAuto={(autoQuiz) => sound.change({ autoQuiz })} onRight={(right) => setEvening((e) => addQuiz(e, right))} onSongs={() => go(SONGS)} onBack={() => go({ v: "what" })} />;
      case "cup":
        return (
          <CupScreen
            bar={bar}
            cup={cup}
            here={connected}
            turns={turns}
            onDraw={(players) => {
              round.setError(null);
              drawCup(players).then(setCup, round.report);
            }}
            onStep={(s) => cup && void stepCup(cup, s).then(cupStepped, round.report)}
            onSing={() => go({ v: "songs", who: "match", steps: START })}
            onEnd={() => setCup(null)}
            onBack={() => go({ v: "what" })}
            error={round.error}
          />
        );
      case "finale":
        return (
          <Finale
            evening={evening}
            onMore={() => {
              room.roster.allToLobby();
              go(SONGS);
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
    const back = () => go(g.match ? { v: "cup" } : alone ? SOLO : g.practice ? practiceFrom.current : SONGS);
    const quizNext = sound.setup.autoQuiz && !alone && !g.match && !g.practice && ids.length > 0;
    // «Syng igjen» gjelder dem som fortsatt er her.
    const again = () => {
      const still = here();
      if (g.match) {
        // Omkampen erstatter resultatet som står.
        if (lastSingers.current.some((id) => !still.includes(id)) || !cupBefore.current) return back();
        void startRoom(lastSong.current, lastSingers.current, false, 0, g.match, cupBefore.current);
        return;
      }
      const left = lastSingers.current.filter((id) => still.includes(id));
      if (left.length >= minPlayers(mode)) void startRoom(lastSong.current, left, false);
      else back();
    };
    const most = mostFor(lastSong.current);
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
          busy={round.busy}
          quizNext={quizNext}
        />
        <ScreenTiming adjustMs={sound.setup.adjustMs} onAdjust={sound.adjust} />
        {g.practice || sung ? (
          <button class="corner-button in-game" onClick={back}>
            {g.practice ? uiText.meny.tilbake : g.match ? uiText.turnering.tilTurnering : uiText.start.avslutt}
          </button>
        ) : (
          // Mens det synges, skal ett feiltrykk ikke kaste salmen.
          <Sure key={g.n} class="corner-button in-game" text={g.match ? uiText.turnering.tilTurnering : uiText.start.avslutt} again={uiText.start.avsluttSikker} onSure={back} />
        )}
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
      <ErrorBoundary key={view.v === "game" ? `game${view.n}` : view.v} onReload={reload} onBack={() => go(view.v === "game" ? (view.match ? { v: "cup" } : view.solo ? SOLO : SONGS) : { v: "lobby" })}>
        {screen()}
      </ErrorBoundary>
      {help && (
        <Help
          ready={ids.length > 0 && !round.busy}
          onSync={() => openSync(view)}
          onPractice={() => {
            practiceFrom.current = view;
            void startRoom(practiceSong(), nextSingers(here(), turns), true);
          }}
          onArrange={() => go({ v: "arrange", from: view })}
          onNewCode={room.code.value && view.v !== "game" && !round.busy ? () => void room.create() : undefined}
          autoPreview={sound.setup.autoPreview}
          onAutoPreview={setAutoPreview}
          autoQuiz={sound.setup.autoQuiz}
          onAutoQuiz={(autoQuiz) => sound.change({ autoQuiz })}
          onClose={() => setHelp(false)}
        />
      )}
      {round.busy && practicing.current && (
        <div class="notice-bar" role="status">
          {uiText.sangvalg.starter}
        </div>
      )}
      {round.outdated ? (
        <div class="notice-bar" role="alert">
          {uiText.feil.utdatert}
          <button onClick={reload}>{uiText.feil.lastPaaNytt}</button>
        </div>
      ) : (
        view.v !== "lobby" &&
        view.v !== "mic" &&
        !(view.v === "songs" && view.who === "solo") &&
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
