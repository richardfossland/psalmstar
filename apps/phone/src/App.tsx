import { useSignalEffect } from "@preact/signals";
import { iconSvg, lancetSvg, paneSvg, rollTicker, WINDOWS, windowOf, type GlassWindow, type SymbolId } from "@psalmstar/glass";
import type { PhoneScreen, WishSong } from "@psalmstar/protocol";
import { Component, type ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import party from "../../../content/party.nb.json";
import type { MicError } from "./mic";
import type { PhoneSession } from "./session";
import { fill, noticeLabel, notices, platform, text, windowName } from "./text";

const Svg = ({ html, class: c }: { html: string; class?: string }) => (
  <div class={c} dangerouslySetInnerHTML={{ __html: html }} />
);

/** Feiler siden, er plassen fortsatt vår etter en omlasting. */
export class Crashed extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  override state = { failed: false };
  override componentDidCatch(e: unknown): void {
    console.error(e);
    this.setState({ failed: true });
  }
  override render({ children }: { children: ComponentChildren }) {
    if (!this.state.failed) return children;
    return (
      <main class="page center" role="alert">
        <h1 class="heading gap">{text.feil.tittel}</h1>
        <p>{text.feil.tekst}</p>
        <div class="bottom">
          <button class="primary" onClick={() => location.reload()}>
            {text.lastPaaNytt}
          </button>
        </div>
      </main>
    );
  }
}

export function App({ s }: { s: PhoneSession }) {
  if (s.rejected.value) return <Rejected s={s} />;
  switch (s.step.value) {
    case "code":
      return <CodeEntry s={s} />;
    case "join":
    case "starting":
      return <Join s={s} />;
    case "soundcheck":
      return <SoundCheck s={s} />;
    case "in":
      return <InRoom s={s} />;
  }
}

function CodeEntry({ s }: { s: PhoneSession }) {
  const [value, setValue] = useState("");
  return (
    <form
      class="page"
      onSubmit={(e) => {
        e.preventDefault();
        s.setCode(value);
      }}
    >
      <h1 class="logo">PsalmStar</h1>
      <label class="gap" for="kode">
        {text.kode.sporsmal}
      </label>
      <input
        id="kode"
        class="code"
        value={value}
        maxLength={4}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck={false}
        onInput={(e) => setValue(e.currentTarget.value.toUpperCase())}
      />
      <p class="dim">{text.kode.hjelp}</p>
      <div class="bottom">
        <button class="primary" disabled={value.trim().length !== 4}>
          {text.kode.videre}
        </button>
      </div>
    </form>
  );
}

function Join({ s }: { s: PhoneSession }) {
  const [name, setName] = useState(s.saved.name);
  const [avatar, setAvatar] = useState<SymbolId>(s.saved.avatar);
  const busy = s.step.value === "starting";
  const windows = useMemo(
    () => WINDOWS.map((w) => ({ w, on: lancetSvg(62, 118, w, { lit: true, cell: 15 }), off: lancetSvg(62, 118, w, { lit: false, cell: 15 }) })),
    [],
  );
  if (s.micError.value) return <MicHelp s={s} retry={() => void s.join(name, avatar)} />;
  return (
    <form
      class="page join"
      onSubmit={(e) => {
        e.preventDefault();
        void s.join(name, avatar); // rett fra trykket: Safari krever det for lyd
      }}
    >
      <h1 class="logo">PsalmStar</h1>
      <p class="dim room">
        {text.bliMed.rom} <strong>{s.code}</strong>
      </p>
      <label class="gap" for="navn">
        {text.bliMed.navn}
      </label>
      <input
        id="navn"
        value={name}
        maxLength={14}
        required
        autocomplete="given-name"
        enterkeyhint="done"
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <fieldset>
        <legend>{text.bliMed.vindu}</legend>
        <div class="windows">
          {windows.map(({ w, on, off }) => (
            <label key={w.id} class={w.id === avatar ? "window on" : "window"}>
              <input type="radio" name="vindu" checked={w.id === avatar} aria-label={windowName[w.id]} onChange={() => setAvatar(w.id)} />
              <Svg html={w.id === avatar ? on : off} />
            </label>
          ))}
        </div>
      </fieldset>
      <div class="bottom">
        <p class="dim">{text.bliMed.personvern}</p>
        <button class="primary" disabled={busy || !name.trim()}>
          {busy ? text.bliMed.starter : text.bliMed.knapp}
        </button>
      </div>
    </form>
  );
}

