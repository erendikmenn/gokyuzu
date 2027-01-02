// The bots of the online rooms (infra/online/bot.mjs, src/online/ground.js) and the two teams (infra/online/room.mjs).   Run: node tests/online-bots.test.mjs
import assert from 'node:assert/strict';
import { botRecords, createBot, groundOf } from '../infra/online/bot.mjs';
import { LIMITS, createRooms } from '../infra/online/room.mjs';
import { createGround } from '../src/online/ground.js';
import { FLAG, GROUND, RECORD, STATE, STATES, VERSION, readState, writeState } from '../src/online/protocol.js';

const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
/** The ground as the owner's page would send it. */
function measured(height, x = 0, z = 0) { const g = createGround({ getGroundHeight: height }); for (let i = 0; i < 1e5; i++) { const m = g.tick(x, z, 0); if (m) return m; } throw new Error('never done'); }

// ---- the ground: measured a little a frame, the highest of each square, again after flying on, and told only when it is another
{
  let clock = 0, asked = 0; const g = createGround({ getGroundHeight: (x, z) => { asked++; clock += 0.01; return x > 4000 && x < 4200 && z > 0 && z < 200 ? 1234 : -3; } }, () => clock);
  let frames = 0, m; while (!(m = g.tick(100, 50, 0))) { assert.ok(asked <= (frames + 1) * 96, 'a little each frame'); frames++; } assert.ok(frames > 100);
  const h = Buffer.from(m.h, 'base64'); assert.equal(h.length, GROUND.n ** 2); assert.equal(Math.max(...h) * GROUND.unit, 1250); assert.ok(h.filter((v) => v).length <= 4); assert.ok(JSON.stringify({ type: 'ground', ...m }).length < LIMITS.textBytes, 'fits into a message');
  asked = 0; assert.equal(g.tick(3000, 50, 4), null); assert.equal(asked, 0, 'near enough'); const over = (now) => { asked = 0; for (let i = 0; i < 2000; i++) assert.equal(g.tick(3000, 50, now), null, 'the same ground is not told again'); return asked > 0; };
  assert.deepEqual([over(6), over(12), over(22), over(40), over(83)], [true, false, true, false, true], 'again soon after a new place, when finer ground has come, then once a minute');
  for (let i = 0; i < 2000 && !(m = g.tick(9000, 50, 84)); i++); assert.equal(m.x, 9000);
  g.again(); for (m = null; !(m = g.tick(9000, 50, 85));); assert.ok(m, 'all of it again for a server that was started again'); assert.equal(g.at.x, 9000);
  const near = Buffer.from(m.h, 'base64'); g.again(); for (m = null; !(m = g.tick(9000, 50, 86, true));); assert.equal(Buffer.from(m.h, 'base64')[0] - near[0], 12, 'higher where only the coarse ground is known');
}
assert.equal(groundOf({ x: 0, z: 0, cell: 1000, h: 'AAAA' }, LIMITS), null); assert.equal(groundOf({ x: NaN, z: 0, cell: 1000, h: '' }, LIMITS), null); assert.equal(groundOf({ x: 0, z: 0, cell: 1000 }, LIMITS), null);

