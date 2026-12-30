import { petalSvg, roseSvg, windowOf, type GlassWindow } from "@psalmstar/glass";
import qrcode from "qrcode-generator";
import { useMemo } from "preact/hooks";
import guide from "../../../../../content/guide.nb.json";
import type { HostRoom } from "../../room/hostRoom";
import { Icon, Svg } from "../../ui";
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

const DARK_ROSE = roseSvg(656, { petals: Array(12).fill(null) });

/** Et tent felt. Det toner inn når noen blir med, uten at hjulet stopper. */
const Petal = ({ i, w }: { i: number; w: GlassWindow }) => <Svg class="petal" html={useMemo(() => petalSvg(656, i, 12, w), [i, w])} />;

interface Props {
  room: HostRoom;
  onSongs: () => void;
  onPractice: () => void;
  onSync: () => void;
  onLocal: () => void;
  busy: boolean;
  error: string | null;
}

/** Rosevinduet med QR-koden i midten. Hver som blir med, tenner et felt. */
export function Lobby({ room, onSongs, onPractice, onSync, onLocal, busy, error }: Props) {
  const code = room.code.value;
  const players = room.players.value;
  const status = room.status.value;
  const here = players.some((p) => p.player.connected);

  const qr = useMemo(() => (code ? qrSvg(room.joinUrl) : null), [code]);

  return (
    <div class="screen">
      <div class="stage lobby">
        <div class="rose">
          <div class="wheel">
            <Svg html={DARK_ROSE} />
            {players
              .filter((p) => p.player.connected)
              .map((p) => (
                <Petal key={`${p.player.id}${p.petal}${p.player.avatar}`} i={p.petal} w={windowOf(p.player)} />
              ))}
          </div>
          {qr && status !== "replaced" && <Svg class="qr" html={qr} />}
        </div>
        <main>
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
                  <h2>{t.erMed.replace("{n}", String(players.filter((p) => p.player.connected).length))}</h2>
                  <ul class={players.length > 8 ? "who many" : "who"}>
                    {players.map(({ player: p }) => (
                      <li key={p.id} class={p.connected ? "" : "gone"} style={{ color: windowOf(p).text }}>
                        <Icon w={windowOf(p)} />
                        <span>{p.name}</span>
                        <button
                          class="remove"
                          aria-label={t.fjern.replace("{navn}", p.name)}
                          title={t.fjern.replace("{navn}", p.name)}
                          onClick={() => room.roster.kick(p.id)}
                        >
                          ×
                        </button>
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
              <div class="actions">
                <button class="primary" disabled={!here} onClick={onSongs}>
                  {t.velgSang}
                </button>
                <div class="links">
                  <button class="link" disabled={!here || busy} onClick={onPractice}>
                    {t.prove}
                  </button>
                  <button class="link" disabled={!here || busy} onClick={onSync}>
                    {t.lydsjekk}
                  </button>
                  <button class="link" onClick={onLocal}>
                    {t.utenMobil}
                  </button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
