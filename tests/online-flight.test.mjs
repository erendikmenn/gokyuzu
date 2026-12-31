// A flight in an online room, the page's side without a browser or a server: what is sent and when, who is drawn, on the chart and named,
// what the line does when it is full or dead (src/online/runtime.js, crafts.js, client.js).   Run: node tests/online-flight.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { setupPage } from './small-dom.mjs';

setupPage({ search: '?map=ist&oda=x' }); globalThis.innerHeight = 720;
const { createOnline } = await import('../src/online/runtime.js');
const { createCrafts } = await import('../src/online/crafts.js');
const { createClient } = await import('../src/online/client.js');
const { FLAG, MAX_PLAYERS, RECORD, SEND_HZ } = await import('../src/online/protocol.js');
const { beforeGoing, goTo } = await import('../src/core/leave.js');
const { freeCruise } = await import('../src/flight/long-haul.js');

const person = (slot, o = {}) => ({ slot, name: `P${slot}`, aircraft: 'f16', mode: 'unarmed', here: true, ...o });
/** A type that is ready: one box for each kind of part. */
function kit(id) {
  const parts = ['body', 'arms', 'legs', 'doors', 'shut'].map((kind) => ({ kind, rotor: -1, casts: true, geometry: new THREE.BoxGeometry(), material: new THREE.MeshBasicMaterial() }));
  for (const x of parts) { x.mesh = new THREE.InstancedMesh(x.geometry, x.material, MAX_PLAYERS - 1); x.mesh.count = 0; }
  return { id, ready: true, span: 10, top: 2, parts, lamps: [], flames: [], rotors: [], size: 1, fixedGear: id === 'uh60', of: (kind) => parts.find((x) => x.kind === kind).mesh };
}
const drawn = (k) => k.parts.filter((x) => x.mesh.visible).map((x) => x.kind).join(' ');

function flight({ slot = 0, players = [person(0)] } = {}) {
  const on = {}, sent = [], said = [], placed = [], dressed = [];
  const client = { slot, players: [person(slot)], link: 'on', room: 'x', rtt: 1, left: 0, on(t, f) { (on[t] ||= []).push(f); }, send(s) { sent.push({ ...s, pos: { ...s.pos }, vel: { x: s.vel.x, y: s.vel.y, z: s.vel.z } }); return true; }, setMode() {}, leave() { client.left++; } };
  const say = (t, x) => { if (t === 'players') client.players = x; if (t === 'link') client.link = x; for (const f of on[t] || []) f(x); };
  const view = { position: new THREE.Vector3(0, 500, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(200, 0, 0), heading: 90, onGround: false, crashed: false, visual: { gear: 0, engines: [{ throttle: 0.7, afterburner: 0 }], lights: { nav: true } } };
  const state = { view, choice: { map: 'ist' }, def: { spec: { category: 'fighter', spawnSpeed: 180 } }, simHost: { kind: 'thread', resetting: false }, world: { getGroundHeight: () => 0 }, paused: false, halted: false };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1e6); camera.position.copy(view.position);
  const chart = { draw: null }, navMap = { isOpen: false, setOthers(f) { chart.draw = f; } };
  const hud = { mode: 'full', element: document.createElement('div'), mountLayer(n) { hud.element.appendChild(n); }, showMessage(t) { said.push(t); } };
  document.body.appendChild(hud.element);
  const kits = { f16: kit('f16'), uh60: kit('uh60') }, make = createOnline({ client, state, scene: new THREE.Scene(), camera, canvas: { clientWidth: 1280, clientHeight: 720 }, loader: {}, hud, navMap, quality: { deviceClass: 'desktop' }, night: false, place: (s) => placed.push(s), dress: (armed) => dressed.push(armed) });
  for (const [id, k] of Object.entries(kits)) make.crafts.kits.set(id, k);
  if (players.length > 1) { make.begin(); say('players', players); }      // (begun alone: the panel is open)
  /** Everybody's names on the small map. */
  const onChart = (big = true) => { const names = []; const c = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (t) => names.push(t) : () => {}), set: () => true }); chart.draw?.(c, (x) => x, (z) => z, big); return names; };
  const rec = (slot, t, o = {}) => ({ slot, epoch: 1, flags: 0, t, pos: { x: 300, y: 500, z: -50 }, vel: { x: 200, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0.5, rotor: 0, ...o });
  return { online: make, client, state, sent, said, placed, dressed, say, hud, kits, onChart, rec, view };
}
const clock = () => performance.now() / 1000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const own = [person(0), person(1)];

