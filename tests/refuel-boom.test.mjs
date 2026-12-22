// Boom and hull: the operator connects only to a steady receiver inside the envelope and lets go at its edges, and
// nothing passes through the tanker at any closing speed.
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { NOMINAL, SPEED_LIMIT, createBoom } from '../src/refuel/boom.js';
import { createHull, gap, shapeOf } from '../src/refuel/hull.js';
import { createFrame } from '../src/refuel/station.js';
import { BOOM_EXTEND, BOOM_LIMITS, loadTanker } from '../src/refuel/kc135-rig.js';
import { receiverFor } from '../src/refuel/receivers.js';

const DT = 1 / 60, V = (x, y, z) => new Vector3(x, y, z);
const rig = await loadTanker(null);
rig.setBoom({ pitch: 0.5, yaw: 0, extend: 0, stowed: 0 }); rig.root.updateMatrixWorld(true);
const pivot = rig.anchors.boomPivot.getWorldPosition(V()), reach = pivot.distanceTo(rig.anchors.boomTip.getWorldPosition(V()));
const make = () => createBoom({ pivot: pivot.clone(), reach });
const still = V(0, 0, 0);

// ---- the logic's tip is the drawn tip
for (const [pitch, yaw, extend] of [[0.3, -0.2, 0.5], [0.52, 0, 3.6], [0.7, 0.25, 5.5]]) {
  const b = make(); b.lower(true); for (let i = 0; i < 700; i++) b.step(DT, null, still);
  const L = reach + extend, p = V(pivot.x + Math.sin(yaw) * Math.cos(pitch) * L, pivot.y - Math.sin(pitch) * L, pivot.z + Math.cos(yaw) * Math.cos(pitch) * L);
  rig.setBoom({ pitch, yaw, extend, stowed: 0 }); rig.root.updateMatrixWorld(true);
  assert.ok(rig.anchors.boomTip.getWorldPosition(V()).distanceTo(p) < 0.01, 'boom angles mean the same in the rig and the logic');
}
function connected(p = make().contact) {
  const b = make(); b.lower(true);
  let t = 0; while (b.stage !== 'contact' && t < 40) { b.step(DT, p, still); t += DT; }
  assert.equal(b.stage, 'contact'); assert.ok(t > 9, 'the boom needs its time to come down');
  for (let i = 0; i < 120; i++) b.step(DT, p, still);
  assert.ok(b.tip.distanceTo(p) < 0.01, 'the nozzle sits in the receptacle');
  return b;
}
const C = make().contact, on = (pitch, yaw, extend) => { const L = reach + extend; return V(pivot.x + Math.sin(yaw) * Math.cos(pitch) * L, pivot.y - Math.sin(pitch) * L, pivot.z + Math.cos(yaw) * Math.cos(pitch) * L); };
connected();

// ---- never while the receiver moves, never outside the envelope
{
  const b = make(); b.lower(true);
  for (let i = 0; i < 2400; i++) { b.step(DT, C, V(0, 0, -1.2)); assert.notEqual(b.stage, 'contact'); }
  for (const p of [on(0.30, 0, 3.6), on(0.78, 0, 3.6), on(0.52, 0.32, 3.6), on(0.52, 0, 6.2), on(0.52, 0, 0.9)]) {
    const o = make(); o.lower(true);
    for (let i = 0; i < 1800; i++) { o.step(DT, p, still); assert.notEqual(o.stage, 'contact'); assert.ok(o.pitch > 0.1 && o.extend <= BOOM_EXTEND + 1e-6); }
  }
  const f = make(); f.lower(true); f.allow(false);
  for (let i = 0; i < 1800; i++) { f.step(DT, C, still); assert.notEqual(f.stage, 'contact'); }
}
// ---- every edge lets go, with its reason, and it can connect again
const D = { pitch: NOMINAL.pitch, extend: NOMINAL.extend };
for (const [why, dir] of [['low', [0.5, 0, 0]], ['high', [-0.5, 0, 0]], ['right', [0, 0.5, 0]], ['left', [0, -0.5, 0]], ['far', [0, 0, 8]], ['close', [0, 0, -8]]]) {
  const b = connected(), p = V(), was = V().copy(C), v = V();
  let t = 0;
  while (b.stage === 'contact' && t < 40) { t += DT; const k = t / 20; p.copy(on(D.pitch + dir[0] * k, dir[1] * k, D.extend + dir[2] * k)); v.subVectors(p, was).divideScalar(DT); was.copy(p); b.step(DT, p, v); }
  assert.equal(b.reason, why); assert.equal(b.stage, 'clear'); assert.ok(b.spray > 0.9);
  let left = 0; while (b.stage !== 'contact' && left < 30) { left += DT; b.step(DT, C, still); }
  assert.equal(b.stage, 'contact', `reconnects after "${why}"`);
}
{
  const b = connected(); b.step(DT, C, V(0, 0, SPEED_LIMIT + 0.1));
  assert.equal(b.reason, 'speed');
  const c = connected(); assert.ok(c.disconnect('full')); assert.ok(!c.disconnect('full'));
  const y = c.tip.y; for (let i = 0; i < 120; i++) c.step(DT, C, still);
  assert.ok(c.tip.y > y + 1 && c.extend < 1.5, 'it clears up and into its tube');
  c.lower(false); for (let i = 0; i < 1200; i++) c.step(DT, null, still);
  assert.ok(c.stage === 'stowed' && c.stowed === 1);
}

