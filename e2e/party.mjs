// node party.mjs <ut> <repo> <lag|alene|mange> [sang-id]
import { open, sleep, joinPhone } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B = process.env.B ?? "http://localhost:8787", [, , O, REPO, K] = process.argv, SONG = "alltid-freidig-naar-du-gaar", T0 = Date.now(), log = (...a) => console.log(K, ((Date.now() - T0) / 1000).toFixed(0) + "s", ...a), ok = (n, v) => log(v ? "OK  " : "FEIL", n);
// Tvinger fram en plan med avstemning ved å trekke frø til det passer (bare i testen).
const init = `(()=>{sessionStorage.setItem("psalmstar.lyd",JSON.stringify({autoQuiz:false,asked:true,autoPreview:false}));const P=JSON.parse;let last=0;window.__fps=[];const f=(t)=>{if(last)__fps.push(t-last);last=t;requestAnimationFrame(f)};requestAnimationFrame(f);
 const Q=JSON.parse;JSON.parse=function(s,r){const v=Q.call(JSON,s,r);if(v&&v.type==="songLoaded"&&v.party){window.__plan=v.party;if(!v.party.turns.some(t=>t.kind==="style")){const x=v.party.turns.at(-1);x.kind="style";x.parts=[]}}return v}})()`;
const h = await open(B, { extra: ["--autoplay-policy=no-user-gesture-required"], init }); let sims = [], ph;
const txt = (q) => h.ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\n+/g,' / ')`);
setTimeout(() => { log("FEIL for lang tid"); h.close(); ph?.close(); process.exit(); }, 130000);
try {
  const code = await h.until(`document.querySelector('.code')?.textContent`), notes = notesOf(readFileSync(`${REPO}/songs/${SONG}/song.txt`, "utf8"));
  const N = K === "mange" ? 29 : K === "lag" ? 5 : 2, names = "Ingrid Jonas Noah Emma Ida Aksel Sofie Oskar Maja Filip Nora Jakob Ella Emil Olivia Lucas Sara Henrik Thea Magnus Frida Tobias Astrid Sander Leah Mathias Hedda William Selma".split(" ");
  sims = names.slice(0, N).map((n, i) => Object.assign(new Sim(B, code, n, ...WINS[i % 4]), { late: 80, notes, stem: (q) => q.options[i % q.options.length].id }));
  ph = await joinPhone(B, code, "Ekte", 2); await ph.click("Slå på"); await h.until(`document.querySelectorAll('.who li').length>=${N + 1}`);
  await h.nav("Party", "Alltid freidig", K === "alene" ? "Alle mot alle" : "To lag"); await h.tune("Kort versjon");
  await sleep(300); await h.shot(`${O}/${K}-valg.png`); const over = await h.ev(`(()=>{const c=document.querySelector('.menu main');return [c.scrollHeight-c.clientHeight, getComputedStyle(c).overflow]})()`); log("valg:", await txt(".go"), over);
  await h.click("Syng!"); await h.until(`!!document.querySelector('.challenge')`, 20000); let plan = await h.ev("__plan"); for (let i = 0; i < 25 && !["antiphon", "swap"].includes(plan.turns[1]?.kind); i++) { await h.click("Til sangvalg"); await h.until(`!!document.querySelector('.themes')`); await h.click("Alle"); await h.click("Alltid freidig"); await h.click("Syng!"); await h.until(`!!document.querySelector('.challenge')`, 20000); plan = await h.ev("__plan"); } log("plan", plan.turns.map((t) => `${t.kind}@${(t.startMs / 1000).toFixed(0)}-${(t.endMs / 1000).toFixed(0)}${t.parts.length ? "x" + t.parts.length : ""}`).join(" "), "lag", plan.teams.map((t) => t.length).join("+"));
  await sleep(1200); await h.shot(`${O}/${K}-start.png`); await ph.shot(`${O}/${K}-mobil.png`);
  let seen = "", n = 0;
  while (!(await h.ev(`!!document.querySelector('.results')`))) { const c = await txt(".challenge"); if (c && c !== seen) { seen = c; const w = await h.ev(`(()=>{const a=document.querySelector('.challenge').getBoundingClientRect(),b=document.querySelector('.progress').getBoundingClientRect();return Math.round(b.left-a.right)})()`); log("vises:", c, "| luft", w, "| mobil:", await ph.ev(`document.querySelector('.foot')?.innerText.replace(/\\n/g,' / ')`)); await sleep(900); if (!c.startsWith("Snart")) { await sleep(3000); await h.shot(`${O}/${K}-${++n}.png`); } } await sleep(150); }
  await sleep(700); log("avstemning:", await txt(".vote")); log("mobil:", await ph.ev(`document.body.innerText.replace(/\\n+/g,' / ')`)); await ph.shot(`${O}/${K}-stem.png`);
  if (await ph.ev(`!!document.querySelector('.answers')`)) await ph.ev(`document.querySelector('.answers button').click()`);
  await sleep(4500); log("vant:", await txt(".vote")); await h.shot(`${O}/${K}-resultat.png`); log("resultat:", await txt(".results")); log("lagret:", await h.ev(`(()=>{const o=[];for(const st of [sessionStorage,localStorage])for(let i=0;i<st.length;i++){const k=st.key(i),v=st.getItem(k);if(v.includes("singers")){const e=JSON.parse(v);o.push(k,e.singers.length,JSON.stringify((e.votes||[]).map(x=>x.name+x.right)),e.singers.map(x=>x.name+x.points).join())}}return o.join(" | ")})()`), "lag:", plan.teams.map((t) => t.length).join());
  if (K === "mange") { await sleep(2500); log("topp etter litt:", await txt(".evening")); } const left = await ph.ev(`document.body.innerText.replace(/\\n+/g,' / ')`); log("mobil etterpå:", left); ok("mobilen er tilbake på resultatet", /\d/.test(left) && !/Halleluja!/.test(left));
  log("beskjeder til Ingrid:", JSON.stringify(sims[0].log.filter((x) => x[0] === "singing").map((x) => `${x[1]}:${(x[2] ?? "").replace("\n", " · ")}`)));
  const f = await h.ev(`(()=>{const a=__fps.slice(200).sort((x,y)=>x-y);return [a[a.length>>1],a[Math.floor(a.length*.95)],a[Math.floor(a.length*.99)]].map(x=>+x.toFixed(1))})()`); log("ms per bilde (median, 95 %, 99 %)", f);
  await h.click("Syng igjen"); await h.until(`!!document.querySelector('.challenge')`, 15000); ok("syng igjen trekker på nytt", JSON.stringify(await h.ev("__plan")) !== JSON.stringify(plan));
  await h.click("Til sangvalg"); await sleep(500); ok("tilbake i sangvalget", await h.ev(`!!document.querySelector('.themes')`));
} catch (e) { log("FEIL", e.message, await txt("#app")); await h.shot(`${O}/${K}-krasj.png`); }
log("konsoll", h.logs.slice(0, 6)); sims.forEach((s) => s.end()); h.close(); ph?.close(); process.exit();
