// Byggeklossene i menyen. Hver skjerm stiller ett spørsmål, og toppen er lik overalt.
import type { Player } from "@psalmstar/protocol";
import { windowOf } from "@psalmstar/glass";
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { HostRoom } from "../../room/hostRoom";
import { Icon } from "../../ui";
import { uiText } from "../../uiText";

const t = uiText.meny;

export interface Bar {
  /** Romkoden og antallet vises når mobilene er med. */
  room?: HostRoom;
  /** Det som er valgt: spillemåten, kampen eller solo. */
  name?: string;
  /** Lenken bak navnet. */
  link?: { text: string; go: () => void };
  onHelp: () => void;
}

interface Props extends Bar {
  title?: string;
  lead?: string;
  onBack: () => void;
  error?: string | null;
  class?: string;
  children: ComponentChildren;
}

export function Menu({ room, name, link, onHelp, title, lead, onBack, error, class: c = "", children }: Props) {
  const here = room?.players.value.filter((p) => p.player.connected).length ?? 0;
  // Knappen som ble trykket på, er borte. Tastatur og skjermleser fortsetter på den nye skjermen.
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!main.current!.contains(document.activeElement)) main.current!.focus({ preventScroll: true });
  }, []);
  return (
    <div class="screen">
      <div class={`stage menu ${c}`}>
        <header>
          <button class="secondary back" onClick={onBack}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5L8 12L15 19" />
            </svg>
            {t.tilbake}
          </button>
          {name && <strong>{name}</strong>}
          {link && (
            <button class="link" onClick={link.go}>
              {link.text}
            </button>
          )}
          {room?.code.value && <span class="room">{t.rom.replace("{kode}", room.code.value).replace("{n}", String(here))}</span>}
          <button class="link help" onClick={onHelp}>
            {t.hjelp}
          </button>
        </header>
        <main ref={main} tabIndex={-1}>
          {title && <h1>{title}</h1>}
          {lead && <p class="lead">{lead}</p>}
          {error && (
            <p class="warn" role="alert">
              {error}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

/** Et stort valg med tegning, navn og én kort linje. */
export function Card({ art, name, text, disabled, onPick }: { art: ComponentChildren; name: string; text: string; disabled?: boolean; onPick: () => void }) {
  return (
    <button class="card" disabled={disabled} onClick={onPick}>
      {art}
      <strong>{name}</strong>
      <span>{text}</span>
    </button>
  );
}

/** Tre korte steg og én knapp, før turneringen og quizen. */
export function Intro({ steps, go, disabled, onGo, children }: { steps: readonly string[]; go: string; disabled?: boolean; onGo: () => void; children?: ComponentChildren }) {
  return (
    <>
      <ol class="intro">
        {steps.map((s, i) => (
          <li key={s}>
            <b aria-hidden="true">{i + 1}</b>
            {s}
          </li>
        ))}
      </ol>
      <div class="bottom column">
        {children}
        <button class="primary" disabled={disabled} onClick={onGo}>
          {go}
        </button>
      </div>
    </>
  );
}

/** Alle navnene. De som er med, lyser. */
export function Names({ players, on, full, onToggle }: { players: readonly Player[]; on: readonly string[]; /** Det er ikke plass til flere. */ full?: boolean; onToggle: (id: string, on: boolean) => void }) {
  return (
    <div class={players.length > 15 ? "names crowd" : players.length > 9 ? "names many" : "names"} role="group" aria-label={uiText.sangvalg.hvemSynger}>
      {players.map((q) => {
        const is = on.includes(q.id);
        return (
          <button key={q.id} class={is ? "chip on" : "chip"} aria-pressed={is} disabled={!is && full} onClick={() => onToggle(q.id, !is)}>
            <Icon w={windowOf(q)} />
            <span>{q.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Et lite vindu oppå skjermen. Escape lukker det. */
export function Dialog({ title, class: c, onClose, children }: { title: string; class?: string; onClose: () => void; children: ComponentChildren }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => el.current!.showModal(), []);
  return (
    <dialog ref={el} class={c} aria-label={title} onClose={onClose} onClick={(e) => e.target === el.current && onClose()}>
      <div>
        <header>
          <h1>{title}</h1>
          <button class="secondary" onClick={onClose}>
            {t.lukk}
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Switch({ name, text, on, onChange }: { name: string; text: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button class="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        <strong>{name}</strong>
        {text}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}