// ---- hull
assert.ok(Math.abs(gap(V(0, 0, 0), V(10, 0, 0), V(5, 3, -5), V(5, 3, 5)) - 3) < 1e-9);
assert.ok(Math.abs(gap(V(0, 0, 0), V(1, 0, 0), V(4, 4, 0), V(9, 4, 0)) - 5) < 1e-9);
const specs = {};
for (const id of ['f16', 'f22', 'f35', 'kaan', 'f4', 'nf5', 'a320neo', 'uh60']) specs[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
function fly(spec, from, dir, speed, fps = 60, frameSpeed = 185) {
  // both move: the tanker flies on, the player crosses its path
  const f = createFrame(), tanker = { position: V(1000, 5000, 2000), velocity: V(0, 0, -frameSpeed), quaternion: new Quaternion() };
  const h = createHull(rig.hull, spec), view = { position: V(), quaternion: new Quaternion().setFromUnitVectors(V(0, 0, -1), V(...dir).normalize()) };
  const b = make(), rel = V(...from), v = V(...dir).normalize().multiplyScalar(speed);
  for (let i = 0; i < 4000; i++) {
    tanker.position.addScaledVector(tanker.velocity, 1 / fps); f.update(tanker, 1 / fps);
    rel.addScaledVector(v, 1 / fps); view.position.set(0, 0, 2.8).add(tanker.position).add(rel);
    const hit = h.test(f, view, b, 1 / fps); if (hit) return hit;
    if (rel.length() > V(...from).length() + 50) return null;
  }
  return null;
}
let shots = 0;
for (const id of Object.keys(specs)) for (const speed of [15, 120, 400, 700, 1100]) for (const fps of [20, 60]) for (const [from, dir, what] of [
  [[0, 0, 600], [0, 0, -1], 'through the tail'], [[0, 0, -600], [0, 0, 1], 'head on'], [[-600, 0, -3], [1, 0, 0], 'across the fuselage'],
  [[12, 400, 3], [0, -1, 0], 'down through the wing'], [[8.3, -400, -7], [0, 1, 0], 'up into an engine'], [[0, 6, 600], [0, 0, -1], 'into the fin'],
]) { shots++; assert.equal(fly(specs[id], from, dir, speed, fps), 'hull', `${id} ${what} at ${speed} m/s, ${fps} fps`); }
for (const id of ['f16', 'f22']) assert.equal(fly(specs[id], [0, -25, 600], [0, 0, -1], 300), null, 'passing 25 m below is a pass');
// at the boom's contact point there is air all round
for (const id of ['f16', 'f22', 'f35', 'kaan', 'f4']) {
  const f = createFrame(), h = createHull(rig.hull, specs[id]), b = connected(), t = { position: V(), velocity: V(0, 0, -185), quaternion: new Quaternion() };
  f.update(t, DT); const view = { position: f.world(C, V()).sub(V(...receiverFor(id).port)), quaternion: new Quaternion() };
  assert.equal(h.test(f, view, b, DT), null, `${id}: contact is no collision`); assert.ok(h.clear > 2.5, `${id}: ${h.clear.toFixed(1)} m to the hull`);
  assert.equal(shapeOf(specs[id]).length, 3);
}
// into the lowered boom
{
  const f = createFrame(), t = { position: V(), velocity: V(0, 0, -185), quaternion: new Quaternion() }, b = make(); b.lower(true);
  for (let i = 0; i < 900; i++) b.step(DT, null, still);
  for (const [v, want] of [[1, 'boom'], [30, 'boom-hard']]) {
    const h = createHull(rig.hull, specs.f16), view = { position: V(), quaternion: new Quaternion() }; let hit = null;
    for (let x = -30; x < 30 && !hit; x += v * DT) { f.update(t, DT); view.position.copy(f.world(V(x, -4.2, 19), V())); hit = h.test(f, view, b, DT); }
    assert.equal(hit, want, `boom at ${v} m/s`);
  }
}
{
  const f = createFrame(), h = createHull(rig.hull, specs.f16), b = connected(), t = { position: V(), velocity: V(0, 0, -185), quaternion: new Quaternion() }, view = { position: V(3, -8, 27), quaternion: new Quaternion() };
  f.update(t, DT); const t0 = performance.now(); for (let i = 0; i < 20000; i++) { view.position.x = 3 + (i & 1) * 0.1; h.test(f, view, b, DT); }
  console.log(`hull test beside the tanker: ${((performance.now() - t0) / 20).toFixed(1)} µs`);
}
console.log(`refuel-boom ok (${BOOM_LIMITS.contactPitch.map((x) => (x * 57.3).toFixed(0)).join('-')}° envelope, ${shots} crossings, none passed through)`);
