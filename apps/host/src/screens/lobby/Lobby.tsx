import { petalAt, petalSvg, roseSvg, windowOf, type GlassWindow } from "@psalmstar/glass";
import qrcode from "qrcode-generator";
import { MAX_PLAYERS_PER_ROOM } from "@psalmstar/protocol";
import { useMemo } from "preact/hooks";
import kunngjoringer from "../../../../../content/kunngjoringer.nb.json";
import guide from "../../../../../content/guide.nb.json";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, Sure, Svg, Ticker, useMainFocus } from "../../ui";
import { uiText } from "../../uiText";

const t = uiText.lobby;

/** QR-koden som SVG, med den hvite kanten på fire ruter som kameraene trenger. */
export function qrSvg(data: string): string {
  const qr = qrcode(0, "M");
  qr.addData(data);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const DARK_ROSE = new Map([12, MAX_PLAYERS_PER_ROOM].map((n) => [n, roseSvg(656, { petals: Array(n).fill(null) })]));

/** Et tent felt. Det toner inn når noen blir med, uten at hjulet stopper. */
const Petal = ({ i, n, w }: { i: number; n: number; w: GlassWindow }) => <Svg class="petal" html={useMemo(() => petalSvg(656, i, n, w), [i, n, w])} />;

interface Props {
  room: HostRoom;
  onStart: () => void;
  onSolo: () => void;
  onHelp: () => void;
  error: string | null;
}

/** Rosevinduet med QR-koden i midten. Hver som blir med, tenner et felt. */
export function Lobby({ room, onStart, onSolo, onHelp, error }: Props) {
  const main = useMainFocus();
  const code = room.code.value;
  const players = room.players.value;
  const status = room.status.value;
  const lit = players.filter((p) => p.player.connected);
  const here = lit.length > 0;
  // Tolv felt til vanlig. Blir de flere, får vinduet plass til alle.
  const petals = lit.some((p) => p.petal >= 12) ? MAX_PLAYERS_PER_ROOM : 12;

  const qr = useMemo(() => (code ? qrSvg(room.joinUrl) : null), [code]);

  return (
    <div class="screen">
      <div class="stage lobby">
        <div class="rose">
          <div class="wheel">
            <Svg html={DARK_ROSE.get(petals)!} />
            {lit.map((p) => (
              <Petal key={`${p.player.id}${petals}-${p.petal}${p.player.avatar}`} i={petalAt(p.petal, petals)} n={petals} w={windowOf(p.player)} />
            ))}
          </div>
          {qr && status !== "replaced" && <Svg class="qr" html={qr} />}
        </div>
        <main ref={main} tabIndex={-1}>
          <h1 class="logo">PsalmStar</h1>
          {status === "replaced" || status === "failed" ? (
            <div class="notice" role="alert">
              <p>{status === "replaced" ? t.overtatt : t.feilet}</p>
              <button class="primary" onClick={() => void room.create()}>
                {status === "replaced" ? t.nyttRom : t.provIgjen}
              </button>
            </div>
          ) : (
            <>
              <p class="lead">
                {t.skann}
                <br />
                <strong>{location.host}/m</strong>
              </p>
              {code ? (
                <div class="code" role="img" aria-label={t.romkode.replace("{kode}", [...code].join(" "))}>
                  {[...code].map((c, i) => (
                    <span key={i}>{c}</span>
                  ))}
                </div>
              ) : (
                <p class="dim">{t.venterPaaRom}</p>
              )}
              {/* Først i rekkefølgen, så tastaturet når «Kom i gang» før ×-knappene. CSS legger den nederst. */}
              <div class="actions">
                <button class="primary" disabled={!here} onClick={onStart}>
                  {t.start}
                </button>
                <div class="links">
                  <button class="link" onClick={onSolo}>
                    {t.solo}
                  </button>
                  <button class="link" onClick={onHelp}>
                    {uiText.meny.hjelp}
                  </button>
                </div>
              </div>
              {players.length === 0 ? (
                <>
                  <ol class="how">
                    {guide.lobbySteg.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <p class="dim">{t.tennerFelt}</p>
                </>
              ) : (
                <>
                  <h2>{t.erMed.replace("{n}", String(lit.length))}</h2>
                  <ul class={players.length > 21 ? "who many crowd" : players.length > 8 ? "who many" : "who"}>
                    {players.map(({ player: p }) => (
                      <li key={p.id} class={p.connected ? "" : "gone"} style={{ color: windowOf(p).text }}>
                        <Icon w={windowOf(p)} />
                        <span>{p.name}</span>
                        <Sure
                          class="remove"
                          text="×"
                          again="×?"
                          label={[t.fjern.replace("{navn}", () => p.name), t.fjernSikker.replace("{navn}", () => p.name)]}
                          onSure={() => room.roster.kick(p.id)}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {status === "lost" && (
                <p class="warn" role="status">
                  {t.brutt}
                </p>
              )}
              {error && (
                <p class="warn" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </main>
        <Ticker label={kunngjoringer.merke} lines={kunngjoringer.kunngjoringer} />
      </div>
    </div>
  );
}
