import { windowOf } from "@psalmstar/glass";
import type { HostRoom } from "../../room/hostRoom";
import { Lancet, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import type { SyncResult } from "../../web/syncCheck";

const t = uiText.lydsjekk;

export type SyncState = { s: "offer" } | { s: "running" } | { s: "done"; result: SyncResult };

interface Props {
  room: HostRoom;
  state: SyncState;
  error: string | null;
  /** Teksten på knappen videre: sangvalget eller lobbyen. */
  next: string;
  onRun: () => void;
  onNext: () => void;
}

/** Lydsjekken: ett vindu per mobil, som tennes når mobilen har hørt fanfaren. */
export function SyncCheck({ room, state, error, next, onRun, onNext }: Props) {
  const main = useMainFocus(state.s);
  const here = room.players.value.filter((p) => p.player.connected);
  const ms = (id: string) => (state.s === "done" ? (state.result.get(id) ?? null) : null);
  const deaf = state.s === "done" ? here.filter((p) => state.result.has(p.player.id) && ms(p.player.id) === null) : [];
  const [title, text] =
    state.s === "offer"
      ? [t.tittel, t.tekst]
      : state.s === "running"
        ? [t.lytter, t.lytterTekst]
        : deaf.length === 0
          ? [t.klar, t.klarTekst]
          : [t.ikkeAlle, t.ikkeAlleTekst];
  return (
    <div class="screen">
      <main ref={main} tabIndex={-1} class="stage sync-stage">
        <div aria-live="polite">
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        <ul class={here.length > 16 ? "many crowd" : here.length > 6 ? "many" : ""}>
          {here.map(({ player: p }) => {
            const w = windowOf(p);
            const lit = ms(p.id) !== null;
            return (
              <li key={p.id} class={state.s === "running" ? "listening" : ""}>
                <Lancet w={w} level={lit ? 1 : 0} size={[110, 230]} />
                <strong style={{ color: w.text }}>{p.name}</strong>
                <span>{state.s !== "done" || !state.result.has(p.id) ? "" : lit ? t.hort : t.hortIkke}</span>
              </li>
            );
          })}
        </ul>
        {error && (
          <p class="warn" role="alert">
            {error}
          </p>
        )}
        <footer>
          {state.s === "done" && deaf.length === 0 ? (
            <>
              <button class="primary" onClick={onNext}>
                {next}
              </button>
              <button class="secondary" onClick={onRun}>
                {t.igjen}
              </button>
            </>
          ) : (
            <>
              <button class="primary" disabled={state.s === "running" || here.length === 0} onClick={onRun}>
                {state.s === "offer" ? t.start : state.s === "running" ? t.spiller : t.igjen}
              </button>
              <button class="secondary" onClick={onNext}>
                {state.s === "done" ? t.videre : t.hoppOver}
              </button>
            </>
          )}
        </footer>
      </main>
    </div>
  );
}