// ---- a sky to fly in
const clearRing = (height, radius) => 450 + Math.max(...Array.from({ length: 360 }, (_, a) => height(radius * Math.cos(a / 57.3), radius * Math.sin(a / 57.3))));      // (as runtime.js does)
function sky(height, kinds, { teams = null, seed = 1 } = {}) {
  const ground = [groundOf(measured(height), LIMITS)], random = dice(seed), bots = kinds.map((aircraft, i) => createBot({ aircraft, home: { x: 0, z: 0, y: clearRing(height, 2200 + 350 * i), radius: 2200 + 350 * i }, place: i + 1, random })), people = [];
  const s = { bots, people, ground, t: 0, records: kinds.map(() => []),
    step() { s.t += 1000 / 120; const all = [...people, ...bots.map((b, i) => ({ slot: i + 1, team: teams?.[i] ?? null, bot: true, on: b.on, found: true, x: b.x, y: b.y, z: b.z, vx: b.dx * b.v, vy: b.dy * b.v, vz: b.dz * b.v }))];
      for (const p of people) { p.x += p.vx / 120; p.y += p.vy / 120; p.z += p.vz / 120; } bots.forEach((b, i) => { for (const r of botRecords(b, i + 1, s.t, 4, { ground: s.ground, teams: !!teams, all })) s.records[i].push(readState(new DataView(r.buffer), 0)); }); },
    fly(secs, each = () => {}) { for (let i = 0; i < secs * 120; i++) { s.step(); each(i); } return s; } };
  return s;
}
const person = (o) => ({ slot: 0, team: null, bot: false, on: null, found: true, x: 0, y: 1500, z: 0, vx: 0, vy: 0, vz: -200, ...o });
const mountains = (x, z) => Math.max(0, 1800 + 1500 * Math.sin(x / 2600) * Math.cos(z / 3100) + 700 * Math.sin(x / 900 + z / 1100));

