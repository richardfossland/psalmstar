// Veien til en salme: tema, så salme, så klar. Brukes når rommet synger, i turneringen og i solo.
import { iconSvg, WINDOWS, type SymbolId } from "@psalmstar/glass";
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon, Lancet, Svg } from "../../ui";
import { uiText } from "../../uiText";
import { drawSong, findSongs, GROUPS, songWindow, type GroupId } from "../../web/groups";
import { MAX_MEDLEY, MIN_MEDLEY, shorten, surprise } from "../../web/medley";
import { songMinutes } from "../../web/preview";
import { webSongs, type WebSong } from "../../web/songs";
import { wishedSongs } from "../../web/wishes";
import { Card, Dialog, Menu, Switch, type Bar } from "../menu/Menu";

const t = uiText.sangvalg;
const m = uiText.potpurri;

export type Step =
  | { at: "themes" }
  /** `search`: kom hit ved å skrive i søkefeltet. */
  | { at: "list"; group: GroupId; search?: boolean }
  /** Velg flere salmer til et potpurri. */
  | { at: "mix" }
  /** `songs`: salmene pilene blar i. */
  | { at: "ready"; songs: readonly string[]; mix?: boolean }
  | { at: "people" };
export const START: readonly Step[] = [{ at: "themes" }];

/** Så mange ønsker får plass på linja over temaene. */
const MAX_WISHED = 3;

type Theme = (typeof GROUPS)[number];
const SIGN: Record<Theme, { id: SymbolId; gold?: boolean }> = {
  kjent: { id: "stjerne", gold: true },
  jul: { id: "stjerne" },
  paaske: { id: "flamme" },
  aaret: { id: "klover" },
  barn: { id: "fisk" },
  engelsk: { id: "klover", gold: true },
  alle: { id: "stjerne", gold: true },
};
/** Samme farger som vinduene i lista. Gull står for dem som går på tvers av årstidene. */
const SIGNS = Object.fromEntries(Object.entries(SIGN).map(([g, { id, gold }]) => [g, iconSvg(WINDOWS.find((w) => w.id === id)!, 64, gold ? "#f2b632" : undefined)])) as Record<Theme, string>;

export interface SongMenuProps {
  bar: Bar;
  steps: readonly Step[];
  /** Bytter steg. Utdraget og en runde som lastes, stoppes. */
  onSteps: (s: readonly Step[]) => void;
  /** Tilbake fra det første steget. */
  onBack: () => void;
  songId: string;
  /** Kalles rett fra klikket, så utdraget får spille (Safari). */
  onSong: (id: string) => void;
  /** Salmene «Trekk en salme» helst hopper over. */
  sung: ReadonlySet<string>;
  previewing: boolean;
  previewFailed: boolean;
  onPreview: () => void;
  short: boolean;
  onShort: (on: boolean) => void;
  melody: boolean;
  onMelody: (on: boolean) => void;
  onStart: () => void;
  busy: boolean;
  error: string | null;
}

interface Props extends SongMenuProps {
  wishes?: ReadonlyMap<string, number>;
  /** Merket foran tittelen. Ellers brukes symbolet til årstiden. */
  mark?: (s: WebSong) => ComponentChildren;
  /** Det som står bak tittelen. */
  trail?: (s: WebSong) => ComponentChildren;
  /** Hvor mye av vinduet som lyser på den siste skjermen, 0–1. */
  level?: (s: WebSong) => number;
  /** Mangler der det bare skal synges én salme. */
  mix?: { picks: readonly string[]; onPicks: (ids: readonly string[]) => void; medley: WebSong | undefined };
  /** Nederst på siste skjerm: hvem som synger, eller rekorden. */
  who: ComponentChildren;
  /** Kan de starte nå? */
  enough: boolean;
  /** Skjermen der man bytter sangere. */
  people?: ComponentChildren;
  /** Liten tekst under temaene. */
  note?: string;
}

