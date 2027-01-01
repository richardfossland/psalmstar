// node safari.mjs <ut> <repo>   Én hel salme i WebKit (motoren i Safari), med en mobilside i samme motor.
// Nær Safari, men ikke det samme som en iPhone. WEBKIT=/sti/pw_run.sh bruker en annen WebKit.
import { readFileSync } from "node:fs";
import { webkit, devices } from "playwright-core";
import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B = process.env.B ?? "http://localhost:8787", [, , O, REPO] = process.argv, log = (...a) => console.log("safari", ...a), ok = (n, v) => log(v ? "OK  " : "FEIL", n);
const b = await webkit.launch({ executablePath: process.env.WEBKIT }), sims = [], logs = [];
setTimeout(() => { log("FEIL tid"); b.close(); process.exit(1); }, 120000);
/** WebKit har ingen falsk mikrofon, så siden får en ren tone i stedet. */
const MIC = `MediaDevices.prototype.getUserMedia=async()=>{const c=new AudioContext(),d=c.createMediaStreamDestination(),o=new OscillatorNode(c,{frequency:440}),g=new GainNode(c,{gain:0.2});o.connect(g).connect(d);o.start();return d.stream}`;
const KORT = `(()=>{const O=AudioContext;window.AudioContext=class extends O{async decodeAudioData(b){const x=await super.decodeAudioData(b),n=Math.min(x.length,20*x.sampleRate),y=this.createBuffer(x.numberOfChannels,n,x.sampleRate);for(let c=0;c<x.numberOfChannels;c++)y.copyToChannel(x.getChannelData(c).subarray(0,n),c);return y}}})()`;
const side = async (opt, url, init) => { const p = await (await b.newContext(opt)).newPage(); p.on("pageerror", (e) => logs.push(e.message)); p.on("console", (m) => m.type() === "error" && logs.push(m.text())); await p.addInitScript(init); await p.goto(url); return p; };
try {
  const h = await side({ viewport: { width: 1280, height: 720 } }, B, KORT), knapp = (p, t) => p.locator("button:enabled", { hasText: t }).first().click({ timeout: 10000 });
  const code = await h.locator(".code").textContent({ timeout: 15000 }), notes = notesOf(readFileSync(`${REPO}/songs/alltid-freidig-naar-du-gaar/song.txt`, "utf8"));
  ["Ingrid", "Jonas"].forEach((n, i) => sims.push(Object.assign(new Sim(B, code, n, ...WINS[i]), { late: 80, notes })));
  const m = await side(devices["iPhone 13"], `${B}/m/#${code}`, MIC); await m.fill("#navn", "Safari"); await m.screenshot({ path: `${O}/mobil-navn.png` }); await knapp(m, "Slå på");
  await h.waitForFunction(() => document.querySelectorAll(".who li").length === 3, null, { timeout: 15000 }); ok("mobilsiden i WebKit er med", true); await h.screenshot({ path: `${O}/lobby.png` });
  await knapp(h, "Kom i gang"); await knapp(h, "Hopp over"); await knapp(h, "Hver for seg"); await knapp(h, "Alle"); await h.screenshot({ path: `${O}/liste.png` }); await knapp(h, "Alltid freidig"); await h.waitForTimeout(600); await h.screenshot({ path: `${O}/klar.png` });
  ok("utdraget spilles", (await h.locator(".pick .secondary").innerText()).startsWith("Stopp")); await knapp(h, "Syng!"); await h.locator(".singer").first().waitFor({ timeout: 20000 }); await h.waitForTimeout(9000); await h.screenshot({ path: `${O}/spill.png` }); await m.screenshot({ path: `${O}/mobil-spill.png` });
  await h.locator(".results").waitFor({ timeout: 40000 }); await h.waitForTimeout(2300); await h.screenshot({ path: `${O}/resultat.png` }); const res = (await h.locator(".results").innerText()).replace(/\n+/g, " / "); log(res);
  ok("mobilen i WebKit sendte toner og fikk poeng", /Safari \/ [^/]+ \/ [1-9]/.test(res)); ok("simulerte sangere fikk poeng for alt de sang på 20 sekunder", /Ingrid \/ [^/]+ \/ [2-9] \d{3}/.test(res.replace(/\u00a0|\u202f/g, " ")));
} catch (e) { log("FEIL", e.message.slice(0, 400)); }
log("konsoll", logs.slice(0, 6)); sims.forEach((s) => s.end()); await b.close(); process.exit();
