// The assisted refuelling end to end without a browser: the virtual pilot flies the real flight model of every jet with a
// receptacle, from any reasonable start, to the boom, holds it, and backs away. It uses only the player's inputs.
//   node tests/refuel-join.test.mjs [--trace f16:3]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { tasFromCas } from '../src/flight/fixedwing-atmosphere.js';
import { createTankerFlight } from '../src/refuel/tanker-flight.js';
import { createApproach, createFrame } from '../src/refuel/station.js';
import { createBoom } from '../src/refuel/boom.js';
import { createAssistPilot } from '../src/refuel/assist-pilot.js';
import { createFormation } from '../src/refuel/formation.js';
import { createHull } from '../src/refuel/hull.js';
import { loadTanker } from '../src/refuel/kc135-rig.js';
import { receiverFor } from '../src/refuel/receivers.js';

// the F-4E's receptacle until src/refuel/receivers.js has it: the station of docs/aircraft/f4-veri.md, 9, height estimated
const F4_PORT = [0, 1.26, -0.98], portOf = (id) => receiverFor(id)?.port ?? (id === 'f4' ? F4_PORT : null);
const KT = 0.514444, read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const runways = read('data/ist/runways.json'), box = read('data/ist/region.json').local;
const world = { runways, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const rig = await loadTanker(null);
rig.setBoom({ pitch: 0.5, yaw: 0, extend: 0, stowed: 0 }); rig.root.updateMatrixWorld(true);
const pivot = rig.anchors.boomPivot.getWorldPosition(new Vector3()), reach = pivot.distanceTo(rig.anchors.boomTip.getWorldPosition(new Vector3()));

/** rel: the player from the tanker, metres [right, up, behind]; hdg: degrees from the tanker's heading. */
async function join(id, { rel, hdg = 0, ias = 350, tank = 3150, from = [0, 0, 1], hold = 45, limit = 330, fps = 60 }, trace) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, port = new Vector3(...portOf(id));
  const [tx, tz, th] = from, c = Math.cos(th), s = Math.sin(th), alt = tank + rel[1];
  const t = createTankerFlight({ world, runways, box, start: { x: tx, z: tz, altitude: tank, heading: th } }), m = createFixedWingModel(spec, {});
  m.reset({ x: tx + rel[0] * c - rel[2] * s, z: tz + rel[0] * s + rel[2] * c, altitude: alt, heading: th + hdg * Math.PI / 180, speed: tasFromCas(ias * KT, alt) }, world, { gearDown: false, flapIndex: 0, approach: false });
  const frame = createFrame(), boom = createBoom({ pivot, reach }), way = createApproach(boom.contact), pilot = createAssistPilot(spec), hull = createHull(rig.hull, spec);
  const p = new Vector3(), q = new Vector3(), v = new Vector3(), out = {}, to = { position: new Vector3(), velocity: new Vector3(), acceleration: frame.acceleration };
  const r = { contact: null, held: 0, lost: 0, clear: Infinity, g: 0, off: 0, away: null, time: 0, turned: false };
  let air = false, dt = 1 / fps;
  boom.lower(true); pilot.engage(m.throttle);
  while (r.time < limit) {
    r.time += dt; t.step(dt); frame.update(t, dt);
    p.copy(port).applyQuaternion(m.quaternion).add(m.position); frame.local(p, q); frame.relative(q, m.velocity, v);
    way.update(dt, q, v, boom);
    const was = boom.stage; boom.step(dt, q, v);
    if (was === 'contact' && boom.stage === 'clear') { if (boom.reason !== 'full') r.lost++; }
    if (boom.stage === 'contact') { r.contact ??= r.time; r.held += dt; r.turned ||= Math.abs(t.model.roll) > 20; if (boom.held > 5) r.off = Math.max(r.off, q.distanceTo(boom.contact)); if (r.held > hold) { boom.allow(false); boom.disconnect('full'); way.leave(); } }
    assert.equal(hull.test(frame, m, boom, dt), null, `${id}: touched the tanker at ${q.toArray().map((x) => x.toFixed(1))}`);
    r.clear = Math.min(r.clear, hull.clear);
    frame.world(way.point, to.position); frame.pointVelocity(way.point, to.velocity); to.close = way.close; to.brake = way.brake; to.tight = way.tight;
    pilot.step(dt, m, p, to, out);
    for (const k of ['pitch', 'roll', 'yaw']) assert.ok(out[k] >= -1 && out[k] <= 1);
    assert.ok(out.throttle >= 0 && out.throttle <= 1);
    if (out.airbrake !== air) { air = out.airbrake; m.command(air ? 'speedbrakeHold' : 'speedbrakeRelease'); }
    m.step(dt, out, world); r.g = Math.max(r.g, Math.abs(m.gForce));
    assert.ok(!m.crashed, `${id}: ${m.crashReason}`);
    if (trace && Math.round(r.time * fps) % (fps * 5) === 0) console.log(r.time.toFixed(0), way.stage, boom.stage, q.toArray().map((x) => x.toFixed(1)).join(' '), 'v', v.toArray().map((x) => x.toFixed(1)).join(' '), 'kt', (m.ias / KT).toFixed(0), 'lever', out.throttle.toFixed(2), 'bank', m.roll.toFixed(0), '/', t.model.roll.toFixed(0));
    if (way.done) { r.away = r.time; r.behind = q.z - boom.contact.z; break; }
  }
  return r;
}

