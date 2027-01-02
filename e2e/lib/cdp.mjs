// Liten CDP-driver: egen hodeløs Chrome per side, med falsk mikrofon.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const CH = process.env.CHROME ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
// Uansett hvordan løypa slutter, skal nettleseren lukkes. Ellers blir den stående og bruke maskinen.
const apne = new Set(); process.on("exit", () => { for (const p of apne) p.kill("SIGKILL"); });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
export async function open(url, { w = 1280, h = 720, mobile = false, wav, extra = [], init } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ss-"));
  const proc = spawn(CH, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--mute-audio", "--disable-features=AudioServiceSandbox",
    `--window-size=${w},${h}`, "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...(wav ? [`--use-file-for-fake-audio-capture=${wav}`] : []), ...extra, "about:blank"], { stdio: "ignore" }); apne.add(proc); proc.on("exit", () => apne.delete(proc));
  let t;
  for (let i = 0; i < 100 && !t; i++) {
    await new Promise((r) => setTimeout(r, 100));
    // Chrome velger en ledig port selv og skriver den i profilmappa.
    try { const p = readFileSync(join(dir, "DevToolsActivePort"), "utf8").split("\n")[0]; t = (await (await fetch(`http://127.0.0.1:${p}/json`)).json()).find((x) => x.type === "page"); } catch {}
  }
  if (!t) throw new Error("Chrome startet ikke");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(); const logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data);
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); }
    else if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) logs.push(m.params.type + ": " + m.params.args.map((a) => a.value ?? a.description).join(" "));
    else if (m.method === "Runtime.exceptionThrown") logs.push("exc: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") logs.push("log: " + m.params.entry.text + " " + (m.params.entry.url ?? "")); };
  const cmd = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cmd("Runtime.enable"); await cmd("Log.enable"); await cmd("Page.enable"); await cmd("Network.enable");
  await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const O=WebSocket;window.__sockets=[];window.__block=false;window.WebSocket=class extends O{constructor(...a){super(...(window.__block?['ws://localhost:8787/nede']:a));__sockets.push(this)}}})()` });
  if (init) await cmd("Page.addScriptToEvaluateOnNewDocument", { source: init });
  await cmd("Page.navigate", { url });
  const ev = async (x) => { const m = await cmd("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
    if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description); return m.result?.result?.value; };
  const until = async (x, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await ev(x); if (v) return v; } catch {} await new Promise((r) => setTimeout(r, 100)); } throw new Error("tidsavbrudd: " + x); };
  const click = (txt) => until(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(txt)})&&!b.disabled);if(!b)return false;b.click();return true})()`);
  const has = (q) => ev(`!!document.querySelector(${JSON.stringify(q)})`);
  /** Fra lobbyen eller menyen til siste skjerm. Uten tittel trekkes en salme. */
  const nav = async (mode, title, who) => {
    const wait = () => new Promise((r) => setTimeout(r, 150));
    if (await has(".lobby")) { await click("Kom i gang"); await until(`!document.querySelector('.lobby')`); await wait(); if (await has(".sync-stage")) { await click("Hopp over"); } await until(`!!document.querySelector('.menu h1,.bracket')`); }
    if (mode === "Turnering" && (await has(".bracket"))) return;
    if (!(await ev(`/gjøre/.test(document.querySelector('.menu h1')?.textContent)`))) { await click("Bytt spillemåte"); await wait(); }
    await click(mode); await wait(); if (mode === "Party") { await click(who ?? "To lag"); await wait(); }
    if (title === undefined) return; if (title === null) await click("Trekk en salme"); else { await click("Alle"); await wait(); await click(title); }
    await until(`!!document.querySelector('.go')`);
  };
  /** Velger lengden på siste skjerm. */
  const tune = async (name) => { await click("Tilpass"); await until(`!!document.querySelector('dialog')`); await click(name); await click("Lukk"); await until(`!document.querySelector('dialog')`); };
  const shot = async (f) => { const m = await cmd("Page.captureScreenshot", { format: "png" }); writeFileSync(f, Buffer.from(m.result.data, "base64")); };
  return { ev, until, click, nav, tune, has, shot, cmd, logs, close: () => proc.kill() };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function joinPhone(base, code, name, win, wav) {
  const p = await open(`${base}/m/#${code}`, { w: 390, h: 844, mobile: true, wav });
  await p.until(`!!document.querySelector('#navn')`);
  await p.ev(`(()=>{const i=document.querySelector('#navn');i.value=${JSON.stringify(name)};i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('.window input')[${win}].click()})()`);
  await sleep(150);
  return p;
}
