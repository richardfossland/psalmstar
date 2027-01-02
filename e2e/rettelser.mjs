// node rettelser.mjs <ut> <repo> <cup|blunk|stafett|quiz|fane>
// Feil som er rettet, og ikke skal komme tilbake.
import { open, sleep } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B = process.env.B ?? "http://localhost:8787", [, , O, R, W] = process.argv, ID = W === "stafett" ? "abide-with-me" : "alltid-freidig-naar-du-gaar";
const log = (...a) => console.log(W, ...a), ok = (n, v) => log(v ? "OK  " : "FEIL", n);
const notes = notesOf(readFileSync(`${R}/songs/${ID}/song.txt`, "utf8"));
// Korte lydfiler, så en salme går fort. Stafetten trenger hele den korte versjonen.
const CUT = W === "stafett" ? 600 : 8;
const init = `(()=>{const O=AudioContext;window.AudioContext=class extends O{async decodeAudioData(b){const x=await super.decodeAudioData(b);const n=Math.min(x.length,${CUT}*x.sampleRate);const y=this.createBuffer(x.numberOfChannels,n,x.sampleRate);for(let c=0;c<x.numberOfChannels;c++)y.copyToChannel(x.getChannelData(c).subarray(0,n),c);return y}}})()`;
const h = await open(B, { extra: ["--autoplay-policy=no-user-gesture-required"], init });
let sims = [];
setTimeout(() => { log("FEIL tid"); h.close(); process.exit(1); }, 170_000);
const results = () => h.until("!!document.querySelector('.results')", 90_000).then(() => sleep(2300));
const kept = (key) => h.ev(`JSON.parse(sessionStorage.getItem(${JSON.stringify(key)}))`);
/** To trykk rett etter hverandre, før skjermen rekker å tegne seg på nytt. */
const twice = (text) => h.until(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)})&&!b.disabled);if(!b)return false;b.click();b.click();return true})()`);

try {
  const code = await h.until("document.querySelector('.code')?.textContent");
  const names = { cup: ["Ingrid", "Jonas", "Emma"], blunk: ["Ingrid", "Jonas"], stafett: ["Ingrid", "Jonas", "Emma", "Noah", "Ida", "Aksel"], quiz: ["Ingrid", "Jonas"], fane: ["Ingrid"] }[W];
  sims = names.map((n, i) => Object.assign(new Sim(B, code, n, ...WINS[i % 4]), { late: 80, notes }));
  await h.until(`document.querySelectorAll('.who li').length===${names.length}`);
  await sleep(500);

  if (W === "cup") {
    await h.nav("Turnering"); await h.click("Trekk kampene"); await h.until("!!document.querySelector('.bracket')");
    const match = async () => { await h.click("Velg salme"); await sleep(150); await h.click("Alle"); await sleep(150); await h.click("Alltid freidig"); await h.click("Syng!"); };
    await match(); await results();
    // Omkampen avbrytes, og kampen synges fra turneringen igjen.
    await h.click("Syng igjen"); await sleep(1500);
    await h.click("Til turneringen"); await h.click("Trykk en gang til"); await sleep(500);
    await match(); await results();
    const songs = (await kept("psalmstar.kveld")).singers.map((s) => s.songs);
    ok(`kampen teller én gang etter avbrutt omkamp (${songs})`, songs.length === 2 && songs.every((n) => n === 1));
  }

  if (W === "blunk") {
    await h.nav("Hver for seg", "Alltid freidig");
    sims[1].drop(3000); await sleep(600);
    await h.click("Syng!"); await results();
    const n = await h.ev("document.querySelectorAll('.podium .result').length");
    ok(`den som blunket ut idet dere startet, er med (${n} i resultatet)`, n === 2);
  }

  if (W === "stafett") {
    await h.nav("Stafett", "Abide"); await h.tune("Kort versjon");
    await h.click("Syng!"); await results();
    const got = sims.filter((s) => s.screen?.screen === "result").map((s) => s.screen.score);
    ok(`seks i stafett på fire linjer: fire synger, ingen står med null (${got})`, got.length === 4 && got.every((s) => s > 0));
  }

  if (W === "quiz") {
    sims[0].gjett = () => true;
    await h.nav("Quiz"); await h.click("Start quizen");
    let bible = 0;
    for (let i = 0; i < 5; i++) {
      await h.until("document.querySelector('.right [role=status]')?.textContent.startsWith('1 av')");
      await twice("Vis svaret");
      await h.until("!!document.querySelector('.truth')");
      bible += (await h.has(".quote.is-bible")) ? 1 : 0;
      await h.click(i < 4 ? "Neste sitat" : "Se resultatet");
    }
    await sleep(500); // lagringen skjer etter at skjermen er tegnet
    const right = (await kept("psalmstar.kveld")).quiz?.[0]?.right ?? 0;
    ok(`hvert riktige svar teller én gang (${right} av ${bible})`, right === bible);
  }

  if (W === "fane") {
    await h.nav("Hver for seg", "Alltid freidig"); await h.click("Syng!"); await results();
    const before = (await kept("psalmstar.kveld")).singers.map((s) => s.points);
    // En ny fane har tom sessionStorage, men samme localStorage.
    await h.ev("window.addEventListener('pagehide',()=>sessionStorage.clear())");
    h.cmd("Page.reload"); await sleep(400); await h.cmd("Page.handleJavaScriptDialog", { accept: true }); await sleep(1000);
    const after = await h.until("document.querySelector('.code')?.textContent");
    ok(`ny fane får samme rom (${code} → ${after})`, after === code);
    const points = (await kept("psalmstar.kveld"))?.singers.map((s) => s.points);
    ok(`og kveldens poeng (${before} → ${points})`, `${before}` === `${points}`);
  }
} catch (e) {
  log("FEIL", e.message);
  await h.shot(`${O}/${W}-krasj.png`);
}
if (h.logs.length) log(h.logs.slice(0, 4));
sims.forEach((s) => s.end()); h.close(); process.exit();
