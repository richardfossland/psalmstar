// Kvelden så langt (ved siden av resultatet) og avslutningen, der tredje-, andre- og førsteplassen kommer én etter én.
import { windowOf } from "@psalmstar/glass";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { BUILD_MS, calm, Icon, Lancet, spaced, Sure, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";
import { awards, standings, type Award, type Evening, type Standing } from "../../web/evening";

const t = uiText.kvelden;
const CARD_ROWS = 5;

/** Radene glir dit de skal når rekkefølgen endrer seg. */
function useGlide(): { current: HTMLElement | null } {
  const root = useRef<HTMLElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const was = tops.current;
    tops.current = new Map();
    const first = was.size === 0;
    root.current?.querySelectorAll<HTMLElement>("li[data-id]").forEach((li) => {
      const top = li.offsetTop;
      const old = was.get(li.dataset.id!);
      tops.current.set(li.dataset.id!, top);
      if (first || calm() || old === top) return;
      li.animate(old === undefined ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `translateY(${old - top}px)` }, { transform: "none" }], {
        duration: 700,
        easing: "cubic-bezier(0.3, 0, 0.2, 1)",
      });
    });
  });
  return root;
}

/** Viser først stillingen før salmen (`before`), så den nye når resultatet er bygget opp. */
export function EveningCard({ evening: now, before, onFinale }: { evening: Evening; before?: Evening; onFinale?: () => void }) {
  const [settled, setSettled] = useState(() => calm() || !before?.singers.length);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), BUILD_MS + 200);
    return () => clearTimeout(id);
  }, []);
  const evening = settled ? now : before!;
  const root = useGlide();
  const rows = standings(evening);
  const teams = now.teams.some((x) => x.songs > 0);
  return (
    <aside class="evening" ref={root}>
      <h2>{t.stilling}</h2>
      {teams && <TeamTotals evening={evening} />}
      <ol>
        {rows.slice(0, teams ? CARD_ROWS - 2 : CARD_ROWS).map((s) => (
          <Row key={s.id} s={s} />
        ))}
      </ol>
      {onFinale && (
        <button class="link" onClick={onFinale}>
          {uiText.sangvalg.avslutt}
        </button>
      )}
    </aside>
  );
}

function Row({ s }: { s: Standing }) {
  return (
    <li data-id={s.id}>
      <span class="place">{s.place}</span>
      <Icon w={windowOf(s)} />
      <span class="who-name" style={{ color: windowOf(s).text }}>
        {s.name}
      </span>
      <b>{spaced(s.points)}</b>
    </li>
  );
}

