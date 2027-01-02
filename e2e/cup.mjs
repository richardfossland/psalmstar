// node cup.mjs <ut> <repo> <cup|stor|snakk>
import { open, sleep } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B=process.env.B??"http://localhost:8787",[,,O,R,W]=process.argv,ID="alltid-freidig-naar-du-gaar",log=(...a)=>console.log(W,...a);
const CUT=W==="snakk"?48:8, notes=notesOf(readFileSync(`${R}/songs/${ID}/song.txt`,"utf8"));
const init=`(()=>{const O=AudioContext;window.AudioContext=class extends O{async decodeAudioData(b){const x=await super.decodeAudioData(b);const n=Math.min(x.length,${CUT}*x.sampleRate);const y=this.createBuffer(x.numberOfChannels,n,x.sampleRate);for(let c=0;c<x.numberOfChannels;c++)y.copyToChannel(x.getChannelData(c).subarray(0,n),c);return y}};
window.__sagt=[];new MutationObserver(()=>{const s=document.querySelector('.says')?.textContent;if(s&&s!==__sagt.at(-1)?.[1])__sagt.push([Math.round(performance.now()),s])}).observe(document,{subtree:true,childList:true,characterData:true})})()`;
const h=await open(B,{extra:["--autoplay-policy=no-user-gesture-required"],init});let sims=[];setTimeout(()=>{console.log(W,"FEIL for lang tid");h.close();process.exit()},170000);
const shot=(n)=>h.shot(`${O}/${W}-${n}.png`),txt=(q)=>h.ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\n+/g,' / ')`),has=(q)=>h.ev(`!!document.querySelector(${JSON.stringify(q)})`),ok=(n,v)=>log(v?"OK  ":"FEIL",n);
const cut=()=>h.ev(`JSON.stringify([...document.querySelectorAll('.stage *,.hud header *,.results *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.bottom>721||r.right>1281)&&!e.closest('.song-list,svg,.lancet,.rose')}).slice(0,4).map(e=>e.className||e.tagName).concat([...document.querySelectorAll('button,.bracket span,.versus strong,.says,h2,.chip span')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>'bred: '+e.textContent)))`);
const toCup=async()=>{await h.nav("Turnering");await sleep(300)};
const pair=()=>h.ev("[...document.querySelectorAll('.versus strong')].map(e=>e.textContent)");
const sing=async(loser)=>{const p=await pair();for(const s of sims){s.notes=notes;if(p.includes(s.name)&&s.name===(loser===undefined?p[1]:loser))s.notes=[]}await h.click("Velg salme");await sleep(150);await h.click("Alle");await sleep(150);await h.click("Alltid freidig");await h.click("Syng!");return p};
const fin=async()=>{await h.until("!!document.querySelector('.results')",30000);await sleep(2300)};
setTimeout(()=>{log("FEIL tid");h.close();process.exit()},150000);
try{const code=await h.until("document.querySelector('.code')?.textContent");
 const N=W==="stor"?["Ingrid","Jonas","Emma","Noah","Ida","Aksel","Maximilian-Al","Sofie","Oskar","Nora","Filip","Ella","Jakob","Maja","Lukas","Wilhelmina Wo"]:W==="snakk"?["Ingrid","Jonas"]:["Ingrid","Jonas","Emma","Noah","Ida"];
 sims=N.map((n,i)=>Object.assign(new Sim(B,code,n,...WINS[i%4]),{late:80,notes}));await h.until(`document.querySelectorAll('.who li').length===${N.length}`);await sleep(500);
 if(W==="stor"){await shot("lobby");log("lobby",await cut());await h.click("Lyd og hjelp");await h.click("Slik gjør dere");await sleep(400);await shot("arr");log("arr",await cut());await h.click("Tilbake");await toCup();await shot("hvem");log("hvem",await cut());await h.click("Trekk kampene");await h.until("!!document.querySelector('.bracket')");await sleep(400);await shot("oppsett");log("oppsett",await cut());}
 if(W==="snakk"){sims[1].late=80;await h.nav("Hver for seg","Alltid freidig");await h.click("Syng!");await h.until("!!document.querySelector('.says')",30000);await sleep(500);await shot("replikk");
  // Først godt, så stille begge to.
  await sleep(14000);sims.forEach(s=>s.notes=[]);await h.until("!!document.querySelector('.results')",50000);log("sagt",JSON.stringify(await h.ev("__sagt.map(([t,s],i,a)=>[i?Math.round((t-a[i-1][0])/100)/10:0,s])")));await sleep(300);log("tittel i resultatet:",await txt(".hud header"));}
 if(W==="cup"){await toCup();await h.click("Trekk kampene");await h.until("!!document.querySelector('.bracket')");await sleep(400);log(await txt(".bracket"));await shot("1");
  let p=await sing();await sleep(3500);log("i spillet:",await txt(".hud header"),"| andre:",sims.find(s=>!p.includes(s.name)).screen.screen);await fin();log("res:",p.join(" mot "),"→",await txt(".team-points"),await cut());await shot("res");
  // Omkamp: taperen bytter.
  sims.forEach(s=>s.notes=s.name===p[0]?[]:notes);await h.click("Syng igjen");await sleep(1500);await fin();const o=await txt(".team-points");ok("omkampen erstatter: "+o,o.startsWith(p[1]));
  await h.click("Til turneringen");await sleep(400);const q=await pair();const s=sims.find(s=>s.name===q[0]);log("mobilen:",JSON.stringify(s.screen));ok("de neste får beskjed",/neste kamp/.test(s.screen.message??""));
  // Uavgjort: begge tause.
  sims.forEach(s=>s.notes=[]);await h.click("Velg salme");await sleep(300);await h.click("Alle");await sleep(150);await h.click("Alltid freidig");await sleep(300);await shot("velg");log("velg:",await txt(".go"));await h.click("Syng!");await fin();log("likt:",await txt(".team-points"));await h.click("Til turneringen");await sleep(300);log(await txt(".chosen"));await shot("likt");await h.click("Trekk lodd");await sleep(400);
  // Avbrutt kamp teller ikke. Omlasting beholder turneringen.
  const before=await txt(".bracket");const r=await sing();await sleep(2500);await h.click("Til turneringen");await h.click("Trykk en gang til");await sleep(300);ok("avbrutt kamp teller ikke",before===await txt(".bracket"));
  h.cmd("Page.reload");await sleep(400);await h.cmd("Page.handleJavaScriptDialog",{accept:true});await sleep(1500);await h.until("document.querySelectorAll('.who li:not(.gone)').length===5",15000);await h.click("Kom i gang");await sleep(300);if(await has(".sync-stage"))await h.click("Hopp over");await sleep(500);ok("turneringen er der etter omlasting",before===await txt(".bracket"));
  // En faller fra.
  const g=sims.find(s=>s.name===r[1]);g.end();await sleep(900);log("borte:",await txt(".chosen"));await shot("borte");await h.click("Meld av ");await sleep(500);log(await txt(".chosen"));
  while(await has(".versus")){const f=await sing();await fin();log("finale?",f.join(" mot "),await txt(".team-points"));await h.click("Til turneringen");await sleep(400)}
  log(await txt(".chosen"),"|",await cut());await shot("vinner");await h.click("Ny turnering");await sleep(300);ok("ny trekning",await has(".intro"));}
}catch(e){log("FEIL",e.message);await shot("krasj")}
if(h.logs.length)log(h.logs.slice(0,4));sims.forEach(s=>s.done||s.end());h.close();process.exit();
