// pnpm e2e [løype …]   Starter en lokal server og kjører løypene. Uten navn kjøres alle.
// PORT=8790 gir egen port, SAMTIDIG=3 færre på en gang, B=https://… kjører mot en side som alt er ute.
// UT=/mappe legger skjermbildene et annet sted, ALT=1 skriver ut alt løypene sier.
// Krever at sidene er bygget: pnpm build && pnpm --filter @psalmstar/worker build
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HER = fileURLToPath(new URL(".", import.meta.url)), REPO = join(HER, "..");
const PORT = +(process.env.PORT ?? 8787), B = process.env.B ?? `http://localhost:${PORT}`, SAMTIDIG = +(process.env.SAMTIDIG ?? 5), UT = process.env.UT ?? join(HER, "ut");
/** navn: [fil, argumenter etter utmappa] */
const LOYPER = {
  meny6: ["meny", "6"], meny30: ["meny", "30"],
  "party-lag": ["party", REPO, "lag"], "party-alene": ["party", REPO, "alene"], "party-mange": ["party", REPO, "mange"],
  cup: ["cup", REPO, "cup"], "cup-stor": ["cup", REPO, "stor"],
  solo: ["solo", REPO, "hel"], "solo-feil": ["solo", REPO, "feil"],
  potpurri: ["potpurri", REPO, "pot"], kort: ["potpurri", REPO, "kort"],
  kveld: ["stress", REPO, "kveld"], tilbake: ["stress", REPO, "tilbake"], omlast: ["stress", REPO, "omlast"], lyd: ["stress", REPO, "lyd"], feil: ["stress", REPO, "feil"],
  nett: ["nett", REPO], safari: ["safari", REPO],
  "rett-cup": ["rettelser", REPO, "cup"], "rett-blunk": ["rettelser", REPO, "blunk"], "rett-stafett": ["rettelser", REPO, "stafett"], "rett-quiz": ["rettelser", REPO, "quiz"], "rett-fane": ["rettelser", REPO, "fane"],
};
const valgt = process.argv.slice(2), ukjent = valgt.filter((n) => !LOYPER[n]);
if (ukjent.length) { console.error(`Ukjent løype: ${ukjent.join(", ")}. Velg blant ${Object.keys(LOYPER).join(", ")}`); process.exit(2); }

let server;
const stopp = () => { try { if (server) process.kill(-server.pid); } catch {} };
process.on("exit", stopp); for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
const svarer = () => fetch(B).then((r) => r.ok, () => false);
if (!process.env.B) {
  if (await svarer()) { console.error(`Port ${PORT} er opptatt. Velg en annen med PORT=…`); process.exit(2); }
  // Egen gruppe, så hele serveren stopper med oss. Egen lagring og feilsøkingsport, så flere kan kjøre samtidig.
  server = spawn("npx", ["wrangler", "dev", "--port", `${PORT}`, "--inspector-port", `${PORT + 1000}`, "--persist-to", mkdtempSync(join(tmpdir(), "psalmstar-e2e-"))], { cwd: join(REPO, "worker"), stdio: "ignore", detached: true });
  for (let i = 0; i < 80 && !(await svarer()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await svarer())) { console.error("Serveren startet ikke. Er sidene bygget?"); process.exit(2); }
}

const kjor = (navn) => new Promise((ferdig) => {
  const [fil, ...args] = LOYPER[navn], ut = join(UT, navn), t0 = Date.now(); mkdirSync(ut, { recursive: true });
  const p = spawn(process.execPath, ["--no-warnings", join(HER, `${fil}.mjs`), ut, ...args], { env: { ...process.env, B } }); let tekst = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (tekst += d));
  const klokke = setTimeout(() => p.kill(), 200_000);
  p.on("close", (kode) => {
    clearTimeout(klokke);
    // «NotAllowedError: nei» er den nektede mikrofonen løypa lager selv.
    const feil = tekst.split("\n").filter((l) => /FEIL|Error:/.test(l) && !/^\s+'error: |konsoll|NotAllowedError: nei/.test(l)), ok = !feil.length && kode === 0;
    console.log(`${ok ? "OK  " : "FEIL"} ${navn} (${Math.round((Date.now() - t0) / 1000)} s)`); if (!ok || process.env.ALT) console.log(tekst.trimEnd().replace(/^/gm, "     "));
    ferdig(ok);
  });
});
const ko = valgt.length ? valgt : Object.keys(LOYPER), svar = [], antall = ko.length;
await Promise.all(Array.from({ length: SAMTIDIG }, async () => { for (let n; (n = ko.shift()); ) svar.push(await kjor(n)); }));
console.log(`${svar.filter(Boolean).length} av ${antall} løyper gikk bra. Skjermbilder ligger i ${UT}.`);
process.exit(svar.every(Boolean) ? 0 : 1);
