// The bots as a real room flies them (infra/online/room.mjs), seen through its messages alone: whom they leave alone, how often a mark
// is told, who is in which team, and a page's own team after the server was started again.   Run: node tests/online-bots-room.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createRooms } from '../infra/online/room.mjs';
import { attachOnline } from '../infra/online/server.mjs';
import { createClient } from '../src/online/client.js';
import { createGround } from '../src/online/ground.js';
import { FLAG, GROUND, RECORD, STATE, STATES, VERSION, readState, writeState } from '../src/online/protocol.js';

const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const ground = (() => { const g = createGround({ getGroundHeight: () => 0 }); for (;;) { const m = g.tick(0, 0, 0); if (m) return m; } })();

/** A room with Ada, who opened it, Bora and so many bots. */
function room(seed, bots, { teams = true, team } = {}) {
  let t = 1000; const rooms = createRooms({ now: () => t, random: dice(seed) });
  const join = (name, more) => {
    const c = { ip: `10.1.${name.length}.${name.charCodeAt(0) % 99}`, member: { id: name }, waiting: () => 0, rtt: () => 20, texts: [], at: {}, close(code) { c.closed = code; },
      send(d) { if (typeof d === 'string') c.texts.push(JSON.parse(d)); else if (d[0] === STATES) { const v = new DataView(d.buffer, d.byteOffset); for (let i = 0; i < d[1]; i++) { const s = readState(v, 2 + i * RECORD); c.at[s.slot] = s.pos; } } } };
    c.link = rooms.open(c); c.say = (m) => { t += 600; c.link.message(Buffer.from(JSON.stringify(m)), false); }; c.last = (type) => c.texts.findLast((m) => m.type === type); c.teams = () => c.last('players').players.map((p) => p.team);
    c.fly = (i, o) => { const d = new Uint8Array(1 + RECORD); d[0] = STATE; writeState(new DataView(d.buffer), 1, { slot: 0, epoch: 1, count: i & 255, flags: 0, t: t / 1000, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 1, rotor: 0, ...o }); c.link.message(Buffer.from(d), true); };
    c.say({ type: 'enter', version: VERSION, name, aircraft: 'f16', mode: 'unarmed', ...more }); return c;
  };
  const a = join('Ada', { create: { map: 'ist', night: false, spawn: 'x', teams } }), id = a.last('welcome').room, b = join('Bora', { room: id });
  for (let i = 0; i < bots; i++) { t += 1000; a.say({ type: 'bot', aircraft: 'f16', x: 0, z: 0, y: 900 + 60 * i, radius: 2200 + 350 * i, ...(team && { team }) }); } a.say({ type: 'ground', ...ground });
  return { a, b, join: (name, more) => join(name, { room: id, ...more }), later(ms) { t += ms; }, secs(n, each) { for (let i = 0; i < n * 120; i++) { t += 1000 / 120; each(i, t); rooms.tick(); } } };
}
/** Round and round at 200 m/s. */
const round = (t, radius, from = 0) => { const a = 200 / radius * t / 1000 + from; return { pos: { x: radius * Math.cos(a), y: 1500, z: radius * Math.sin(a) }, vel: { x: -200 * Math.sin(a), y: 0, z: 200 * Math.cos(a) } }; };
const both = (r) => (i, t) => { if (i % 2) return; r.a.fly(i, round(t, 4000)); r.b.fly(i, round(t, 3000, 2)); };

