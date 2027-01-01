// Feil på dårlige tidspunkt. node nett.mjs <ut> <repo> nett
import { open, sleep, joinPhone } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B = process.env.B ?? "http://localhost:8787", [, , O, REPO] = process.argv, SONG = "alltid-freidig-naar-du-gaar", log = (...a) => console.log("nett", ...a), ok = (n, v) => log(v ? "OK  " : "FEIL", n);
const init = `(()=>{sessionStorage.setItem("psalmstar.lyd",JSON.stringify({autoQuiz:false,asked:true}));const O=AudioContext;window.__ctx=[];window.AudioContext=class extends O{constructor(...a){super(...a);__ctx.push(this)}
 get state(){return window.__nekt?"suspended":super.state} resume(){return window.__nekt?Promise.reject(new DOMException("nei","NotAllowedError")):super.resume()}
 async decodeAudioData(b){const x=await super.decodeAudioData(b);const n=Math.min(x.length,12*x.sampleRate);const y=this.createBuffer(x.numberOfChannels,n,x.sampleRate);for(let c=0;c<x.numberOfChannels;c++)y.copyToChannel(x.getChannelData(c).subarray(0,n),c);return y}};
 const F=fetch;window.__wasm=0;window.fetch=(u,o)=>{if(/psalmstar_wasm_bg/.test(String(u?.url??u))&&__wasm++<2)return Promise.reject(new TypeError("nett"));return F(u,o)}})()`;
const h = await open(B, { extra: ["--autoplay-policy=no-user-gesture-required"], init }); let sims = [], ph;
const has = (q) => h.ev(`!!document.querySelector(${JSON.stringify(q)})`), txt = (q) => h.ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\n+/g,' / ')`);
setTimeout(() => { log("FEIL for lang tid"); h.close(); ph?.close(); process.exit(); }, 110000);
try {
  const code = await h.until(`document.querySelector('.code')?.textContent`), notes = notesOf(readFileSync(`${REPO}/songs/${SONG}/song.txt`, "utf8"));
  sims = ["Ingrid", "Jonas"].map((n, i) => Object.assign(new Sim(B, code, n, ...WINS[i]), { late: 80, notes }));
  ph = await joinPhone(B, code, "Ekte", 2); await ph.click("Slå på"); await h.until(`document.querySelectorAll('.who li').length===3`);
  ok("poengmotoren feilet ved første lasting", (await h.ev("__wasm")) >= 2);
  await h.nav("Hver for seg", "Alltid freidig");
  await h.ev("window.__nekt=true"); await h.click("Syng!"); await h.until(`!!document.querySelector('.singer')`); ok("«Syng!» virker selv om motoren feilet først", true);
  await h.until(`!!document.querySelector('.overlay')`, 6000); await h.ev("window.__nekt=false"); await h.ev(`window.__src=0;const S=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){__src++;return S.apply(this,a)};const b=[...document.querySelectorAll("button")].find(x=>x.innerText.trim()==="Fortsett");b.click();b.click()`); await h.until(`!document.querySelector('.overlay')`, 5000); ok("«Fortsett» starter lyd som ble nektet, og bare én gang", (await h.ev("__src")) === 1);
  await h.until(`!!document.querySelector('.results')`, 30000); ok("salmen ble spilt ferdig", true); await h.click("Velg neste salme");
  // Mobilen får «fullt» når alle kobler til på nytt.
  await ph.ev(`__sockets.at(-1).onmessage({data:JSON.stringify({type:"rejected",code:"roomFull"})})`); await sleep(300);
  const t1 = await ph.ev("document.body.innerText"); ok("mobilen viser ikke «fullt», men prøver igjen: " + (await ph.ev("document.querySelector('.status')?.innerText")), !/fullt/.test(t1));
  await ph.until(`__sockets.at(-1).readyState===1&&!document.querySelector('.status')`, 12000); ok("mobilen er tilbake av seg selv", true);
  // Serveren avviser verten noen ganger, men rommet lever.
  await h.ev(`window.__block=true;__sockets.at(-1).close(3001)`); await sleep(6000); await h.ev(`window.__block=false`); await h.until(`!document.querySelector('.notice-bar')`, 12000);
  ok("samme rom etter hikke", (await h.ev(`JSON.parse(sessionStorage.getItem('psalmstar.rom')).code`)) === code);
  sims.forEach((s) => s.end()); ph.close(); await h.until(`!!document.querySelector('.notice-bar')`, 8000); log("alle borte:", await txt(".notice-bar")); await h.shot(O + "/alle-borte.png");
} catch (e) { log("FEIL", e.message, await txt("#app")); await h.shot(O + "/nett-krasj.png"); }
log("konsoll", h.logs.slice(0, 6)); h.close(); ph?.close(); process.exit();
