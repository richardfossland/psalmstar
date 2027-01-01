// Simulert mobil: snakker med reléet som en ekte mobil, og synger notene den får i `notes`.
export class Sim {
  constructor(base, code, name, avatar, color) { Object.assign(this, { base, code, name, avatar, color, sent: 0, closes: 0, joins: 0, offs: [], pongs: 0, maxRtt: 0 }); this.pend = new Map(); this.id = 0; this.connect();
    this.tick = setInterval(() => this.frame(), 20); this.pg = setInterval(() => this.ping(), 5000); this.fl = setInterval(() => this.flush(), 100); this.buf = []; }
  connect() { const w = (this.ws = new WebSocket(`${this.base.replace("http", "ws")}/api/rooms/${this.code}/play`));
    w.onmessage = (e) => this.on(e.data); w.onclose = (e) => { if (w === this.ws && !this.done) { this.closes++; this.closeInfo = `${e.code} ${e.reason}`; this.ok = false; } }; w.onerror = () => {}; }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  ping() { const i = ++this.id; this.pend.set(i, performance.now()); this.send({ type: "ping", id: i }); }
  on(d) { if (d === "pong") return; const m = JSON.parse(d); const now = performance.now();
    if (m.type === "hostStatus" && m.connected) { this.offs = []; this.pend.clear(); this.send({ type: "join", protocolVersion: 7, name: this.name, color: this.color, avatar: this.avatar, rejoin: this.key ? { playerId: this.pid, key: this.key } : null }); for (let i = 0; i < 8; i++) setTimeout(() => this.ping(), i * 60); }
    else if (m.type === "welcome") { this.ok = true; this.joins++; this.pid = m.player.id; this.key = m.rejoinKey; this.lat = m.player.latencyMs; }
    else if (m.type === "pong") { const t = this.pend.get(m.id); this.pend.delete(m.id); const rtt = now - t; this.maxRtt = Math.max(this.maxRtt, rtt); this.pongs++; this.offs.push([rtt, m.hostTime - (t + rtt / 2)]); this.offs = this.offs.slice(-16); this.off = [...this.offs].sort((a, b) => a[0] - b[0])[0][1]; }
    else if (m.type === "arm") this.start = now + m.startsInMs; else if (m.type === "state") { this.screen = m.screen; const q = m.screen; (this.log ??= []).push([q.screen, q.cue, q.message]); if (q.screen === "vote" && q.chosen === null && this.stem) setTimeout(() => this.send({ type: "vote", id: this.stem(q) }), 1500 + Math.random() * 1500); if (q.screen === "quiz" && q.chosen === null && q.bible === null && this.gjett) setTimeout(() => this.send({ type: "answer", round: q.round, bible: this.gjett(q.round) }), 300 + Math.random() * 500); } else if (m.type === "rejected") this.rej = m.code; }
  // Synger riktig tone til riktig tid.
  frame() { if (this.screen?.screen === "listening" && globalThis.T0 && this.off !== undefined) { const h = performance.now() + this.off; const at = h - globalThis.T0; const n = this.deaf ? null : globalThis.FAN.find((x) => at >= x.startMs && at < x.endMs);
      this.buf.push({ playerId: "", t: h + this.late, midi: n ? n.midi : null, clarity: n ? 0.97 : 0.1, rms: n ? 0.1 : 0.001 }); return; }
    if (this.screen?.screen !== "singing" || !this.start || this.off === undefined) return; const now = performance.now(); const n = this.screen.cue === "rest" ? null : this.notes.find((x) => now - this.start >= x[0] && now - this.start < x[1]);
    this.buf.push({ playerId: "", t: now + this.off + this.late, midi: n ? 60 + n[2] : null, clarity: n ? 0.97 : 0.1, rms: n ? 0.2 : 0.001 }); if (this.buf.length > 150) this.buf.shift(); }
  flush() { if (!this.ok || !this.buf.length) return; const f = this.buf.splice(0); this.sent += f.length; this.send({ type: "frames", frames: f }); }
  drop(ms) { const w = this.ws; this.ws = { readyState: 3 }; this.ok = false; w.close(); setTimeout(() => this.connect(), ms); }
  end() { this.done = true; [this.tick, this.pg, this.fl].forEach(clearInterval); this.ws.close?.(); }
}
export function notesOf(txt) { const gap = +/#GAP:(\d+)/.exec(txt)[1]; const ms = 60000 / (+/#BPM:(\d+)/.exec(txt)[1]) / 4; return txt.split("\n").map((l) => /^[:*] (\d+) (\d+) (-?\d+)/.exec(l)).filter(Boolean).map((m) => [gap + m[1] * ms, gap + (+m[1] + +m[2]) * ms, +m[3]]); }
export const WINS = [["stjerne", "#2f6fe0"], ["fisk", "#d42a48"], ["klover", "#1ea36b"], ["flamme", "#8a4fd6"]];