/** Hva man gjør når mikrofonen ikke vil starte. */
function MicAdvice({ err }: { err: MicError }) {
  const h = text.mikrofonhjelp;
  return err === "nektet" ? (
    <ol class="steps">
      {h[platform()].map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ol>
  ) : (
    <p>{h[err]}</p>
  );
}

function MicHelp({ s, retry }: { s: PhoneSession; retry: () => void }) {
  const err = s.micError.value!;
  return (
    <main class="page">
      <h1 class="heading">{text.mikrofonhjelp.tittel}</h1>
      <MicAdvice err={err} />
      <div class="bottom">
        {/* «feil» kan være at filene er byttet ut siden siden ble åpnet. */}
        <button class="primary" onClick={err === "feil" ? () => location.reload() : retry}>
          {err === "feil" ? text.lastPaaNytt : text.provIgjen}
        </button>
      </div>
    </main>
  );
}

/** Et kirkevindu som lyser nedenfra etter hvor kraftig det synges. */
function LiveWindow({ s, w }: { s: PhoneSession; w: GlassWindow }) {
  const lit = useRef<HTMLDivElement>(null);
  const [off, on] = useMemo(
    () => [lancetSvg(250, 450, w, { lit: false, seed: 3 }), lancetSvg(250, 450, w, { lit: true, seed: 3 })],
    [w],
  );
  useSignalEffect(() => {
    const v = s.level.value;
    if (lit.current) lit.current.style.clipPath = `inset(${(1 - v) * 100}% 0 0 0)`;
  });
  return (
    <div class="live-window">
      <Svg html={off} />
      <div ref={lit} class="lit" style={{ clipPath: "inset(100% 0 0 0)" }} dangerouslySetInnerHTML={{ __html: on }} />
    </div>
  );
}

const myWindow = (s: PhoneSession): GlassWindow => windowOf(s.player.value ?? s.saved);

function SoundCheck({ s }: { s: PhoneSession }) {
  const heard = s.heard.value;
  useEffect(() => {
    if (!heard) return;
    const t = setTimeout(() => s.soundcheckDone(), 1600);
    return () => clearTimeout(t);
  }, [heard]);
  return (
    <main class="page center">
      <LiveWindow s={s} w={myWindow(s)} />
      <h1 class="heading" aria-live="polite">
        {heard ? text.lydprove.horer : text.lydprove.tittel}
      </h1>
      <p class="dim">{text.lydprove.tekst}</p>
      <StatusBar s={s} />
      <div class="bottom">
        <button class="secondary" onClick={() => s.soundcheckDone()}>
          {text.lydprove.hoppOver}
        </button>
      </div>
    </main>
  );
}

function InRoom({ s }: { s: PhoneSession }) {
  const screen = s.screen.value;
  if (s.wishing.value) return <Wishes s={s} />;
  switch (screen.screen) {
    case "singing":
      return <Singing s={s} r={screen} />;
    case "listening":
      return <Listening s={s} />;
    case "result":
      return <Result s={s} r={screen} />;
    case "quiz":
      return <Quiz key={screen.round} s={s} q={screen} />;
    case "vote":
      return <Vote s={s} v={screen} />;
    default:
      return <Waiting s={s} message={screen.screen === "waiting" ? screen.message : null} />;
  }
}

function Waiting({ s, message }: { s: PhoneSession; message: string | null }) {
  const p = s.player.value;
  return (
    <main class="page center waiting">
      <LiveWindow s={s} w={myWindow(s)} />
      <h1 class="heading">{p ? fill(text.vent.tittel, { navn: p.name }) : text.status.kobler}</h1>
      {s.swapped.value && <p>{text.vent.byttet}</p>}
      <p class="dim">{message || text.vent.tekst}</p>
      <StatusBar s={s} />
      <div class="bottom">
        {!message && <Ticker />}
        <WishButton s={s} />
      </div>
    </main>
  );
}

/** Falske kunngjøringer som ruller forbi mens du venter. */
function Ticker() {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => rollTicker(track.current!, notices, () => 40), []);
  return (
    <aside class="ticker" aria-label={noticeLabel}>
      <b>{noticeLabel}</b>
      <div class="track" ref={track} />
    </aside>
  );
}

