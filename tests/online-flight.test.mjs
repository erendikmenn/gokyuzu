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
const { STORES, CARRIERS } = await import('../src/weapons/catalog.js'), { piecesOf } = await import('../src/weapons/mounts.js');
const { freeCruise } = await import('../src/flight/long-haul.js');

const person = (slot, o = {}) => ({ slot, name: `P${slot}`, aircraft: 'f16', mode: 'unarmed', here: true, ...o });
/** A type that is ready: one box for each kind of part. */
function kit(id) {
  const parts = ['body', 'arms', 'legs', 'doors', 'shut'].map((kind) => ({ kind, rotor: -1, casts: true, geometry: new THREE.BoxGeometry(), material: new THREE.MeshBasicMaterial() }));
  for (const x of parts) { x.mesh = new THREE.InstancedMesh(x.geometry, x.material, MAX_PLAYERS - 1); x.mesh.count = 0; }
  return { id, ready: true, span: 10, top: 2, parts, lamps: [], flames: [], rotors: [], size: 1, fixedGear: id === 'uh60', of: (kind) => parts.find((x) => x.kind === kind).mesh };
}
const drawn = (k) => k.parts.filter((x) => x.mesh.visible).map((x) => x.kind).join(' ');

function flight({ slot = 0, players = [person(0)], stores = null, link = 'on', why = null, latest } = {}) {
  const on = {}, sent = [], said = [], placed = [], dressed = [], carries = [];
  const client = { slot, players: latest || link === 'over' ? players : [person(slot)], link, why, latest, lines: [], bytes: { in: 0, out: 0 }, room: 'x', rtt: 1, left: 0, told: [], report(m) { client.told.push(m); return true; }, on(t, f) { (on[t] ||= []).push(f); }, send(s) { sent.push({ ...s, pos: { ...s.pos }, vel: { x: s.vel.x, y: s.vel.y, z: s.vel.z } }); return true; }, setMode() {}, setStores(t) { carries.push(t); }, leave() { client.left++; } };
  const say = (t, x) => { if (t === 'players') client.players = x; if (t === 'link') client.link = x; for (const f of on[t] || []) f(x); };
  const view = { position: new THREE.Vector3(0, 500, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(200, 0, 0), heading: 90, onGround: false, crashed: false, visual: { gear: 0, engines: [{ throttle: 0.7, afterburner: 0 }], lights: { nav: true } } };
  const state = { view, choice: { map: 'ist' }, def: { spec: { category: 'fighter', spawnSpeed: 180 } }, simHost: { kind: 'thread', resetting: false }, world: { getGroundHeight: () => 0 }, paused: false, halted: false, stores };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1e6); camera.position.copy(view.position);
  const chart = { draw: null }, navMap = { isOpen: false, setOthers(f) { chart.draw = f; } };
  const hud = { mode: 'full', element: document.createElement('div'), mountLayer(n) { hud.element.appendChild(n); }, showMessage(t) { said.push(t); } };
  document.body.appendChild(hud.element);
  const kits = { f16: kit('f16'), uh60: kit('uh60') }, make = createOnline({ client, state, scene: new THREE.Scene(), camera, canvas: { clientWidth: 1280, clientHeight: 720 }, loader: { loadGLTF: async () => { throw new Error('no models here'); } }, hud, navMap, quality: { deviceClass: 'desktop' }, night: false, place: (s) => placed.push(s), dress: (armed) => dressed.push(armed) });
  for (const [id, k] of Object.entries(kits)) make.crafts.kits.set(id, k);
  if (players.length > 1 && link === 'on' && !latest) { make.begin(); say('players', players); }      // (begun alone: the panel is open)
  /** Everybody's names on the small map. */
  const onChart = (big = true) => { const names = []; const c = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (t) => names.push(t) : () => {}), set: () => true }); chart.draw?.(c, (x) => x, (z) => z, big); return names; };
  const rec = (slot, t, o = {}) => ({ slot, epoch: 1, flags: 0, t, pos: { x: 300, y: 500, z: -50 }, vel: { x: 200, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0.5, rotor: 0, ...o });
  return { online: make, client, state, sent, said, placed, dressed, carries, say, hud, kits, onChart, rec, view };
}
const clock = () => performance.now() / 1000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const own = [person(0), person(1)];