// ---- both fly and Bora is in the bots' team: they go after Ada alone
{
  let mate = 0, foe = 0; for (let k = 1; k <= 6; k++) { const r = room(k * 7919, 3, { team: 'red' }); r.secs(90, both(r)); for (const m of r.a.texts) if (m.type === 'players') for (const p of m.players) if (p.bot) { mate += p.mark === 1; foe += p.mark === 0; } }
  assert.ok(foe > 0); assert.equal(mate, 0, 'never a team mate');
}
// ---- switching to the pursuer's team clears a mark without waiting four seconds
{
  const r = room(7919, 3, { team: 'red' }), fly = both(r);
  const pursued = () => r.a.last('players').players.some((p) => p.bot && p.mark === 0);
  let switched = false;
  r.secs(30, (i, t) => {
    fly(i, t);
    if (!switched && pursued()) {
      switched = true;
      r.a.say({ type: 'team', team: 'red' });
      assert.equal(pursued(), false, 'a team mate immediately stops being marked');
    }
  });
  assert.ok(switched);
}
// ---- whom they are after changes often; it is told at most every four seconds
{
  let quick = 0, told = 0; for (let k = 1; k <= 8; k++) { const r = room(k * 104729, 3, { teams: false }), last = {}, fly = both(r); let n = 0; r.secs(120, (i, t) => { fly(i, t); for (; n < r.a.texts.length; n++) for (const p of r.a.texts[n].type === 'players' ? r.a.texts[n].players : []) if (p.bot) { const was = last[p.slot]; if (!was) last[p.slot] = { mark: p.mark, at: -Infinity }; else if (was.mark !== p.mark) { told++; quick += t - was.at < 3990; last[p.slot] = { mark: p.mark, at: t }; } } }); }
  assert.ok(told > 50); assert.equal(quick, 0);
}
// ---- somebody who cannot be found any more is not followed: by where the bots are, for that would give their place away
for (const [what, flags, mode] of [['a ghost', 0, 'ghost'], ['paused', FLAG.away], ['crashed', FLAG.crashed], ['on the ground', FLAG.ground]]) {
  let close = 0, n = 0; for (let k = 1; k <= 6; k++) {
    const r = room(k * 31337, 2, { team: 'red' }); let me; const fly = (f) => (i, t) => { if (i % 2) return; const o = round(t, 4000); me = o.pos; r.a.fly(i, { ...o, flags: f }); };
    r.secs(60, fly(0)); if (mode) { r.later(3000); r.a.say({ type: 'mode', mode }); } r.secs(8, fly(flags)); r.secs(60, (i, t) => { fly(flags)(i, t); if (i % 120 === 0) for (const slot of [2, 3]) { const p = r.a.at[slot]; n++; close += Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < 1500; } });
  }
  assert.ok(close / n < 0.12, `${what}: near them ${close / n} of the time`);
}
// ---- who is in which team
{
  const r = room(3, 0); assert.equal(r.a.last('welcome').reopen.teams, true, 'in what brings the room back'); r.b.say({ type: 'team', team: 'green' }); assert.deepEqual(r.a.teams(), ['blue', 'red'], 'no such team');
  r.a.say({ type: 'team', team: 'blue', slot: 1, name: 'Bora' }); const { token } = r.b.last('welcome'); r.b.link.closed(); assert.equal(r.join('Bora', { token }).teams()[1], 'blue', 'back where they were, not where fewer are');
}
{
  const r = room(3, 2, { team: 'red' }); r.b.say({ type: 'leave' }); assert.equal(r.join('Cem').teams()[1], 'red', 'fewer people there, though more bots'); r.a.say({ type: 'team', team: 'blue', slot: 1, name: 'Cem' });
  for (let i = 0; i < 2; i++) r.a.say({ type: 'bot', aircraft: 'f16', x: 0, z: 0, y: 900, radius: 2500 }); assert.deepEqual(r.a.teams().slice(4).sort(), ['blue', 'red'], 'a bot goes where fewer of all are');
}
// ---- the ground: each square where it is
{
  const g = createGround({ getGroundHeight: (x, z) => (x > 4200 && x < 4400 && z > -7800 && z < -7600 ? 1000 : 0) }); let m; while (!(m = g.tick(100, 50, 0))); const h = [...Buffer.from(m.h, 'base64')], k = h.findIndex((v) => v), side = GROUND.n * m.cell, x = m.x - side / 2 + (k % GROUND.n) * m.cell, z = m.z - side / 2 + Math.floor(k / GROUND.n) * m.cell;
  assert.equal(h.filter((v) => v).length, 1); assert.ok(x <= 4200 && x + m.cell >= 4400 && z <= -7800 && z + m.cell >= -7600, `${x} ${z}`);
}
// ---- a page whose server was started again is in its own team, not in the one it would be given
{
  const shop = http.createServer(), own = attachOnline(shop), lines = new Set(); shop.on('connection', (s) => { lines.add(s); s.on('close', () => lines.delete(s)); }); shop.listen(0, '127.0.0.1'); await once(shop, 'listening');
  const until = async (f, what) => { for (let i = 0; i < 800; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`never: ${what}`); };
  try {
    const c = createClient({ url: `ws://127.0.0.1:${shop.address().port}/online`, WebSocket }), w = await c.enter({ create: { map: 'ist', night: false, spawn: 'x', teams: true }, name: 'Ada', aircraft: 'f16', mode: 'unarmed', token: null, key: null });
    assert.equal(c.teams, true); c.setTeam('red'); await until(() => c.players[0].team === 'red', 'red'); own.rooms.forget(w.room); for (const s of lines) s.destroy(); await until(() => c.link === 'off', 'off'); await until(() => c.link === 'on', 'on'); await new Promise((r) => setTimeout(r, 50));
    assert.equal(c.teams, true); assert.equal(c.players[0].team, 'red'); c.setTeams(false); await until(() => !c.teams, 'ended'); c.leave();
  } finally { own.close(); shop.close(); for (const s of lines) s.destroy(); }
}
console.log('online-bots-room ok');
process.exit(0);