// ---- what is sent: nothing before the flight shows, then thirty a second whatever the screen does, and in a pause that it stands
for (const hz of [30, 60, 144]) {
  const f = flight(); let at = 100;
  for (let i = 0; i < hz; i++) f.online.fly(1 / hz, at += 1 / hz);
  assert.equal(f.sent.length, 0, 'nobody is seen before the flight begins');
  f.online.begin();
  for (let i = 0; i < hz * 4; i++) f.online.fly(1 / hz, at += 1 / hz);
  assert.ok(f.sent.length <= 4 * SEND_HZ + 2 && f.sent.length >= 4 * 24, `${hz} pictures a second: ${f.sent.length / 4} records a second`);
  assert.ok(f.sent.every((s, i) => !i || s.t > f.sent[i - 1].t), 'each one later than the one before');
  assert.equal(f.sent.at(-1).vel.x, 200); assert.equal(f.sent.at(-1).flags & FLAG.nav, FLAG.nav);
  f.state.paused = true; f.online.fly(0, at += 0.1);
  assert.ok(f.sent.at(-1).flags & FLAG.away && f.sent.at(-1).vel.x === 0, 'a paused aircraft stands for the others and says so');
  f.state.paused = false; f.online.fly(1 / hz, at += 0.1); const e = f.sent.at(-1).epoch; assert.ok(!(f.sent.at(-1).flags & FLAG.away));
  f.online.restarted(); f.online.fly(1 / hz, at += 0.001); assert.equal(f.sent.at(-1).epoch, (e + 1) & 255, 'put somewhere else: a new start, told at once');
  f.state.simHost.resetting = true; const n = f.sent.length; f.online.fly(1 / hz, at += 1); assert.equal(f.sent.length, n, 'not between two places');
}
// ---- eight at one start: apart from each other; a gate is everybody's own
for (const spawn of [{ x: 10, z: 20, heading: 0.7 }, { x: 10, z: 20, heading: 0.7, altitude: 1500 }]) {
  const at = Array.from({ length: MAX_PLAYERS }, (_, slot) => flight({ slot }).online.start(spawn));
  assert.deepEqual(at[0], spawn);
  for (let i = 0; i < at.length; i++) for (let k = 0; k < i; k++) assert.ok(Math.hypot(at[i].x - at[k].x, at[i].z - at[k].z) > 50, `${i} and ${k}`);
  assert.ok(at.every((s) => s.heading === spawn.heading && s.altitude === spawn.altitude));
}
// ---- somebody else in the picture, on the chart, in the list; a ghost only near by and never how far; gone when they leave
{
  const f = flight({ players: own }), one = f.kits.f16;
  const hear = (t, o) => { const now = clock(); f.say('states', [f.rec(1, t, o)]); f.online.show(now + 0.001, 1 / 60); };
  assert.equal(f.online.moving, false);
  hear(1); hear(1.04);
  assert.equal(drawn(one), 'body shut'); assert.equal(one.of('body').count, 1); assert.deepEqual(f.onChart(), ['P1']);
  assert.equal(f.online.moving, true, 'somebody flies by: the picture is not still');
  const label = () => f.hud.element.querySelector('.gko-tag').textContent; assert.match(label(), /^P1[23]\d0 m$/);
  hear(1.08, { gear: 1 }); assert.equal(drawn(one), 'body legs doors');
  f.say('players', [person(0), person(1, { mode: 'armed' })]); hear(1.12); assert.equal(drawn(one), 'body arms shut');
  hear(1.16, { flags: FLAG.away, vel: { x: 0, y: 0, z: 0 } }); assert.equal(f.online.moving, false, 'paused: nothing moves');
  f.say('players', [person(0), person(1, { mode: 'ghost' })]); await wait(260); hear(1.2);      // (the labels are written four times a second)
  assert.equal(drawn(one), 'body shut', 'a ghost is seen by whoever is near'); assert.deepEqual(f.onChart(), [], 'and on nobody\'s chart');
  assert.ok(label() === 'P1' && f.online.others.get(1).go.style.display === 'none', 'nor how far, nor a way there');
  hear(1.24, { epoch: 2, pos: { x: 5000, y: 500, z: 0 } }); assert.equal(f.online.moving, false, 'too far to be seen moving');
  f.say('players', [person(0)]); f.online.show(clock(), 1 / 60);
  assert.equal(f.online.others.size, 0); assert.equal(drawn(one), ''); assert.ok(f.said.some((t) => /P1/.test(t)));
  assert.equal(f.placed.length, 0, 'the room never moves the player\'s aircraft');
}
// ---- "next to them" is the player's own press, and only next to somebody in the air
{
  const f = flight({ players: own });
  const go = f.online.others.get(1).go, hear = (t, o) => { f.say('states', [f.rec(1, t, o)]); f.online.show(clock() + 0.001, 1 / 60); };
  hear(1, { flags: FLAG.ground }); go.onclick(); assert.equal(f.placed.length, 0);
  hear(1.04); go.onclick(); assert.equal(f.placed.length, 1);
  const s = f.placed[0]; assert.ok(Math.hypot(s.x - 300, s.z + 50) < 250 && s.altitude >= 500 && s.speed > 0 && Number.isFinite(s.heading));
}
// ---- the line is over: the others go, the flight does not
{
  const f = flight({ players: own }); f.say('states', [f.rec(1, 1)]); f.online.show(clock(), 1 / 60);
  f.say('link', 'off'); assert.equal(f.online.others.size, 1, 'a short break: they fly on');
  f.client.why = 'gone'; f.say('link', 'over'); f.online.show(clock(), 1 / 60); f.online.fly(1 / 60, 1);
  assert.equal(f.online.others.size, 0); assert.equal(drawn(f.kits.f16), ''); assert.equal(f.onChart().length, 0);
}
// ---- a hundred come and go: nothing of them stays
{
  const f = flight(), nodes = () => f.hud.element.querySelectorAll('div').length, meshes = () => { let n = 0; f.online.crafts.root.traverse(() => n++); return n; }, n = nodes(), m = meshes();
  for (let i = 0; i < 100; i++) { f.say('players', [person(0), person(1 + i % 7, { name: `Q${i}`, aircraft: i % 2 ? 'f16' : 'uh60' })]); f.say('states', [f.rec(1 + i % 7, i)]); f.online.show(clock(), 1 / 60); }
  f.say('players', [person(0)]); f.online.show(clock(), 1 / 60);
  assert.equal(nodes(), n); assert.equal(meshes(), m); assert.equal(f.online.crafts.kits.size, 2);
  const c = beforeGoing.size; f.online.dispose(); assert.equal(beforeGoing.size, c - 1); assert.equal(f.client.left, 1);
}
// ---- the aircraft drawn: never more than there is room for, nothing of a speck, no shadow from far away, legs that never fold
{
  const crafts = createCrafts({ scene: new THREE.Scene(), loader: {} }), f16 = kit('f16'), uh60 = kit('uh60'), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1e6), at = new THREE.Vector3();
  crafts.kits.set('f16', f16); crafts.kits.set('uh60', uh60);
  const one = (slot, x, o = {}) => ({ aircraft: 'f16', slot, pos: new THREE.Vector3(x, 0, 0), quat: new THREE.Quaternion(), armed: false, flags: 0, gear: 0, burner: 0, throttle: 0, rotor: 0, ...o });
  crafts.update(0.016, Array.from({ length: 9 }, (_, i) => one(i % 8, 100 + 20 * i)), camera, at, 720);
  assert.equal(f16.of('body').count, MAX_PLAYERS - 1); assert.ok(f16.of('body').castShadow);
  crafts.update(0.016, [one(1, 9000)], camera, at, 720); assert.ok(f16.of('body').visible && !f16.of('body').castShadow);
  crafts.update(0.016, [one(1, 90000)], camera, at, 720); assert.equal(drawn(f16), '');
  crafts.update(0.016, [one(1, 100, { aircraft: 'uh60' })], camera, at, 720); assert.match(drawn(uh60), /legs/, 'a helicopter\'s wheels stay out');
  crafts.dispose();
}
// ---- the line: a full one is not filled further, one that no longer answers is taken for dead and opened again
{
  const socks = [];
  class Sock { constructor() { this.readyState = 1; this.bufferedAmount = 0; this.sent = []; socks.push(this); setTimeout(() => this.onopen(), 0); } send(d) { this.sent.push(d); } close() { this.readyState = 3; } say(m) { this.onmessage({ data: JSON.stringify(m) }); } }
  const real = globalThis.setInterval; let pulse; globalThis.setInterval = (f) => { pulse = f; return 0; };
  const c = createClient({ url: 'ws://x', WebSocket: Sock }), links = []; globalThis.setInterval = real;
  c.on('link', (l) => links.push(l));
  const state = { slot: 0, epoch: 1, flags: 0, t: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0, rotor: 0 };
  const entered = c.enter({ room: 'x', name: 'Ada', aircraft: 'f16', mode: 'unarmed' }); await wait(5);
  socks[0].say({ type: 'welcome', room: 'x', slot: 0, token: 'k', map: 'ist', night: false, spawn: 's', players: [person(0)] }); await entered;
  assert.equal(c.send(state), true); assert.equal(socks[0].sent.at(-1).length, 1 + RECORD);
  socks[0].bufferedAmount = 20 * RECORD; assert.equal(c.send(state), false, 'left out, not queued'); socks[0].bufferedAmount = 0;
  for (let i = 0; i < 3; i++) pulse(); socks[0].say({ type: 'players', players: [person(0)] }); for (let i = 0; i < 4; i++) pulse();
  assert.equal(c.link, 'on', 'every word from the server counts as an answer');
  pulse(); assert.equal(c.link, 'off'); assert.equal(c.send(state), false);
  await wait(400); assert.equal(socks.length, 2); assert.equal(JSON.parse(socks[1].sent[0]).token, 'k', 'back into its own place');
  c.leave(); assert.deepEqual(links, ['on', 'off', 'over']);
}
// ---- the rest of the game: no jumps in time in a room, the room is told when the page goes, whatever else happens then
{
  const state = { simHost: { kind: 'thread' }, def: { spec: { category: 'airliner' } } };
  assert.equal(freeCruise(state), true); assert.equal(freeCruise({ ...state, online: {} }), false);
  const told = [], warn = console.warn, gone = []; location.replace = (u) => gone.push(u); console.warn = () => {};
  const bad = () => { throw new Error('x'); }, good = () => told.push(1); beforeGoing.add(bad); beforeGoing.add(good); goTo('?menu'); beforeGoing.delete(bad); beforeGoing.delete(good); console.warn = warn;
  assert.deepEqual([told.length, gone], [1, ['?menu']]);
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  assert.match(main, /delete choice\.online;/, 'the open line is no part of the saved choice');
  assert.match(main, /try \{ resetFlight\(\); \} finally \{ placeAt = null; \}/, 'the next reset is at the start again');
  assert.match(main, /const still = [^\n]*!state\.online\?\.moving/); assert.match(main, /let moving = [\s\S]{0,500}state\.online\?\.moving && !state\.paused/, 'somebody moving near by keeps the picture and the shadows going');
}
console.log('online-flight ok');
process.exit(0);      // (the clients' pings)