export function SongMenu(p: Props) {
  const [query, setQuery] = useState("");
  const [tune, setTune] = useState(false);
  const step = p.steps.at(-1)!;
  const all = webSongs().filter((s) => !s.test);
  const wishes = p.wishes ?? new Map<string, number>();
  const wished = wishedSongs(all, wishes);
  const inGroup = (g: GroupId) => (g === "onsker" ? wished : findSongs(all, g, ""));

  const to = (s: Step) => p.onSteps([...p.steps, s]);
  const back = () => (p.steps.length > 1 ? p.onSteps(p.steps.slice(0, -1)) : p.onBack());
  const choose = (id: string, songs: readonly WebSong[]) => {
    to({ at: "ready", songs: songs.map((s) => s.summary.id) });
    p.onSong(id);
  };
  const draw = () => {
    const id = drawSong(all, p.sung, p.songId);
    if (id) choose(id, all);
  };

  // Hent lyden mens de velger, så salmen starter med en gang også på tregt nett.
  const ready = step.at === "ready";
  useEffect(() => {
    const url = ready ? webSongs().find((s) => s.summary.id === p.songId)?.audioUrl : undefined;
    if (!url) return;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((r) => r.arrayBuffer())
      .catch(() => {}); // runden henter selv, og sier fra om det ikke går
    return () => stop.abort();
  }, [p.songId, ready]);

  if (step.at === "people") return <>{p.people}</>;

  if (step.at === "themes")
    return (
      <Menu key="themes" {...p.bar} title={t.hva} error={p.error} onBack={back}>
        {/* Plassen holdes av fra start, så kortene ikke hopper ned når det første ønsket kommer. */}
        {p.wishes && (
          <div class="wished" role="group" aria-label={t.gruppe.onsker}>
            {wished.length === 0 ? (
              <p class="dim">{t.onskTips}</p>
            ) : (
              <strong>{t.gruppe.onsker}</strong>
            )}
            {wished.slice(0, MAX_WISHED).map((s) => (
              <button key={s.summary.id} class="chip" title={s.summary.title} onClick={() => choose(s.summary.id, wished)}>
                <Icon w={songWindow(s)} />
                <span>{s.summary.title}</span>
                <Hearts n={wishes.get(s.summary.id)!} />
              </button>
            ))}
            {wished.length > MAX_WISHED && (
              <button class="link" onClick={() => to({ at: "list", group: "onsker" })}>
                {t.alleOnsker.replace("{n}", String(wished.length))}
              </button>
            )}
          </div>
        )}
        <div class="cards themes">
          {GROUPS.map((g) => (
            <Card key={g} art={<Svg class="sign" html={SIGNS[g]} />} name={t.gruppe[g]} text={inGroup(g).length === 1 ? t.enSalme : t.salmer.replace("{n}", String(inGroup(g).length))} onPick={() => to({ at: "list", group: g })} />
          ))}
        </div>
        {p.note && <p class="note">{p.note}</p>}
        <div class="bottom">
          <Search
            value=""
            onInput={(q) => {
              setQuery(q);
              to({ at: "list", group: "alle", search: true });
            }}
          />
          <button class="secondary" onClick={draw}>
            {t.trekkSang}
          </button>
          {p.mix && (
            <button
              class="secondary"
              onClick={() => {
                setQuery("");
                p.mix!.onPicks([]);
                to({ at: "mix" });
              }}
            >
              {m.lag}
            </button>
          )}
        </div>
      </Menu>
    );

  if (step.at === "list" || step.at === "mix") {
    const mix = step.at === "mix" ? p.mix : undefined;
    const search = !!mix || (step.at === "list" && !!step.search);
    const songs = search ? findSongs(all, "alle", query) : inGroup(step.at === "list" ? step.group : "alle");
    const pick = (id: string) => (mix ? p.onSong(id) : choose(id, songs));
    const title = mix ? m.lag : step.at === "list" && !step.search ? t.gruppe[step.group] : t.sokTittel;
    return (
      <Menu key={step.at} {...p.bar} title={title} lead={mix ? m.hjelp.replace("{min}", String(MIN_MEDLEY)).replace("{max}", String(MAX_MEDLEY)) : undefined} error={p.error} onBack={back}>
        {search && <Search value={query} focus={!mix} onInput={setQuery} onEnter={() => songs[0] && pick(songs[0].summary.id)} />}
        <div class="scroll">
          {songs.length === 0 && (
            <p class="no-hits" role="status">
              {search ? t.ingenTreff.replace("{sok}", () => query.trim()) : t.ingenOnsker}
            </p>
          )}
          <ul class="song-list">
            {songs.map((s) => {
              const { id, title } = s.summary;
              const nr = mix ? mix.picks.indexOf(id) + 1 : 0;
              return (
                <li key={id}>
                  <button class={nr ? "song on" : "song"} aria-pressed={mix ? nr > 0 : undefined} title={title} onClick={() => pick(id)}>
                    {p.mark ? p.mark(s) : <Icon w={songWindow(s)} />}
                    <span>{title}</span>
                    {wishes.has(id) && !nr && <Hearts n={wishes.get(id)!} />}
                    {nr ? <b class="nr">{nr}</b> : p.trail?.(s)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {mix && (
          <div class="bottom">
            <strong>{m.antall.replace("{n}", String(mix.picks.length)).replace("{av}", String(MAX_MEDLEY))}</strong>
            <button class="secondary" onClick={() => mix.onPicks(surprise(songs.length < MAX_MEDLEY ? all : songs, p.sung))}>
              {m.overrask}
            </button>
            <button class="primary" disabled={mix.picks.length < MIN_MEDLEY} onClick={() => to({ at: "ready", songs: [], mix: true })}>
              {t.ferdig}
            </button>
          </div>
        )}
      </Menu>
    );
  }

  const mix = step.mix ? p.mix : undefined;
  const whole = webSongs().find((s) => s.summary.id === p.songId);
  const song = whole && p.short ? shorten(whole) : whole;
  const turn = (by: number) => {
    const n = step.songs.length;
    const next = step.songs[(step.songs.indexOf(p.songId) + by + n) % n];
    if (next) p.onSong(next);
  };
  const arrow = (by: number, label: string, d: string) =>
    step.songs.length > 1 && (
      <button class="arrow" aria-label={label} disabled={p.busy} onClick={() => turn(by)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={d} />
        </svg>
      </button>
    );
  const lengths = mix ? [m.lang, m.kort] : [t.lang, t.kort];
  return (
    <Menu key="ready" {...p.bar} onBack={back} class="ready">
      {mix ? (
        <Order {...mix} busy={p.busy} />
      ) : (
        <div class="pick">
          {arrow(-1, t.forrige, "M15 5L8 12L15 19")}
          {song && (
            <section aria-label={t.valgt} aria-live="polite">
              <Lancet w={songWindow(song)} level={p.level?.(song) ?? 1} size={[170, 299]} />
              <div>
                <h1>{song.summary.title}</h1>
                <p>
                  {song.summary.artist}
                  {" · "}
                  {t.varighet.replace("{n}", String(songMinutes(song.txt)))}
                  {song.summary.parts.length > 1 && ` · ${t.duett}`}
                </p>
                <button class="secondary" disabled={p.busy} onClick={p.onPreview}>
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d={p.previewing ? "M4 4H16V16H4Z" : "M5 3L17 10L5 17Z"} />
                  </svg>
                  {p.previewing ? t.stopp : t.utdrag}
                </button>
                {p.previewFailed && (
                  <p class="warn" role="alert">
                    {t.utdragFeilet}
                  </p>
                )}
              </div>
            </section>
          )}
          {arrow(1, t.neste, "M9 5L16 12L9 19")}
        </div>
      )}
      {p.error && (
        <p class="warn" role="alert">
          {p.error}
        </p>
      )}
      <div class="go">
        <div class="who-sings">{p.who}</div>
        <div class="summary">
          <span>
            {lengths[p.short ? 1 : 0]}
            {p.melody && ` · ${t.melodi.toLowerCase()}`}
          </span>
          <button class="link" disabled={p.busy} onClick={() => setTune(true)}>
            {t.tilpass}
          </button>
        </div>
        <button class="primary" disabled={p.busy || !p.enough || (mix ? !mix.medley : !song)} onClick={p.onStart}>
          {p.busy ? t.starter : t.syng}
        </button>
      </div>
      {tune && (
        <Dialog title={t.tilpass} class="tune" onClose={() => setTune(false)}>
          <div class="length" role="group" aria-label={t.lengde}>
            {lengths.map((name, i) => (
              <button key={name} class={p.short === !!i ? "chip on" : "chip"} aria-pressed={p.short === !!i} onClick={() => p.onShort(!!i)}>
                {name}
              </button>
            ))}
          </div>
          <Switch name={t.melodi} text={t.melodiHjelp} on={p.melody} onChange={p.onMelody} />
          <p class="dim">{t.huskes}</p>
        </Dialog>
      )}
    </Menu>
  );
}

/** Hvor mange som har ønsket seg salmen. */
const Hearts = ({ n }: { n: number }) => (
  <b class="wishes" role="img" aria-label={t.onsketAv.replace("{n}", String(n))}>
    ♥ {n}
  </b>
);

function Search({ value, focus, onInput, onEnter }: { value: string; /** Overtar skrivingen fra temaskjermen. */ focus?: boolean; onInput: (q: string) => void; onEnter?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!focus) return;
    const el = input.current!;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  return (
    <div class="search">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5L21 21" />
      </svg>
      <input
        ref={input}
        type="search"
        value={value}
        placeholder={t.sokHjelp}
        aria-label={t.sokHjelp}
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => onInput(e.currentTarget.value)}
        onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
      />
    </div>
  );
}

/** Salmene i potpurriet, i den rekkefølgen de spilles. */
function Order({ picks, onPicks, medley, busy }: NonNullable<Props["mix"]> & { busy: boolean }) {
  const title = (id: string) => webSongs().find((s) => s.summary.id === id)?.summary.title ?? id;
  const up = (i: number) => onPicks([...picks.slice(0, i - 1), picks[i]!, picks[i - 1]!, ...picks.slice(i + 1)]);
  return (
    <div class="order">
      <h1>{m.navn}</h1>
      <p>{medley ? t.varighet.replace("{n}", String(songMinutes(medley.txt))) : m.forFaa.replace("{min}", String(MIN_MEDLEY))}</p>
      <ol class="picks">
        {picks.map((id, i) => (
          <li key={id}>
            <b>{i + 1}</b>
            <span title={title(id)}>{title(id)}</span>
            <button disabled={busy || i === 0} aria-label={m.flyttOpp.replace("{sang}", () => title(id))} onClick={() => up(i)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 12L10 6L16 12" /></svg>
            </button>
            <button disabled={busy} aria-label={m.fjern.replace("{sang}", () => title(id))} onClick={() => onPicks(picks.filter((x) => x !== id))}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5L15 15M15 5L5 15" /></svg>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