// ---- what is sent: nothing before the flight shows, then one with each picture, sixty a second at most, and in a pause that it stands
for (const hz of [30, 60, 144]) {
  const f = flight(); let at = 100;
  for (let i = 0; i < hz; i++) f.online.fly(1 / hz, at += 1 / hz);
  assert.equal(f.sent.length, 0, 'nobody is seen before the flight begins');
  f.online.begin();
  for (let i = 0; i < hz * 4; i++) f.online.fly(1 / hz, at += 1 / hz);
  assert.ok(Math.abs(f.sent.length - 4 * Math.min(hz, SEND_HZ)) <= 4 && f.sent.every((s, i) => !i || s.count === ((f.sent[i - 1].count + 1) & 255)), `${hz} pictures a second: ${f.sent.length / 4} records a second`);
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
// ---- told how long the lines are, the others are drawn where they are now; a new line, theirs or ours, is measured anew; and it is all reported
{
  const f = flight({ players: own }), o = f.online.others.get(1), t0 = clock() + 100;
  f.client.lines = [20, 60]; f.say('lines'); assert.equal(o.track.way, 0.04, 'half of each line');
  for (let i = 0; i < 60 * 12; i++) { const now = t0 + i / 60, real = performance.now; performance.now = () => now * 1000; f.say('states', [f.rec(1, i / 60 - 0.04, { count: i & 255, pos: { x: 200 * (i / 60 - 0.04), y: 500, z: -50 } })]); performance.now = real; f.online.show(now, 1 / 60); }
  assert.ok(Math.abs(o.pose.pos.x - 200 * (12 - 1 / 60)) < 1, `drawn at ${o.pose.pos.x}`);
  assert.equal(f.client.told.length, 1); assert.ok(Math.abs(f.client.told[0].behind50) < 3 && f.client.told[0].fps > 59 && f.client.told[0].others === 1, JSON.stringify(f.client.told[0]));
  f.say('players', [person(0), person(1, { here: false })]); f.say('players', own); assert.equal(o.track.way, null, 'their line is a new one');
  f.say('lines'); assert.equal(o.track.way, 0.04); f.say('link', 'off'); assert.equal(o.track.way, null, 'ours is');
}
// ---- the room is over before the flight shows: said, and nobody stays in the list; the sign of a lock goes with the room
{
  const f = flight({ players: own, link: 'over', why: 'sent-away' }); assert.equal(f.online.others.size, 0); f.online.begin(); f.online.show(clock(), 1 / 60);
  assert.match(f.said.at(-1), /odadan çıkardı/); assert.match(f.hud.element.querySelector('.gko-panel').textContent, /odadan çıkardı/);
  const g = flight({ players: own }), sign = () => g.hud.element.querySelector('.gko-pill').textContent; g.say('players', [person(0), person(1, { mark: 0 })]); assert.match(sign(), /◎ 1/); g.say('link', 'off'); assert.ok(!sign().includes('◎')); g.say('players', [person(0), person(1, { mark: 0 })]); assert.ok(!sign().includes('◎'), 'nor from an old list'); g.say('link', 'on'); g.say('players', [person(0), person(1, { mark: 0 })]); assert.match(sign(), /◎ 1/);
}
// ---- the page goes to the back for a while and comes back: no slow frame of it
{
  const f = flight({ players: own }); let at = clock() + 50; const go = (n) => { for (let i = 0; i < n; i++) f.online.show(at += 1 / 60, 1 / 60); };
  go(120); document.hidden = true; document._fire({ type: 'visibilitychange' }); document.hidden = false; at += 20; go(60);
  const [m] = f.client.told; assert.ok(m.hidden > 80 && m.slow === 0 && m.frameMax < 20 && Math.abs(m.secs - 22) < 1, JSON.stringify(m));
}
// ---- somebody whose page is at the back said their last word while this one was loading: they stand there
{
  const s = { slot: 1, epoch: 1, flags: FLAG.away, t: 5, pos: { x: 300, y: 500, z: -50 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0, rotor: 0 }, f = flight({ players: own, latest: new Map([[1, { s, at: clock() - 30 }]]) });
  f.online.begin(); f.online.show(clock(), 1 / 60); assert.ok(f.online.others.get(1).seen); assert.match(f.hud.element.querySelector('.gko-people').textContent + (f.hud.element.querySelector('.gko-pill').onclick(), f.online.show(clock() + 1, 1 / 60), f.hud.element.querySelector('.gko-people').textContent), /beklemede/);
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
// ---- what they carry: told once by each page, one draw for each different load, near by its models and else (always on a phone) the copies for afar
{
  assert.deepEqual(flight().carries, ['']); assert.deepEqual(flight({ stores: { text: '1:aim120c' } }).carries, ['1:aim120c']);
  const load = '1:aim120c,9:aim120c', other = '1:gokdogan,9:gokdogan', from = new THREE.Group();
  for (const { id } of [...STORES, ...CARRIERS]) for (const [name, n] of [[id, 3], [`${id}_lod`, 1]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, n), new THREE.MeshStandardMaterial()); m.name = name; from.add(m); }
  let asked = 0; const loader = { loadGLTF: async (url) => { asked++; assert.match(url, /stores\.glb/); return { scene: from }; } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1e6), at = new THREE.Vector3(), one = (slot, x, stores, o = {}) => ({ aircraft: 'f16', slot, pos: new THREE.Vector3(x, 0, 0), quat: new THREE.Quaternion(), armed: true, stores, flags: 0, gear: 0, burner: 0, throttle: 0, rotor: 0, ...o });
  for (const phone of [false, true]) {
    asked = 0;
    const crafts = createCrafts({ scene: new THREE.Scene(), loader, phone }), k = { f16: kit('f16'), f4: kit('f4'), kaan: kit('kaan') }; for (const id in k) crafts.kits.set(id, k[id]);
    const part = (kind, baked) => { const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 7); mesh.count = 0; k.f4.parts.push({ kind, baked, rotor: -1, casts: true, mesh, geometry: mesh.geometry, material: mesh.material }); };
    part('tank', { station: '1', store: 'tank370' }); part('pod', { station: '4', unless: 'aim7' });
    const hung = () => { const a = []; crafts.root.traverse((o) => { if (o.isInstancedMesh && o.visible && o.parent.visible && o.count && o.parent !== crafts.root) a.push([o.count, o.geometry.index.count, o.castShadow]); }); return a; };
    const picture = () => crafts.root.traverseVisible((o) => { if (o.isInstancedMesh && o.count) o.onAfterRender(); });
    const show = (...list) => { crafts.update(0.016, list, camera, at, 720); picture(); }, ready = async (...list) => { for (let i = 0; i < 40; i++) { show(...list); await wait(5); } show(...list); };
    show(one(1, 50, '')); await wait(20); assert.equal(asked, 0, 'nobody carries anything: its file is not asked for'); assert.equal(drawn(k.f16), 'body arms shut');
    await ready(one(1, 50, load)); assert.equal(asked, 1);
    assert.equal(drawn(k.f16), 'body shut', 'the load brings its own wingtip missiles');
    assert.deepEqual(hung(), [[1, piecesOf('f16', { 1: 'aim120c', 9: 'aim120c' }).length * (phone ? 36 : 84), !phone]]);
    show(one(1, 50, load), one(2, 300, load)); assert.deepEqual(hung().map((x) => x[0]), phone ? [2] : [1, 1]);
    show(one(1, 300, load, { armed: false })); assert.deepEqual(hung(), [], 'put away'); assert.equal(drawn(k.f16), 'body shut');
    await ready(one(1, 300, load), one(2, 320, other), one(3, 340, load)); assert.deepEqual(hung().map((x) => x[0]), [2, 1], 'one draw for each different load'); assert.equal(asked, 1, 'one file for all');
    show(one(1, 300, '', { aircraft: 'f4' })); assert.match(drawn(k.f4), /tank pod$/, 'nothing chosen: as built');
    show(one(1, 300, '4:aim7', { aircraft: 'f4' })); assert.ok(!/tank|pod/.test(drawn(k.f4)), 'its own tanks and pod go where the load has others');
    await ready(one(1, 300, '4:gokdogan', { aircraft: 'kaan' })); assert.deepEqual(hung(), [], 'inside its body');
    for (let i = 0; i < 12; i++) await ready(one(1, 300, `1:aim120c${i & 1 ? ',2:aim9x' : ''}${i & 2 ? ',3:aim120c' : ''}${i & 4 ? ',7:aim120c' : ''}${i & 8 ? ',9:aim120c' : ''}`));
    let groups = 0; for (const o of crafts.root.children) if (o.isGroup) groups++; assert.ok(groups <= MAX_PLAYERS, `${groups} loads kept`);
    crafts.dispose();
  }
}
// ---- new meshes are drawn for the first time one a frame, a frame without a picture (the big map is open) does not count; behind the loading screen all at once
{
  const from = new THREE.Group(), box = (n) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, n), new THREE.MeshStandardMaterial());
  for (const { id } of [...STORES, ...CARRIERS]) for (const [name, n] of [[id, 3], [`${id}_lod`, 1]]) from.add(Object.assign(box(n), { name }));
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1e6), at = new THREE.Vector3();
  const list = [['f16', '1:aim120c'], ['f16', '9:aim120c'], ['f22', '']].map(([aircraft, stores], i) => ({ aircraft, slot: i + 1, pos: new THREE.Vector3(50, 0, 0), quat: new THREE.Quaternion(), armed: true, stores, flags: 0, gear: 0, burner: 0, throttle: 0, rotor: 0 }));
  for (const loading of [false, true]) {
    const seen = new Set(), linked = [];
    const crafts = createCrafts({ scene: new THREE.Scene(), loader: { loadGLTF: async () => ({ scene: from }) }, read: async (_, id) => { const { ready, id: _id, of, ...k } = kit(id); return k; },
      compile: async (o) => { assert.ok(!o.isGroup || !o.visible, 'hidden until linked'); if (o.isGroup) linked.push(...o.children.map((m) => m.castShadow)); } });
    const step = (l = loading) => crafts.update(0.016, list, camera, at, 720, l), up = () => { const a = []; crafts.root.traverseVisible((o) => { if (o.isInstancedMesh && o.count && o.parent !== crafts.root) a.push(o); }); return a; };
    const picture = () => { let n = 0; for (const o of up()) { if (!seen.has(o)) n++; seen.add(o); o.onAfterRender(); } return n; };
    for (let i = 0; i < 120; i++) { step(); await wait(5); }      // (no picture all the while)
    const all = 2 * 5 + 2 * 2;      // (two types of five parts, two loads near by and for afar: asked for before the types show)
    assert.equal(linked.length, all); assert.ok(linked.every(Boolean), 'with their shadows');
    assert.equal(up().length, loading ? all : 1, 'not one counts as drawn'); assert.ok(![...crafts.kits.values()].some((k) => k.ready));
    if (loading) { assert.equal(picture(), all); step(false); }
    else for (let i = 0; i < all; i++) { assert.equal(picture(), 1, 'one a frame'); step(); }
    assert.ok([...crafts.kits.values()].every((k) => k.ready)); assert.equal(up().length, 2 + 2 + 3, 'and then they show'); assert.equal(picture(), 0);      // (each load near by; of each type its body and shut doors, and the missiles of the one without a load)
    assert.ok([...seen].every((o) => !Object.hasOwn(o, 'onAfterRender')));
    crafts.dispose();
  }
  // the stores' file never comes: who joins later is seen all the same; a load that goes before its first draw holds nobody up
  {
    let give; const late = new Promise((go) => { give = go; }), balls = [];
    const crafts = createCrafts({ scene: new THREE.Scene(), loader: { loadGLTF: () => late }, read: async (_, id) => { const { ready, id: _id, of, ...k } = kit(id); return k; } }), seen = (id) => !!crafts.kits.get(id)?.ready;
    const show = async (picture, n, ...who) => { for (let i = 0; i < n; i++) { crafts.update(0.016, who, camera, at, 720); if (picture) crafts.root.traverseVisible((o) => { if (o.isInstancedMesh && o.count) { if (!o.boundingSphere) o.computeBoundingSphere(); o.onAfterRender(); } }); await wait(4); } };
    await show(true, 3, list[0]); await show(true, 40, list[0], list[2]); assert.ok(seen('f16') && seen('f22'), 'no aircraft waits for the stores');
    for (const x of crafts.kits.get('f16').parts) if (x.mesh.count) balls.push(x.mesh.boundingSphere.center.x); assert.deepEqual([...new Set(balls)], [50], 'sorted by its place, not by the speck\'s');
    give({ scene: from }); await show(false, 40, list[0]);      // (ready for their first draw, no picture)
    for (let i = 0; i < 12; i++) await show(false, 2, { ...list[0], stores: `1:aim120c${i & 1 ? ',2:aim9x' : ''}${i & 2 ? ',3:aim120c' : ''}${i & 4 ? ',7:aim120c' : ''}${i & 8 ? ',9:aim120c' : ''}` });
    await show(true, 60, { ...list[2], aircraft: 'uh60' }); assert.ok(seen('uh60'), 'what went meanwhile holds nobody up');
    crafts.dispose();
  }
  const f = flight({ players: own }), g = flight(), told = []; for (const x of [f, g]) { x.online.crafts.update = (...a) => told.push(a[5]); x.online.show(clock(), 1 / 60); }
  assert.deepEqual(told, [false, true], 'loading until the flight shows');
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
  c.setStores(''); assert.equal(socks[0].sent.length, 2, 'nothing carried: nothing said'); c.setStores('1:aim120c'); assert.deepEqual(JSON.parse(socks[0].sent.at(-1)), { type: 'stores', stores: '1:aim120c' });
  socks[0].bufferedAmount = 20 * RECORD; assert.equal(c.send(state), false, 'left out, not queued'); socks[0].bufferedAmount = 0;
  for (let i = 0; i < 3; i++) pulse(); socks[0].say({ type: 'players', players: [person(0)] }); for (let i = 0; i < 4; i++) pulse();
  assert.equal(c.link, 'on', 'every word from the server counts as an answer');
  pulse(); assert.equal(c.link, 'off'); assert.equal(c.send(state), false);
  await wait(400); assert.equal(socks.length, 2); assert.equal(JSON.parse(socks[1].sent[0]).token, 'k', 'back into its own place'); assert.equal(JSON.parse(socks[1].sent[0]).stores, '1:aim120c', 'with what it carries');
  assert.equal(JSON.parse(socks[0].sent[0]).combat, true);
  assert.equal(JSON.parse(socks[1].sent[0]).combat, false, 'the initial room had no combat controls');
  socks[1].say({ type: 'welcome', combat: true, room: 'x', slot: 0, token: 'k', players: [person(0)] });
  assert.equal(c.action(1), false, 'a new server cannot arm the running flight');
  c.leave(); assert.deepEqual(links, ['on', 'off', 'on', 'over']);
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
{      // the own aircraft in a room: only an armed one takes the chosen load, and it can be put away
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  assert.match(main, /stores: plan \|\| choice\.duel \|\| !armed \? ''/);
  const from = main.indexOf('dress: (armed) => {'), text = main.slice(from + 7, main.indexOf('\n      } });', from) + 8);
  const painted = [], load = { visible: true, userData: {} }, rig = { object: { getObjectByName: (n) => (n === 'stores_lod' ? load : null) } };
  for (const stores of [null, {}]) {
    const state = { rig, stores, bare: true, livery: null }, dress = new Function('state', 'applyLivery', `return ${text};`)(state, (r, l, { bare }) => { if (r) painted.push(bare); });
    dress(true); assert.equal(load.visible, true); assert.equal(state.bare, !!stores, 'the F-16\'s own missiles only where no load was chosen');
    dress(false); assert.equal(load.visible, false); assert.equal(state.bare, true); dress(true); assert.equal(load.visible, true);
  }
  assert.deepEqual(painted, [false, true, false]);
}
console.log('online-flight ok');
process.exit(0);      // (the clients' pings)
