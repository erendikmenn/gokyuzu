// Refuelling with the contact in the middle of a storm (?hava=firtina): beside the tanker the clouds' air calms down (src/world-sf/clouds-air.js), so the
// boom holds and nobody is thrown into it. The virtual pilot flies the real model, the tanker keeps its track in still air; without the calm most of
// these joins lose the boom. The chain to the game is checked in the text: clouds.js asks airShare every frame with the tankers of runtime.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWeatherField } from '../src/flight/weather-field.js';
import { tasFromCas } from '../src/flight/fixedwing-atmosphere.js';
import { createTankerFlight } from '../src/refuel/tanker-flight.js';
import { createApproach, createFrame } from '../src/refuel/station.js';
import { createBoom } from '../src/refuel/boom.js';
import { createAssistPilot } from '../src/refuel/assist-pilot.js';
import { createHull } from '../src/refuel/hull.js';
import { loadTanker } from '../src/refuel/kc135-rig.js';
import { receiverFor } from '../src/refuel/receivers.js';
import { airShare } from '../src/world-sf/clouds-air.js';
import { clearPlaces } from '../src/world-sf/cloud-field.js';

// ---- how much of the air there is
const unit = (near, phase = 'track') => ({ near, flight: { phase } });
assert.equal(airShare(true, [], 1), 1);
assert.equal(airShare(true, [], null), 1);
assert.equal(airShare(false, [unit(50)], 1), 0, 'no clouds in the picture, none in the air');
const beside = airShare(true, [unit(9000), unit(800)], 1); assert.ok(beside > 0 && beside < 0.2);
assert.equal(airShare(true, [unit(1400)], 1), 1); assert.equal(airShare(true, [unit(1400)], beside), beside, 'it does not come and go at one distance'); assert.equal(airShare(true, [unit(1700)], beside), 1);
for (const phase of ['approach', 'landing', 'taxi', 'parked']) assert.equal(airShare(true, [unit(300, phase)], 1), 1, `a tanker with the phase ${phase} dries no runway`);
assert.equal(airShare(true, [unit(300, 'parked'), unit(300, 'leaving')], 1), beside);
const flight = readFileSync(new URL('../src/refuel/tanker-flight.js', import.meta.url), 'utf8'); for (const phase of ['track', 'leaving', 'return', 'approach', 'landing', 'taxi', 'parked']) assert.ok(flight.includes(`'${phase}'`), phase);
const clouds = readFileSync(new URL('../src/world-sf/clouds.js', import.meta.url), 'utf8'), runtime = readFileSync(new URL('../src/refuel/runtime.js', import.meta.url), 'utf8');
assert.ok(clouds.includes('airShare(shown, state.refuel ? state.refuel.fleet : [], share)') && clouds.includes('if (blow) blow(rays > 0);') && runtime.includes('get fleet() { return fleet; }') && runtime.includes('u.near = '));

// ---- through the core
const KT = 0.514444, read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const runways = read('data/ist/runways.json'), box = read('data/ist/region.json').local, keepClear = clearPlaces(runways.airports, []);
const world = { runways, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const rig = await loadTanker(null);
rig.setBoom({ pitch: 0.5, yaw: 0, extend: 0, stowed: 0 }); rig.root.updateMatrixWorld(true);
const pivot = rig.anchors.boomPivot.getWorldPosition(new Vector3()), reach = pivot.distanceTo(rig.anchors.boomTip.getWorldPosition(new Vector3()));
async function join(id, seed, tank, back, behind) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, port = new Vector3(...receiverFor(id).port), wx = { kind: 'firtina', seed, keepClear }, F = createWeatherField(wx), air = {};
  const c = F.field.cells(-6e4, -6e4, 6e4, 6e4).filter((q) => q.kind === 'storm' && Math.hypot(q.x, q.z) < 5e4).sort((a, b) => b.r - a.r)[0]; F.airAt(c.x, 100, c.z, 0, air);
  const x = c.air.upX, z = c.air.upZ + back, alt = tank - 150, t = createTankerFlight({ world, runways, box, start: { x, z, altitude: tank, heading: 0 } }), m = createFixedWingModel(spec, {});
  m.setWeather({ clouds: wx }); m.reset({ x, z: z + behind, altitude: alt, heading: 0, speed: tasFromCas(350 * KT, alt) }, world, { gearDown: false, flapIndex: 0, approach: false });
  const frame = createFrame(), boom = createBoom({ pivot, reach }), way = createApproach(boom.contact), pilot = createAssistPilot(spec), hull = createHull(rig.hull, spec), dt = 1 / 60;
  const p = new Vector3(), q = new Vector3(), v = new Vector3(), out = {}, to = { position: new Vector3(), velocity: new Vector3(), acceleration: frame.acceleration }, r = { contact: 0, held: 0, lost: 0, shake: 0, away: false };
  let share = 1, brake = false; boom.lower(true); pilot.engage(m.throttle);
  for (let time = 0; time < 360 && !r.away; time += dt) {
    t.step(dt); frame.update(t, dt);
    const now = airShare(true, [{ near: frame.position.distanceTo(m.position), flight: t }], share); if (now !== share) { share = now; m.setWeather({ clouds: { ...wx, share } }); }
    p.copy(port).applyQuaternion(m.quaternion).add(m.position); frame.local(p, q); frame.relative(q, m.velocity, v); way.update(dt, q, v, boom);
    const was = boom.stage; boom.step(dt, q, v); if (was === 'contact' && boom.stage === 'clear' && boom.reason !== 'full') r.lost++;
    if (boom.stage === 'contact') { r.contact ||= time; r.held += dt; r.shake = Math.max(r.shake, F.airAt(m.position.x, m.position.y, m.position.z, 0, air).shake); if (r.held > 80) { boom.allow(false); boom.disconnect('full'); way.leave(); } }
    assert.equal(hull.test(frame, m, boom, dt), null, `${id} storm ${seed}: touched the tanker after ${time.toFixed(0)} s`);
    frame.world(way.point, to.position); frame.pointVelocity(way.point, to.velocity); to.close = way.close; to.brake = way.brake; to.tight = way.tight; pilot.step(dt, m, p, to, out);
    if (out.airbrake !== brake) { brake = out.airbrake; m.command(brake ? 'speedbrakeHold' : 'speedbrakeRelease'); }
    m.step(dt, out, world); assert.ok(!m.crashed, `${id} storm ${seed}: ${m.crashReason}`); r.away = way.done;
  }
  return r;
}
let n = 0, rough = 0;
for (const id of ['f16', 'f22', 'kaan']) for (const seed of [2, 3, 13]) for (const [tank, back, behind] of [[4500, 31000, 5000], [6500, 27000, 3000]]) {
  const r = await join(id, seed, tank, back, behind);
  assert.ok(r.contact && r.away && r.held > 80, `${id} storm ${seed} at ${tank} m: ${JSON.stringify(r)}`); assert.equal(r.lost, 0, `${id} storm ${seed} at ${tank} m: lost the boom`);
  n++; if (r.shake > 3) rough++;
}
assert.ok(n === 18 && rough === 18, `${rough} of ${n} contacts are in a storm's core`);
console.log(`PASS weather refuel: ${n} joins through storms, ${rough} with the contact in the core, no boom lost`);