// ---- over mountains: never near the ground, never further than it is known, each record follows from the one before
for (const seed of [1, 2, 3]) {
  const s = sky(mountains, ['f16', 'f35', 'kaan', 'f22', 'f4', 'a320neo', 'uh60'], { seed }); let low = Infinity, jets = Infinity; s.people.push(person({ y: 4500 }));
  s.fly(240, () => { for (const b of s.bots) { const over = b.y - mountains(b.x, b.z); low = Math.min(low, over); if (!b.kind.calm) jets = Math.min(jets, over); assert.ok(Math.hypot(b.x, b.z) < 18000); } }); assert.ok(low > 300 && jets > 400, `${low}, ${jets}`);
  for (const f of s.records) { assert.ok(Math.abs(f.length - 14400) < 3); for (let i = 1; i < f.length; i++) { const [p, r] = [f[i - 1], f[i]], dt = r.t - p.t, turn = 2 * Math.acos(Math.min(1, Math.abs(r.quat.x * p.quat.x + r.quat.y * p.quat.y + r.quat.z * p.quat.z + r.quat.w * p.quat.w))) / dt;
    assert.ok(Math.hypot((r.pos.x - p.pos.x) / dt - r.vel.x, (r.pos.y - p.pos.y) / dt - r.vel.y, (r.pos.z - p.pos.z) / dt - r.vel.z) < 4); assert.ok(turn < 9, `no jump of the attitude: ${turn}`); assert.equal(r.count, (p.count + 1) & 255); } }
}
// ---- they do not go round and round, and not all alike
{
  const s = sky(() => 0, ['f16', 'f16', 'f16', 'f16'], { seed: 5 }), did = s.bots.map(() => new Set()), heights = s.bots.map(() => []); let same = 0;
  s.fly(300, (i) => { s.bots.forEach((b, k) => { did[k].add(b.does); if (i % 600 === 0) heights[k].push(b.y); }); if (new Set(s.bots.map((b) => b.does)).size === 1) same++; });
  for (const d of did) assert.ok(d.has('hunt') && d.has('wander') && d.has('leave'), [...d].join()); assert.ok(did.some((d) => d.has('flee'))); assert.ok(same < 300 * 120 * 0.2, 'different things at the same time');
  for (const h of heights) assert.ok(Math.max(...h) - Math.min(...h) > 400, 'up and down too'); assert.equal(new Set(s.bots.map((b) => b.g)).size, 4, 'each its own way');
  for (const f of s.records) { const head = f.map((r) => Math.atan2(r.vel.x, -r.vel.z)); let right = 0, left = 0; for (let i = 60; i < head.length; i += 60) { const d = ((head[i] - head[i - 60] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; if (d > 0.05) right++; else if (d < -0.05) left++; } assert.ok(Math.min(right, left) / (right + left) > 0.1, `to both sides: ${right}, ${left}`); }
}
// ---- after an opponent, never a team mate, nor anybody who cannot be found; not more than two after one person
for (const seed of [1, 2, 3]) {
  const s = sky(() => 0, ['f16', 'f22', 'f35', 'kaan', 'f4'], { teams: ['red', 'red', 'red', 'red', 'blue'], seed }), me = person({ team: 'blue' }), hit = new Set(); let most = 0, near = Infinity; s.people.push(me);
  s.fly(200, (i) => { const a = i / 2400; me.vx = 200 * Math.sin(a); me.vz = -200 * Math.cos(a); s.bots.forEach((b, k) => { if (b.on === null) return; if (k < 4) { assert.ok(b.on === 0 || b.on === 5); if (b.on === 0) near = Math.min(near, Math.hypot(b.x - me.x, b.y - me.y, b.z - me.z)); } else assert.ok(b.on >= 1 && b.on <= 4); hit.add(b.on); }); most = Math.max(most, s.bots.filter((b) => b.on === 0).length); });
  assert.ok(hit.has(0)); assert.ok(most <= 2, `${most}`); assert.ok(near < 1500 && near > 30, `it comes up behind: ${near}`);
  me.found = false; s.fly(1); s.fly(60, () => { for (const b of s.bots) assert.notEqual(b.on, 0, 'a ghost'); });
}
// (six against one, by every way into a chase: also out of a flight, and for a team mate)
for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 22, 27, 40, 52]) {
  const s = sky(() => 0, ['f16', 'f22', 'f35', 'kaan', 'f4', 'nf5'], { teams: Array(6).fill('red'), seed: 1 + seed * 7919 }), me = person({ team: 'blue' }); s.people.push(me);
  s.fly(200, (i) => { const a = i / 2400; me.vx = 200 * Math.sin(a); me.vz = -200 * Math.cos(a); assert.ok(s.bots.filter((b) => b.on === 0).length <= 2, `seed ${seed}`); });
}
// ---- somebody behind it: it gets away. Somebody behind a team mate: it goes after them
{
  const s = sky(() => 0, ['f16'], { teams: ['red'], seed: 2 }); s.fly(2); const b = s.bots[0], chaser = person({ team: 'blue' }); s.people.push(chaser); let fled = false;
  s.fly(8, () => { Object.assign(chaser, { x: b.x - b.dx * 900, y: b.y, z: b.z - b.dz * 900, vx: b.dx * b.v, vy: 0, vz: b.dz * b.v }); fled ||= b.does === 'flee'; }); assert.ok(fled);
  for (const seed of [1, 2, 3]) { const q = sky(() => 0, ['f16'], { teams: ['blue'], seed }), mate = person({ team: 'blue', x: 3000, y: 2500 }), foe = person({ slot: 7, team: 'red', x: 3000, y: 2500, z: 1200 }); q.people.push(mate); q.fly(3); q.people.push(foe); let helped = 0; q.fly(4, () => { helped += q.bots[0].on === 7; }); assert.ok(helped > 120, 'helps'); }
}
// ---- the owner is in another city: the bots are there too, as a new start
{
  const s = sky(() => 0, ['f16'], { seed: 1 }); s.fly(5); const was = s.records[0].at(-1).epoch; s.ground = [groundOf(measured(() => 900, 300000, 0), LIMITS), ...s.ground]; s.fly(1);
  const r = s.records[0].at(-1); assert.notEqual(r.epoch, was); assert.ok(Math.abs(r.pos.x - 300000) < 15000); assert.ok(r.pos.y > 1300);
}

// ---- the server stood still for a moment: a new start for the eye, no jump along the way
{ const s = sky(() => 0, ['f16'], { seed: 1 }); s.fly(3); const was = s.records[0].at(-1).epoch; s.t += 300; s.fly(1); assert.notEqual(s.records[0].at(-1).epoch, was); }

