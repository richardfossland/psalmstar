// node stress.mjs <ut> <repo> <kveld|tilbake|omlast|lyd|feil>
import { open, sleep } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B = process.env.B ?? "http://localhost:8787", [, , O, REPO, WHAT] = process.argv, SONG = "alltid-freidig-naar-du-gaar", t0 = Date.now(); const log = (...a) => console.log(WHAT, Math.round((Date.now() - t0) / 1000) + "s", ...a);
const CUT = WHAT === "kveld" ? 9 : 25;
// Korter ned lyden, teller åpne lydkontekster, og lar testen stoppe lyden.
const init = `(()=>{try{if(!sessionStorage.getItem("psalmstar.lyd"))sessionStorage.setItem("psalmstar.lyd",JSON.stringify({autoQuiz:false}))}catch{};const O=AudioContext;window.__ctx=[];window.AudioContext=class extends O{constructor(...a){super(...a);__ctx.push(this)}
 async decodeAudioData(b){const x=await super.decodeAudioData(b);const n=Math.min(x.length,${CUT}*x.sampleRate);const y=this.createBuffer(x.numberOfChannels,n,x.sampleRate);for(let c=0;c<x.numberOfChannels;c++)y.copyToChannel(x.getChannelData(c).subarray(0,n),c);return y}
 resume(){return window.__stum?new Promise(()=>{}):super.resume()}}; window.__open=()=>__ctx.filter(c=>c.state!=='closed').length;
 ${WHAT === "feil" ? "const F=fetch;window.fetch=(u,o)=>{if(window.__gammel&&u==='/')return Promise.resolve(new Response('<html>ny</html>'));if(window.__gammel&&String(u).includes('.mp3'))return Promise.resolve(new Response('',{status:404}));return F(u,o)};const G=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...a){return window.__utenGl&&/gl/.test(a[0])?null:G.apply(this,a)};OffscreenCanvas.prototype.getContext=(g=>function(...a){return window.__utenGl&&/gl/.test(a[0])?null:g.apply(this,a)})(OffscreenCanvas.prototype.getContext);" : ""}})()`;