const STARTS = [
  { rel: [0, -150, 5000] }, { rel: [0, -150, 5000], ias: 620 }, { rel: [0, -150, 5000], ias: 200 }, { rel: [2000, -150, 6000], tank: 7000 },
  { rel: [-3000, -2600, 4000], ias: 300 }, { rel: [0, 0, 5000], hdg: 180, ias: 400 }, { rel: [1500, 0, -3000], ias: 300 }, { rel: [0, 0, -6000], hdg: 180 },
  { rel: [5000, 900, 0], hdg: -90, ias: 400 }, { rel: [300, 0, 500], ias: 310 }, { rel: [0, 0, -400], ias: 310 }, { rel: [0, 500, 5000], tank: 8500, ias: 280 },
  { rel: [0, 120, 200], ias: 330 }, { rel: [0, -150, 5000], from: [0, -20000, 0], hold: 80 },
];
const only = process.argv.includes('--trace') ? process.argv[process.argv.indexOf('--trace') + 1].split(':') : null;
let n = 0, slowest = 0, turned = 0;
for (const id of ['f16', 'f22', 'f35', 'kaan', 'f4']) for (const [i, start] of STARTS.entries()) {
  if (only && (only[0] !== id || +only[1] !== i)) continue;
  const r = await join(id, start, !!only), name = `${id} start ${i} ${JSON.stringify(start)}`;
  assert.ok(r.contact, `${name}: never connected`);
  assert.ok(r.contact < (Math.abs(start.hdg ?? 0) === 180 && start.rel[2] > 0 ? 280 : 170), `${name}: connected after ${r.contact.toFixed(0)} s`);
  assert.equal(r.lost, 0, `${name}: lost the boom`);
  assert.ok(r.off < 1.5, `${name}: ${r.off.toFixed(2)} m from the middle`);
  assert.ok(r.clear > 2.4, `${name}: ${r.clear.toFixed(1)} m from the hull`);
  assert.ok(r.g < 4.6, `${name}: ${r.g.toFixed(1)} g`);
  assert.ok(r.away && r.behind > 55, `${name}: did not back away`);
  n++; slowest = Math.max(slowest, r.contact); turned += r.turned;
  if (id === 'f16') console.log(`f16 ${JSON.stringify(start)}: contact ${r.contact.toFixed(0)} s, ${r.off.toFixed(2)} m off, ${r.clear.toFixed(1)} m clear, ${r.g.toFixed(1)} g${r.turned ? ', in a turn' : ''}`);
}
// By hand with the formation support: a player with a keyboard who looks at the cues three times a second and presses a
// key as long as one is more than a little off. The lever keys move it by 0.4 a second (input.js).
async function byHand(id, start, seed) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, port = new Vector3(...portOf(id)), tank = 4000;
  const t = createTankerFlight({ world, runways, box, start: { x: 0, z: 0, altitude: tank, heading: 1 } }), m = createFixedWingModel(spec, {});
  const frame = createFrame(), boom = createBoom({ pivot, reach }), pilot = createAssistPilot(spec), hull = createHull(rig.hull, spec), hold = createFormation(boom.contact);
  frame.update(t, 0);
  const p = new Vector3(...start).add(boom.contact), q = new Vector3(), v = new Vector3(), out = { throttle: 0.3 }, to = { position: new Vector3(), velocity: new Vector3(), acceleration: frame.acceleration };
  frame.world(p, p);
  m.reset({ x: p.x, z: p.z, altitude: p.y, heading: 1, speed: tasFromCas(316 * KT, p.y) }, world, { gearDown: false, flapIndex: 0, approach: false });
  let air = false, look = 0, held = 0, lost = 0, first = 0, time = 0, touches = 0; const keys = { x: 0, y: 0, z: 0 }, stick = { pitch: 0, roll: 0, yaw: 0 };
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  boom.easy = true; boom.lower(true); for (let i = 0; i < 700; i++) boom.step(DT, null, v);
  for (; time < 200 && held < 60; time += DT) {
    t.step(DT); frame.update(t, DT);
    p.copy(port).applyQuaternion(m.quaternion).add(m.position); frame.local(p, q); frame.relative(q, m.velocity, v);
    const was = boom.stage; boom.step(DT, q, v);
    if (boom.stage === 'contact') { first ||= time; held += DT; } else if (was === 'contact') lost++;
    const hit = hull.test(frame, m, boom, DT);
    assert.ok(!hit || hit === 'boom', `${id} by hand: hit the tanker`);
    if (hit) { touches++; if (!boom.disconnect('touch')) boom.shove(); }
    if ((look -= DT) <= 0) {
      look = 0.25 + rnd() * 0.2;
      const c = boom.contact, me = hold.on ? hold.place : q, d = { right: c.x - me.x, up: c.y - me.y, forward: me.z - c.z }, close = Math.abs(d.right) + Math.abs(d.up) < 4, off = (x, r) => (Math.abs(x) > r ? Math.sign(x) : 0);
      keys.x = off(d.right, 0.7); keys.y = off(d.up, 0.7); keys.z = close ? off(d.forward, 0.8) : d.forward < 12 ? -1 : 0;
    }
    stick.roll += (keys.x - stick.roll) * Math.min(1, DT * 6); stick.pitch += (keys.y - stick.pitch) * Math.min(1, DT * 6);
    if (!hold.on) { assert.ok(hold.ready(q, v), 'taken hold of'); pilot.engage(0.3); hold.take(q, v); }
    assert.ok(hold.step(DT, stick, keys.z * 0.4 * DT, q, frame, to));
    pilot.step(DT, m, p, to, out);
    if (out.airbrake !== air) { air = out.airbrake; m.command(air ? 'speedbrakeHold' : 'speedbrakeRelease'); }
    m.step(DT, out, world);
  }
  return { first, held, lost, time, touches };
}
const DT = 1 / 60;
if (!only) for (const id of ['f16', 'f22', 'f35', 'kaan', 'f4']) for (const [i, start] of [[0, -4, 40], [9, -8, 35], [-35, -40, 140]].entries()) {
  const r = await byHand(id, start, 7 + i);
  assert.ok(r.first && r.held >= 60 && r.lost <= 2 && r.touches < 30, `${id} by hand ${start}: ${JSON.stringify(r)}`);
  if (id === 'f16') console.log(`f16 by hand from ${start}: contact ${r.first.toFixed(0)} s, held 60 s by ${r.time.toFixed(0)} s, ${r.lost} lost`);
}
// low frame rates fly as well
if (!only) for (const fps of [20, 30, 144]) { const r = await join('f16', { rel: [0, -150, 3000], fps }); assert.ok(r.contact && !r.lost && r.away, `${fps} fps`); }
assert.ok(only || turned >= 4, 'some of it happened in the tanker\'s turns');
console.log(`refuel-join ok (${n} joins, slowest ${slowest.toFixed(0)} s)`);
void Quaternion;