// ---- in a room: teams, made with it or later; who may change what; back after a restart
let t = 1000, rooms = createRooms({ now: () => t, random: dice(9) });
function player(name, more = {}) {
  const c = { ip: more.ip || `10.9.0.${name.length}${name.charCodeAt(0) % 100}`, member: { id: `m-${name}` }, waiting: () => 0, rtt: () => 20, texts: [], seen: [], close(code) { c.closed = code; }, send(d) { if (typeof d === 'string') c.texts.push(JSON.parse(d)); else if (d[0] === STATES) { const v = new DataView(d.buffer, d.byteOffset); for (let i = 0; i < d[1]; i++) c.seen.push(readState(v, 2 + i * RECORD)); } } };
  c.link = rooms.open(c); c.say = (m) => { t += 600; c.link.message(Buffer.from(JSON.stringify(m)), false); }; c.last = (type) => c.texts.findLast((m) => m.type === type); c.enter = (m) => { c.say({ type: 'enter', version: VERSION, name, aircraft: 'f16', mode: 'unarmed', ...m }); return c.texts.find((x) => x.type === 'welcome') || c.last('no'); };
  c.teams = () => c.last('players').players.map((p) => p.team); c.fly = (o) => { const d = new Uint8Array(1 + RECORD); d[0] = STATE; writeState(new DataView(d.buffer), 1, { slot: 0, epoch: 1, count: 0, flags: 0, t: t / 1000, pos: { x: 0, y: 1500, z: 0 }, vel: { x: 0, y: 0, z: -200 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 1, rotor: 0, ...o }); c.link.message(Buffer.from(d), true); };
  return c;
}
const create = { map: 'ist', night: false, spawn: 'x' }, ring = { type: 'bot', aircraft: 'f16', x: 0, z: 0, y: 900, radius: 2500 };
{
  const a = player('Ada'), w = a.enter({ create }); assert.equal(w.teams, false); assert.equal('team' in w.players[0], false); const b = player('Bora'); b.enter({ room: w.room }); a.say(ring); a.say(ring);
  a.say({ type: 'team', team: 'red' }); assert.equal(a.last('no').why, 'wait', 'no teams yet'); b.say({ type: 'teams', on: true }); assert.equal(b.last('no').why, 'wait', 'only the owner'); assert.equal(b.last('players').teams, false);
  a.say({ type: 'teams', on: true }); assert.equal(b.last('players').teams, true); assert.deepEqual(a.teams(), ['blue', 'red', 'blue', 'red'], 'as many on each side'); assert.equal(a.last('reopen').reopen.teams, true);
  b.say({ type: 'team', team: 'blue' }); assert.deepEqual(a.teams(), ['blue', 'blue', 'blue', 'red']); b.say({ type: 'team', team: 'red', slot: 0, name: 'Ada' }); assert.equal(a.teams()[0], 'blue', 'nobody moves somebody else'); a.say({ type: 'team', team: 'red', slot: 2, name: 'Bot 9' }); assert.equal(a.teams()[2], 'blue', 'not whoever is there by now');
  a.say({ type: 'team', team: 'red', slot: 2, name: 'Bot 1' }); assert.deepEqual(a.teams(), ['blue', 'blue', 'red', 'red']); a.say({ ...ring, team: 'blue' }); a.say({ ...ring, team: 'green' }); assert.deepEqual(a.teams(), ['blue', 'blue', 'red', 'red', 'blue', 'red']);
  const c = player('Cem'); c.enter({ room: w.room }); assert.equal(c.teams()[6], 'red', 'where fewer people are'); const n = a.texts.length; a.say({ type: 'team', team: 'blue' }); a.say({ type: 'teams', on: true }); assert.equal(a.texts.length, n, 'the same again: nobody is told');
  { const were = a.teams(); a.say({ type: 'teams', on: false }); a.say({ type: 'teams', on: true }); assert.deepEqual(a.teams(), were, 'made again: everybody where they were'); }
  // full: a person takes the place of a bot of the team they come to
  a.say({ ...ring, team: 'blue' }); assert.equal(a.teams().length, 8); const d = player('Derya'), dw = d.enter({ room: w.room }); assert.equal(dw.slot, 5); assert.equal(d.teams()[5], 'red');
  // the server is started again: the first one back brings the teams along, and everybody is in theirs
  const back = a.last('reopen')?.reopen ?? w.reopen; rooms = createRooms({ now: () => t, random: dice(9) }); const b2 = player('Bora'), bw = b2.enter({ room: w.room, reopen: back, team: 'blue' }); assert.equal(bw.type, 'welcome', bw.why); assert.equal(bw.teams, true); const c2 = player('Cem'); c2.enter({ room: w.room, reopen: back, team: 'blue' }); assert.deepEqual(c2.teams(), ['blue', 'blue'], 'not shared out anew');
  const a2 = player('Ada'); a2.enter({ room: w.room, reopen: back }); assert.equal(a2.teams()[2], 'red'); a2.say({ type: 'teams', on: false }); assert.equal(a2.last('players').teams, false); assert.equal('team' in a2.last('players').players[0], false); assert.equal('teams' in a2.last('reopen').reopen, false);
}
{
  const a = player('Ali'), w = a.enter({ create: { ...create, teams: true } }); assert.equal(w.teams, true); assert.equal(w.players[0].team, 'blue'); a.say(ring); assert.deepEqual(a.teams(), ['blue', 'red']);
  // the ground comes from the owner alone; then the bot goes after the opponent, and everybody sees on whom it is
  const b = player('Can'); b.enter({ room: w.room }); assert.equal(b.teams()[2], 'red'); const ground = { type: 'ground', ...measured(() => 0) }; b.say(ground); assert.equal(b.closed, undefined);
  const secs = (n, more = () => {}) => { for (let i = 0; i < n * 120; i++) { t += 1000 / 120; if (i % 2) { const s = (t % 1e6) / 1000; a.fly({ t: s, count: i & 255, pos: { x: 0, y: 1500, z: -(i / 120) * 20 }, ...more() }); } rooms.tick(); } };
  secs(5); const ringed = b.seen.filter((s) => s.slot === 1); assert.ok(ringed.every((s) => Math.abs(Math.hypot(s.pos.x, s.pos.z) - 2500) < 30), 'round its circle, as long as the ground is not known');
  a.say(ground); secs(60); assert.ok(a.texts.some((m) => m.type === 'players' && m.players[1]?.mark === 0), 'after the opponent'); assert.ok(!a.texts.some((m) => m.type === 'players' && m.players[1]?.mark === 2), 'never a team mate');
  const marks = a.texts.filter((m) => m.type === 'players').length; secs(30); assert.ok(a.texts.filter((m) => m.type === 'players').length - marks <= 8, 'told at most every four seconds');
  t += 3000; a.say({ type: 'mode', mode: 'ghost' }); secs(6); assert.equal(a.last('players').players[1].mark, null, 'never a ghost'); t += 3000; a.say({ type: 'mode', mode: 'armed' });
  secs(8, () => ({ flags: FLAG.ground })); assert.equal(a.last('players').players[1].mark, null, 'nor anybody on the ground');
  // the owner has flown far away and asks for one more there: it is there at once, and does not come from the old place
  a.say({ ...ring, x: 400000 }); b.seen.length = 0; secs(0.5); a.say(ground); secs(0.5); const far = b.seen.filter((s) => s.slot === 3); assert.ok(far.length > 30 && far.every((s) => Math.abs(s.pos.x - 400000) < 3000)); const old = b.seen.filter((s) => s.slot === 1); assert.ok(old.length > 30 && old.every((s) => Math.abs(s.pos.x) < 40000), 'the first one flies on where it is');
  t += 5000; a.say({ ...ground, x: 400000 }); b.seen.length = 0; secs(40); assert.ok(b.seen.slice(-20).every((s) => s.slot === 0 || Math.abs(s.pos.x - 400000) < 40000), 'both there, once the ground has come');
}
console.log('online-bots ok');
