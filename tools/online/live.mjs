// The room server on the internet, as players have it: full rooms of eight from this computer, each player a test member.
//
//   AWS_PROFILE=… node tools/online/live.mjs <https://host> <origin> [--rooms 1] [--secs 30] [--sessions <file>] [--json <file>]
//
// First what a room can do (password, bots, marks, a line that drops, sending away), then the numbers: ping, how late and how far from
// where they really are the others are drawn. All players are here, so their true places are known to the measurement.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { WebSocket } from 'ws';
import { createClient } from '../../src/online/client.js';
import { createTrack } from '../../src/online/track.js';
import { createBot } from './bots.mjs';
import { testMembers } from './test-members.mjs';

const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const [host, origin] = args, rooms = Number(value('rooms', 1)), secs = Number(value('secs', 30)), url = `${host.replace('http', 'ws')}/online`;
const ip = value('ip'), sockets = new Set();      // (--ip: a name this computer does not know yet)
class Socket extends WebSocket { constructor(u) { super(u, { origin, ...(ip && { lookup: (h, o, done) => (o.all ? done(null, [{ address: ip, family: 4 }]) : done(null, ip, 4)) }) }); sockets.add(this); this.on('unexpected-response', (_q, res) => { console.log('refused', res.statusCode); this.terminate(); }); this.on('error', (e) => console.log('line', e.message)); this.on('close', () => sockets.delete(this)); } }
const at = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; }, r2 = (x) => Math.round(x * 100) / 100;
const until = async (f, what) => { const t = performance.now(); while (performance.now() - t < 15000) { if (f()) return Math.round(performance.now() - t); await new Promise((r) => setTimeout(r, 5)); } throw new Error(`never: ${what}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const members = value('sessions') ? { sessions: JSON.parse(readFileSync(value('sessions'), 'utf8')), remove() {} } : await testMembers(rooms * 8), as = (i) => async () => members.sessions[i];
const out = { host, rooms }, say = (k, v) => { out[k] = v; console.log(k, JSON.stringify(v)); };
try {
  const c = (i) => createClient({ url, WebSocket: Socket }), base = { aircraft: 'f16', mode: 'unarmed', token: null, key: null }, create = { map: 'ist', night: false, spawn: 'LTFM-35L' }, why = async (p) => { try { await p; return 'in'; } catch (e) { return e.why; } };
  // ---- what a room can do
  say('without a session', await why(c().enter({ ...base, name: 'x', create })));
  const a = c(), b = c(); let t = performance.now(); await a.enter({ ...base, name: 'x', create, pass: 'deneme', session: as(0) }); say('open a room, ms', Math.round(performance.now() - t));
  say('wrong password', await why(b.enter({ ...base, name: 'x', room: a.room, pass: 'yanlis', session: as(1) })));
  t = performance.now(); await b.enter({ ...base, name: 'x', room: a.room, pass: 'deneme', session: as(1) }); say('right password, ms', Math.round(performance.now() - t));
  for (let i = 0; i < 6; i++) { a.addBot({ aircraft: 'f35', x: 0, z: 0, y: 2000, radius: 2200 + 350 * i }); await wait(600); }
  await until(() => b.players.length === 8, 'six bots'); say('players and bots', b.players.length);
  let bots = 0, all = 0; b.on('states', (l) => { all++; bots += l.length; }); await wait(3000); say('bot records a second', Math.round(bots / 3));
  t = performance.now(); a.mark(b.slot); await until(() => b.players.find((p) => p.slot === a.slot)?.mark === b.slot, 'the mark'); say('a mark arrives, ms', Math.round(performance.now() - t));
  for (const s of sockets) s.terminate(); await until(() => a.link === 'off' && b.link === 'off', 'off'); say('back after the line dropped, ms', await until(() => a.link === 'on' && b.link === 'on', 'back'));
  a.sendAway(a.players.find((p) => p.slot === b.slot)); await until(() => b.link === 'over', 'sent away'); const d = c(); say('sent away', [b.why, await why(d.enter({ ...base, name: 'x', room: a.room, pass: 'deneme', session: as(1) }))]); d.leave();      // (24 lines for an address: none is left behind) a.leave(); await wait(1000); if (sockets.size) say('lines left open', sockets.size);
  // ---- full rooms
  const full = [];
  for (let r = 0; r < rooms; r++) { const o = { url, WebSocket: Socket }, first = await createBot({ ...o, create, k: 0, session: as(8 * r) }); full.push([first, ...await Promise.all([1, 2, 3, 4, 5, 6, 7].map((k) => createBot({ ...o, room: first.client.room, k, session: as(8 * r + k) })))]); await wait(300); }
  const ping = [], behind = [], gap = [], step = [], pose = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() }, truth = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const seen = full.map((bots) => { const m = new Map(), me = bots[1].client; me.on('states', (l) => { const now = performance.now() / 1000; for (const s of l) { if (!m.has(s.slot)) m.set(s.slot, createTrack()); m.get(s.slot).push(s, now); } }); me.on('lines', (ms) => { for (const [slot, k] of m) k.way = (ms[slot] + ms[me.slot]) / 2000; }); return m; });
  for (const bots of full) for (const x of bots) x.client.on('rtt', (ms) => ping.push(ms));
  await wait(6000); ping.length = 0; for (const bots of full) bots[1].client.bytes.in = bots[1].client.bytes.out = 0;
  const start = performance.now(), old = new Map();
  await new Promise((done) => { const clock = setInterval(() => {
    const now = performance.now() / 1000; if (performance.now() - start > secs * 1000) { clearInterval(clock); done(); return; }
    full.forEach((bots, r) => { for (const [slot, track] of seen[r]) { if (!track.sample(now, pose)) continue; const who = bots.find((x) => x.client.slot === slot); behind.push((now - track.shown) * 1000); who.at(now, truth); gap.push(truth.pos.distanceTo(pose.pos)); const e = pose.pos.clone().sub(truth.pos), k = `${r}.${slot}`; if (old.has(k)) step.push(old.get(k).distanceTo(e)); old.set(k, e); } });
  }, 1000 / 60); });
  say('ping ms', { p50: r2(at(ping, 0.5)), p95: r2(at(ping, 0.95)), p99: r2(at(ping, 0.99)), max: r2(at(ping, 1)), n: ping.length });
  say('others behind ms', { p50: r2(at(behind, 0.5)), p95: r2(at(behind, 0.95)) }); say('from where they are, m', { p50: r2(at(gap, 0.5)), p95: r2(at(gap, 0.95)), p99: r2(at(gap, 0.99)) }); say('jump between frames, m', { p99: r2(at(step, 0.99)), max: r2(at(step, 1)) });
  say('KB/s', { down: r2(full[0][1].client.bytes.in / 1000 / secs), up: r2(full[0][1].client.bytes.out / 1000 / secs) }); say('still in', full.flat().filter((x) => x.client.link === 'on').length);
  for (const bots of full) for (const x of bots) x.stop(); await wait(500);
} finally { members.remove(); if (value('json')) writeFileSync(value('json'), JSON.stringify(out, null, 1)); }
process.exit(0);