const h = await open(B, { extra: ["--autoplay-policy=no-user-gesture-required", "--js-flags=--expose-gc"], init }); let sims = [];
const has = (q) => h.ev(`!!document.querySelector(${JSON.stringify(q)})`), txt = (q) => h.ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\n+/g,' / ')`), ok = (n, v) => log(v ? "OK  " : "FEIL", n);
const mem = async () => { await h.cmd("HeapProfiler.collectGarbage"); return Math.round((await h.ev(`performance.memory.usedJSHeapSize`)) / 1e5) / 10; };
try {
  const code = await h.until(`document.querySelector('.code')?.textContent`), notes = notesOf(readFileSync(`${REPO}/songs/${SONG}/song.txt`, "utf8"));
  sims = ["Ingrid", "Jonas", "Emma", "Noah", "Ida", "Aksel"].map((n, i) => Object.assign(new Sim(B, code, n, ...WINS[i % 4]), { late: 80, notes }));
  await h.until(`document.querySelectorAll('.who li').length===6`);
  const songs = () => h.nav("Hver for seg", "Alltid freidig"); const out = `[...document.querySelectorAll('button')].find(b=>/^(Tilbake|Til sangvalg)/.test(b.textContent))`;
  if (WHAT === "kveld") {
    const M = ["Fyll rosevinduet", "Lag mot lag", "Stafett", "Hver for seg"], mm = [];
    for (let i = 0; i < 8; i++) {
      await h.nav(M[i % 4], null); await sleep(100);
      if (i === 3) sims[2].drop(3000); await h.click("Syng!"); await h.until(`!!document.querySelector('.results')`, 30000); mm.push([await mem(), await h.ev("__open()"), await h.ev("document.querySelectorAll('canvas').length")].join("/")); await h.click("Velg neste salme"); await sleep(150);
    }
    log("minne MB/kontekster/lerret", mm.join("  ")); await h.click("Bytt spillemåte"); await h.click("Avslutt kvelden"); await sleep(300); log(await txt(".finale")); ok("ingen lydkontekst igjen", (await h.ev("__open()")) === 0);
  }
  if (WHAT === "tilbake") {
    for (const ms of [0, 30, 120, 300, 600]) { await songs(); await h.click("Syng!"); await sleep(ms); await h.ev(out+".click()"); await sleep(60); await h.ev("document.querySelector('.corner-button.sure')?.click()"); await sleep(1500); const v = (await has(".lobby")) ? "lobby" : (await has(".menu")) ? "sangvalg" : "spill"; ok(`tilbake etter ${ms} ms: ${v}, kontekster ${await h.ev("__open()")}, mobil ${sims[0].screen.screen}`, v !== "spill" && (await h.ev("__open()")) === 0 && sims[0].screen.screen === "lobby");  }
    await h.click("Lyd og hjelp"); await h.click("Prøv en linje"); await h.ev(`document.querySelector('.back').click()`); await sleep(2500); ok("prøvelinja avbrutt: " + (await has(".menu")), await has(".menu"));
    await songs(); for (let i = 0; i < 6; i++) { await h.ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Syng!'&&!b.disabled)?.click()`); await sleep(20); await h.ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Tilbake')?.click()`); await sleep(20); await songs(); } await h.click("Syng!"); await sleep(3000); ok("hektisk klikking ender i ett spill, kontekster " + (await h.ev("__open()")), (await has(".singer")) && (await h.ev("__open()")) === 1);
    await h.click("Til sangvalg"); await h.click("Trykk en gang til"); await h.click("Tilbake"); await h.click("Tilbake"); await h.click("Syng solo"); await sleep(1500); await h.click("Tilbake"); await sleep(1000); ok("solo avbrutt, kontekster " + (await h.ev("__open()")), (await has(".lobby")) && (await h.ev("__open()")) === 0);
  }
  if (WHAT === "omlast") {
    await songs(); await h.click("Syng!"); await h.until(`!!document.querySelector('.results')`, 40000); const p0 = await txt(".evening"), pid = sims[0].pid;
    await h.click("Syng igjen"); await sleep(5000); await h.ev(`__sockets.at(-1).close(3001)`); await sleep(100); log("linja:", await txt(".notice-bar")); await sleep(1500); ok("linja er borte igjen", !(await has(".notice-bar")));
    await h.ev(`window.onbeforeunload=null;1`); await h.cmd("Page.reload"); await sleep(500); await h.cmd("Page.handleJavaScriptDialog", { accept: true }); await h.until(`document.querySelectorAll('.who li:not(.gone)').length===6`); ok("alle seks tilbake med samme id", sims[0].pid === pid);
    // Nytt rom: mobilene skanner den nye koden og beholder poengene.
    await h.ev(`(()=>{const s=JSON.parse(sessionStorage.getItem('psalmstar.rom'));s.hostToken='x'.repeat(20);sessionStorage.setItem('psalmstar.rom',JSON.stringify(s))})()`); await h.cmd("Page.reload"); await sleep(400); await h.cmd("Page.handleJavaScriptDialog", { accept: true });
    const code2 = await h.until(`(c=>c&&c!==${JSON.stringify(code)}&&c)(document.querySelector('.code')?.textContent)`, 25000); log("nytt rom", code, "→", code2);
    for (const s of sims) { s.code = code2; s.ws.onclose = null; s.ws.close(); s.connect(); } await h.until(`document.querySelectorAll('.who li:not(.gone)').length===6`); ok("samme id i det nye rommet", sims[0].pid === pid);
    await songs(); await h.click("Syng!"); await h.until(`!!document.querySelector('.results')`, 40000); log("før ", p0); log("nå  ", await txt(".evening")); ok("ingen dobbelt", (await h.ev(`JSON.parse(sessionStorage.getItem('psalmstar.kveld')).singers.length`)) <= 6);
  }
  if (WHAT === "lyd") {
    await songs(); await h.click("Syng!"); await h.until(`!!document.querySelector('.singer')`); await sleep(6000);
    await h.ev(`window.__stum=true;__ctx.at(-1).suspend()`); await h.until(`!!document.querySelector('.overlay')`, 5000); const a = await h.ev(`document.querySelectorAll('.progress i.on').length`); await h.shot(O + "/s-lyd.png"); await sleep(6000); const b = await h.ev(`document.querySelectorAll('.progress i.on').length`); ok(`klokka står når lyden står (${a}→${b})`, b === a);
    await h.ev(`window.__stum=false`); await h.click("Fortsett"); await sleep(1500); ok("i gang igjen", !(await has(".overlay"))); await h.until(`!!document.querySelector('.results')`, 40000); ok("spilte ferdig", true);
    await h.click("Velg neste salme"); await h.ev(`window.__stum=true;(O=>{window.AudioContext=class extends O{constructor(...a){super(...a);this.suspend()}}})(AudioContext)`); await h.click("Lyd og hjelp"); await h.click("Lydsjekk"); await h.click("Spill fanfaren"); await h.until(`!!document.querySelector('.sync-stage .warn')`, 40000); log("lydsjekk uten lyd:", await txt(".sync-stage .warn"));
  }
  if (WHAT === "feil") {
    await songs(); await h.ev(`window.__utenGl=true`); await h.click("Syng!"); await h.until(`!!document.querySelector('.message,.singer')`, 20000); await sleep(4000); await h.shot(O + "/s-feil.png"); log("uten grafikk:", await txt(".message")); if (await has(".message")) await h.click("Tilbake"); else { await h.click("Til sangvalg"); await h.click("Trykk en gang til"); } await sleep(300); ok("tilbake i sangvalget", (await has(".menu")) && (await h.ev("__open()")) === 0);
    await h.ev(`window.__utenGl=false;window.__gammel=true`); await songs(); await h.click("Syng!"); await h.until(`!!document.querySelector('.notice-bar button')`, 8000); await h.shot(O + "/s-gammel.png"); log("gammel side:", await txt(".notice-bar"), "|", await txt(".menu .warn"), "| mobil", sims[0].screen.screen);
    await h.ev(`window.__gammel=false`); await h.click("Last siden på nytt"); await sleep(600); await h.until(`document.querySelectorAll('.who li:not(.gone)').length===6`); ok("alle tilbake etter omlasting", true);
  }
} catch (e) { log("FEIL", e.message, await txt("#app")); await h.shot(`${O}/s-${WHAT}-feil.png`); }
if (h.logs.length) log("konsoll", h.logs.length, h.logs.slice(0, 5)); sims.forEach((s) => s.end()); h.close(); process.exit();