function Quiz({ s, q }: { s: PhoneSession; q: Extract<PhoneScreen, { screen: "quiz" }> }) {
  const t = text.quiz;
  const [pick] = useState(Math.random);
  const right = q.chosen === q.bible;
  const lines = right ? t.riktigTekst : t.feilTekst;
  return (
    <main class="page center quiz">
      {q.bible === null ? (
        <>
          <h1 class="heading gap">{t.tittel}</h1>
          <p class="dim" aria-live="polite">
            {q.chosen === null ? t.tekst : t.vent}
          </p>
          <StatusBar s={s} />
          <div class="answers">
            {[true, false].map((b) => (
              <button key={String(b)} class={q.chosen === b ? "answer on" : "answer"} aria-pressed={q.chosen === b} disabled={q.chosen !== null} onClick={() => s.answer(b)}>
                {b ? t.bibel : t.magnet}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div class="truth" role="status">
          <h1 class={right ? "heading right" : "heading"}>{q.chosen === null ? t.ikkeSvart : right ? t.riktig : t.feil}</h1>
          {q.chosen !== null && <p class="big">{lines[Math.floor(pick * lines.length)]}</p>}
          {right && <p>{t.bonus}</p>}
          <p class="dim">{fill(t.fasit, { svar: q.bible ? t.bibel : t.magnet })}</p>
          <StatusBar s={s} />
        </div>
      )}
    </main>
  );
}

/** Avstemning etter en party-runde. */
function Vote({ s, v }: { s: PhoneSession; v: Extract<PhoneScreen, { screen: "vote" }> }) {
  return (
    <main class="page center quiz">
      <h1 class="heading gap">{v.question}</h1>
      <p class="dim" aria-live="polite">
        {v.chosen === null ? party.stemme.hjelp : party.stemme.takk}
      </p>
      <StatusBar s={s} />
      <div class="answers">
        {v.options.map((o) => (
          <button key={o.id} class={v.chosen === o.id ? "answer on" : "answer"} aria-pressed={v.chosen === o.id} disabled={v.chosen !== null} onClick={() => s.vote(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </main>
  );
}

function Listening({ s }: { s: PhoneSession }) {
  return (
    <main class="page center">
      <LiveWindow s={s} w={myWindow(s)} />
      <h1 class="heading">{text.lytt.tittel}</h1>
      <p class="dim">{text.lytt.tekst}</p>
      <StatusBar s={s} />
    </main>
  );
}

function WishButton({ s }: { s: PhoneSession }) {
  if (!s.songs.value.length) return null;
  const title = s.songs.value.find((x) => x.id === s.wish.value)?.title;
  return (
    <>
      {title && <p>{fill(text.onsk.valgt, { tittel: title })}</p>}
      <button class="secondary" onClick={() => (s.wishing.value = true)}>
        {title ? text.onsk.bytt : text.onsk.knapp}
      </button>
    </>
  );
}

const plain = (x: string): string => x.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "");

/** De mest kjente først. Søket ser gjennom alle. */
export function findWishes(songs: readonly WishSong[], query: string): WishSong[] {
  const words = plain(query).split(" ").filter(Boolean);
  if (!words.length) return songs.filter((x) => x.known);
  return songs.filter((x) => words.every((w) => plain(x.title).includes(w)));
}

function Wishes({ s }: { s: PhoneSession }) {
  const [query, setQuery] = useState("");
  const t = text.onsk;
  const songs = findWishes(s.songs.value, query);
  useLayoutEffect(() => scrollTo(0, 0), []); // ellers arver lista hvor langt ned forrige side var
  return (
    <main class="page wishes">
      <h1 class="heading">{t.tittel}</h1>
      <p class="dim">{t.tekst}</p>
      <StatusBar s={s} />
      <input type="search" value={query} placeholder={t.sok} aria-label={t.sok} autocomplete="off" enterkeyhint="search" onInput={(e) => setQuery(e.currentTarget.value)} />
      {songs.length === 0 && <p role="status">{t.ingen.replace("{sok}", () => query.trim())}</p>}
      <ul>
        {songs.map((x) => {
          const on = x.id === s.wish.value;
          return (
            <li key={x.id}>
              <button class={on ? "wish on" : "wish"} aria-pressed={on} onClick={() => s.toggleWish(x.id)}>
                <span>{x.title}</span>
                <b>{on ? t.onsket : t.onsk}</b>
              </button>
            </li>
          );
        })}
      </ul>
      <div class="bottom sticky">
        <button class="primary" onClick={() => (s.wishing.value = false)}>
          {t.tilbake}
        </button>
      </div>
    </main>
  );
}

function Singing({ s, r }: { s: PhoneSession; r: Extract<PhoneScreen, { screen: "singing" }> }) {
  const w = myWindow(s);
  const dark = useRef<HTMLDivElement>(null);
  const pane = useMemo(() => paneSvg(390, 844, w), [w]);
  const icon = useMemo(() => iconSvg(w, 110, "#ffd873"), [w]);
  useSignalEffect(() => {
    const v = s.level.value;
    if (dark.current) dark.current.style.transform = `scaleY(${1 - v})`;
  });
  return (
    <main class={r.cue === "rest" ? "singing resting" : "singing"}>
      <Svg class="pane" html={pane} />
      <div class="dark" ref={dark} />
      <div class="medal" style={{ borderColor: "#07060c" }}>
        <Svg html={icon} />
        <h1>{s.player.value?.name}</h1>
      </div>
      <div class="foot">
        {r.message && <p class="challenge">{r.message}</p>}
        {!s.micLost.value && s.link.value === "open" && s.hostHere.value ? <p aria-live="polite">{r.cue ? text.syng[r.cue] : r.singAlong ? text.syng.sammen : text.syng.tekst}</p> : <StatusBar s={s} />}
      </div>
    </main>
  );
}

const spaced = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

function Result({ s, r }: { s: PhoneSession; r: Extract<PhoneScreen, { screen: "result" }> }) {
  const w = myWindow(s);
  const [off, on] = useMemo(
    () => [lancetSvg(172, 300, w, { lit: false, seed: 3 }), lancetSvg(172, 300, w, { lit: true, seed: 3 })],
    [w],
  );
  return (
    <main class="page center">
      <div class="live-window small">
        <Svg html={off} />
        <div class="lit" style={{ clipPath: `inset(${Math.max(0, 100 - r.score / 100)}% 0 0 0)` }} dangerouslySetInnerHTML={{ __html: on }} />
      </div>
      {/* Lengden på det lengste ordet, så skriften kan bli liten nok til at det ikke deles. */}
      <h1 class="title" style={{ "--ord": Math.max(...r.title.split(/\s+/).map((w) => w.length)) }}>{r.title}</h1>
      <div class="score">{spaced(r.score)}</div>
      {r.place !== null && <p class="dim">{fill(text.resultat.plass, { n: r.place })}</p>}
      <StatusBar s={s} />
      <div class="bottom">
        <p class="quote">
          {text.resultat.sitat}
          <span>{text.resultat.sted}</span>
        </p>
        <WishButton s={s} />
      </div>
    </main>
  );
}

/** Det som er galt akkurat nå, eller ingenting. */
export function StatusBar({ s }: { s: PhoneSession }) {
  const st = text.status;
  if (s.micLost.value) {
    // Satt når «Slå på igjen» ikke gikk: da må vi si hvorfor.
    const err = s.micError.value;
    return (
      <div class="status" role="alert">
        {st.mikrofonStoppet}{" "}
        {err && <MicAdvice err={err} />}
        <button class="link" onClick={err === "feil" ? () => location.reload() : () => void s.startMic()}>
          {err === "feil" ? text.lastPaaNytt : err ? text.provIgjen : st.mikrofonPaa}
        </button>
      </div>
    );
  }
  const msg =
    s.link.value === "connecting" ? st.kobler : s.link.value === "lost" ? st.brutt : !s.hostHere.value ? st.storskjermBorte : null;
  return msg ? (
    <div class="status" role="status">
      {msg}
    </div>
  ) : null;
}

function Rejected({ s }: { s: PhoneSession }) {
  const code = s.rejected.value!;
  const again = code === "tooMuchTraffic" || code === "roomFull";
  return (
    <main class="page center">
      <h1 class="logo gap">PsalmStar</h1>
      <p class="big">{text.avvist[code]}</p>
      <div class="bottom">
        {code === "wrongVersion" ? (
          <button class="primary" onClick={() => location.reload()}>
            {text.lastPaaNytt}
          </button>
        ) : (
          <button class="primary" onClick={() => s.retry(!again)}>
            {again ? text.provIgjen : text.nyKode}
          </button>
        )}
      </div>
    </main>
  );
}