function TeamTotals({ evening }: { evening: Evening }) {
  return (
    <ul class="team-totals">
      {evening.teams.map((x, i) => (
        <li key={i}>
          <span>
            {uiText.lag[i]}
            <small>{x.songs === 1 ? t.enSalme : t.salmer.replace("{n}", String(x.songs))}</small>
          </span>
          <b>{spaced(x.points)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Hvem lagspillet endte med, og om noen har sunget færre ganger. */
function teamVerdict({ teams: [a, b] }: Evening): string | null {
  if (!a.songs && !b.songs) return null;
  if (a.songs !== b.songs) {
    const n = Math.abs(a.songs - b.songs);
    return (n === 1 ? t.lagUlikt : t.lagUliktFlere).replace("{lag}", uiText.lag[a.songs < b.songs ? 0 : 1]).replace("{n}", String(n));
  }
  if (a.points === b.points) return t.uavgjort;
  return t.lagForan.replace("{lag}", uiText.lag[a.points > b.points ? 0 : 1]);
}

const pr = uiText.priser;
const prizeText = (p: { tekst: string; enTekst?: string }, n: number): string =>
  n === 1 && p.enTekst ? p.enTekst : p.tekst.replace("{n}", spaced(n));

/** Tulleprisene, én etter én. */
function Prizes({ prizes }: { prizes: readonly Award[] }) {
  return (
    <main>
      <ol class="prizes">
        {prizes.map(({ id, winners, n }, i) => (
          <li key={id} style={{ animationDelay: `${0.3 + i * 1.5}s` }}>
            <h2>{pr[id].navn}</h2>
            <Lancet w={windowOf(winners[0]!)} level={1} size={[168, 300]} />
            <div class="name">
              {winners.map((w, k) => (
                <span key={w.id} style={{ color: windowOf(w).text }}>
                  {k > 0 && ` ${pr.og} `}
                  {w.name}
                </span>
              ))}
            </div>
            <p>{prizeText(pr[id], n)}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

export function Finale({ evening, onMore, onNew }: { evening: Evening; onMore: () => void; onNew: () => void }) {
  const rows = standings(evening);
  // Har alle sunget sammen hele kvelden, er det ingen plasser å dele ut.
  const equal = rows.length > 1 && rows.every((s) => s.place === 1);
  const top = equal ? [] : rows.slice(0, 3);
  const rest = equal ? [] : rows.slice(3);
  const best = top[0]?.points || 1;
  const n = evening.sung.length;
  const verdict = teamVerdict(evening);
  const prizes = awards(evening);
  const [party, setParty] = useState(false);
  const main = useMainFocus<HTMLDivElement>();
  const columns = Math.ceil(rows.length / (rows.length > 14 ? 3 : rows.length > 6 ? 2 : 1));
  return (
    <div class="screen">
      <div ref={main} tabIndex={-1} class="stage finale">
        <header>
          <h1>{party ? pr.tittel : t.tittel}</h1>
          <p>{party ? pr.undertittel : n === 1 ? t.enUndertittel : t.undertittel.replace("{n}", String(n))}</p>
        </header>
        {party ? <Prizes prizes={prizes} /> : <main>
          {equal && (
            <section class="equal">
              <ul class={rows.length > 14 ? "many crowd" : rows.length > 6 ? "many" : ""} style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}>
                {rows.map((s) => (
                  <li key={s.id} style={{ color: windowOf(s).text }}>
                    <Lancet w={windowOf(s)} level={1} size={[168, 300]} />
                    <span>{s.name}</span>
                  </li>
                ))}
              </ul>
              <p>
                {t.alleLikt} <b>{spaced(rows[0]!.points)}</b>
              </p>
            </section>
          )}
          {/* Førsteplassen i midten, og den kommer sist. */}
          {!equal && <ol class="steps">
            {top.map((s, i) => (
              <li key={s.id} class={`step step-${i + 1}`} style={{ animationDelay: `${0.4 + (top.length - 1 - i) * 1.6}s` }}>
                <Lancet w={windowOf(s)} level={s.points / best} size={[168, 300]} />
                <div class="place">{t.plass.replace("{n}", String(s.place))}</div>
                <div class={s.name.length > 11 ? "name long" : "name"} style={{ color: windowOf(s).text }}>
                  {s.name}
                </div>
                <div class="points">{spaced(s.points)}</div>
              </li>
            ))}
          </ol>}
          {(rest.length > 0 || verdict) && (
            <aside class={rest.length > 12 ? "evening many crowd" : rest.length > 6 ? "evening many" : "evening"}>
              {verdict && (
                <>
                  <h2>{verdict}</h2>
                  <TeamTotals evening={evening} />
                </>
              )}
              <ol>
                {rest.map((s) => (
                  <Row key={s.id} s={s} />
                ))}
              </ol>
            </aside>
          )}
        </main>}
        <footer>
          <p>
            {t.sitat} <span>{t.sted}</span>
          </p>
          {prizes.length > 0 && (
            <button class="secondary" onClick={() => setParty(!party)}>
              {party ? pr.tilbake : pr.vis}
            </button>
          )}
          <Sure class="secondary" text={t.ny} again={t.nySikker} onSure={onNew} />
          <button class="primary" onClick={onMore}>
            {t.fortsett}
          </button>
        </footer>
      </div>
    </div>
  );
}
