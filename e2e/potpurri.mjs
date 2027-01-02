// node potpurri.mjs <ut> <repo> <pot|kort|valg>
import { open, sleep, joinPhone } from "./lib/cdp.mjs"; import { readFileSync } from "node:fs"; import { Sim, WINS, notesOf } from "./lib/sim.mjs";
const B=process.env.B??"http://localhost:8787",[,,O,R,K]=process.argv,log=(...a)=>console.log(K,...a),ok=(x,v,y="")=>log(v?"OK  ":"FEIL",x,y);
const {medley,shorten}=await import(R+"/apps/host/src/web/medley.ts");
const load=id=>{const txt=readFileSync(`${R}/songs/${id}/song.txt`,"utf8");return{summary:{id,title:/#TITLE:(.*)/.exec(txt)[1]},txt,metaJson:"{}",audioUrl:id,tags:[],organ:JSON.parse(readFileSync(`${R}/songs/${id}/orgel.json`))}};
const h=await open(B,{extra:["--autoplay-policy=no-user-gesture-required"]});let sims=[];
setTimeout(()=>{log("FEIL for lang tid");h.close();process.exit()},150000);
const shot=(x)=>h.shot(`${O}/${K}-${x}.png`),txt=(q)=>h.ev(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\n+/g,' / ')`);
const over=async()=>'';const over_=()=>h.ev(`JSON.stringify((()=>{const c=document.querySelector('.chosen').getBoundingClientRect(),b=document.querySelector('.chosen > .primary').getBoundingClientRect();const kids=[...document.querySelectorAll('.chosen > *:not(.primary)')].map(e=>e.getBoundingClientRect().bottom);const hd=[...document.querySelectorAll('.themes header > *')].map(e=>e.getBoundingClientRect());return {ledig:Math.round(b.top-Math.max(...kids)),under:Math.round(c.bottom-b.bottom),bred:[...document.querySelectorAll('.chosen button,header button')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.innerText),topp:hd.some((r,i)=>i&&r.left<hd[i-1].right-1)||hd.at(-1).right>1281}})())`);
const pick=(t)=>h.ev(`(()=>{const b=[...document.querySelectorAll('.song')].find(e=>e.title===${JSON.stringify(t)});b?.click();return !!b})()`);
try{const code=await h.until("document.querySelector('.code')?.textContent");
 const n=K==="valg"?4:2;
 const ids=K==="pot"?["o-jul-med-din-glede","den-lille-ole-med-paraplyen","jesus-elsker-meg"]:["den-lille-ole-med-paraplyen"];
 const song=K==="pot"?medley(ids.map(load),true,"Potpurri"):shorten(load(ids[0]));const notes=notesOf(song.txt);
 sims=["Ingrid","Jonas","Emma","Maximilian-Al"].slice(0,n).map((x,i)=>Object.assign(new Sim(B,code,x,...WINS[i]),{late:80,notes}));
 await h.until(`document.querySelectorAll('.who li').length===${n}`);
 if(K==="valg"){const x=async()=>new DOMMatrix((await h.ev("getComputedStyle(document.querySelector('.track')).transform"))).e;await shot("lobby");const X=()=>h.ev("[...document.querySelectorAll('.track span')].slice(0,5).map(e=>[e.textContent,e.getBoundingClientRect().x])");const A=await X();await sleep(1000);const D=await X();const k=A.find(([t])=>D.some(d=>d[0]===t));const a=k[1],b=D.find(d=>d[0]===k[0])[1];ok("kunngjøringene ruller",a-b>30,Math.round(a-b)+" px/s");log("lobby over",await h.ev("JSON.stringify([...document.querySelectorAll('.lobby main > *')].map(e=>e.getBoundingClientRect().bottom).concat(document.querySelector('.ticker').getBoundingClientRect().top).map(Math.round))"))}
 let phone;if(K==="kort"){phone=await joinPhone(B,code,"Ekte",2);await phone.click("Slå på mikrofonen");await phone.click("Hopp over");await h.until("document.querySelectorAll('.who li').length===3");await sleep(700);await phone.shot(`${O}/mobil-venter.png`);log("mobil bredde",await phone.ev("document.documentElement.scrollWidth+'/'+innerWidth"))}
 {
  if(K==="pot"){await h.nav("Stafett");await h.click("Lag potpurri");await sleep(300);for(const i of ids)ok("valgt "+i,await pick(load(i).summary.title));await h.click("Ferdig");await sleep(200);await h.tune("Ett vers av hver");}
  else {await h.nav("Hver for seg",load(ids[0]).summary.title);await h.tune("Kort versjon");}
  await sleep(200);await shot("valgt");log(await over());const t0=Date.now();await h.click("Syng!");await h.until("!!document.querySelector('.hud h1')",30000);log("startet etter",Date.now()-t0,"ms");
  let last="",i=0;const K_c=[];const end=Date.now()+130000;while(Date.now()<end&&!(await h.ev("!!document.querySelector('.results')"))){const t=await h.ev("document.querySelector('.hud header h1')?.innerText+' | '+document.querySelector('.hud header p')?.innerText");const c=await h.ev("document.querySelector('.enter')?.textContent");if(c&&c!==K_c.at(-1)?.[1]){K_c.push([Math.round((Date.now()-t0)/100)/10,c]);if(K_c.length%3===2&&K_c.length<9)await shot('tell'+K_c.length)}if(t!==last&&!/undefined/.test(t)){last=t;log(Math.round((Date.now()-t0)/100)/10,t);await sleep(1200);await shot("spill"+i++)}await sleep(150)}
  log("nedtelling",JSON.stringify(K_c));await sleep(2500);await shot("resultat");log("resultat",((await txt(".results"))??"").slice(0,240));
  await h.click("Quiz, så neste salme");await h.until("!!document.querySelector('blockquote')");await sleep(500);await shot("quizpause");
  const before=await h.ev("sessionStorage.getItem('psalmstar.kveld')");const cur=sims.map(x=>x.screen);ok("begge mobilene fikk quizen",cur.every(q=>q.screen==="quiz")&&(!phone||await phone.ev("!!document.querySelector('.answer')")),JSON.stringify(cur));
  sims[0].send({type:"answer",round:sims[0].screen.round,bible:true});sims[1].send({type:"answer",round:sims[1].screen.round,bible:false});if(phone)await phone.click("Bibel");await h.until("!!document.querySelector('.truth')");await sleep(500);await shot("quizsvar");log(await txt(".quiz .right"));
  const quiz=await h.ev("sessionStorage.getItem('psalmstar.kveld')");if(phone)await phone.shot(`${O}/mobil-svar.png`);ok("riktige svar lagret",[1,2].includes(JSON.parse(quiz).quiz?.length)&&!JSON.parse(before).quiz?.length);
  if(K==="kort")await h.ev("document.querySelector('.quiz .auto').click()");await sleep(100);await h.ev("document.querySelector('.quiz footer .primary').click()");await sleep(500);ok("rett til sangvalget",await h.ev("!!document.querySelector('.themes')"));
  if(K==="kort")ok("quiz slått av huskes",await h.ev("JSON.parse(sessionStorage.getItem('psalmstar.lyd')).autoQuiz===false"));
  log("mobilskjerm",sims[0].screen.screen);log("sunget",await h.ev("[...document.querySelectorAll('.song')].filter(e=>e.querySelector('.sung')||e.querySelector('.wishes')).map(e=>e.innerText.replace(/\\n/g,' ')).join(', ')"));
 }
}catch(e){log("FEIL",e.message);await shot("krasj")}
if(h.logs.length)log(h.logs.slice(0,4));sims.forEach(s=>s.end());h.close();process.exit();
