// Where the active leg of a route starts (src/nav/route.js legFrom): at the point before it, or at the aircraft's own place when the leg was begun in
// mid-route. And two points on the same spot (src/nav/lnav.js). JS against WASM: rust/gokyuzu-parity, scenario route-midleg.
import assert from 'node:assert/strict';
import { createRoute } from '../src/nav/route.js';
import { createLnav } from '../src/nav/lnav.js';

const fresh = () => { const r = createRoute(); r.env = { groundAt: () => 4, bounds: null }; r.setPosition(0, 0, 0); return r; };
const from = (r) => { const a = r.legFrom(); return [a.x, a.z]; };
const ahead = (r, x, z, trk = 0) => createLnav().update(r, { x, z, vx: 130 * Math.sin(trk), vz: -130 * Math.cos(trk), alt: 900, hdg: trk, onGround: false, category: 'airliner', headingGain: 1.2, rollTime: 2 }, 0.05);

// a point added behind the aircraft to a route that is flown out: flown to (it was "done" in the first step before)
{ const r = fresh(); r.add(0, -3000); r.add(0, -6000); assert.deepEqual(from(r), [0, 0]);
  r.sequence(); assert.deepEqual(from(r), [0, -3000]); r.sequence(); assert.ok(r.finished);
  r.setPosition(0, -20000, 0); r.add(0, -8000); assert.deepEqual(from(r), [0, -20000]);
  const o = ahead(r, 0, -20000); assert.ok(o.valid && !r.finished); assert.equal(Math.round(o.dist), 12000); assert.equal(Math.round(o.brg), 180);
  // NAV engaged later: from there
  r.setPosition(500, -21000, 0); r.restartLeg(); assert.deepEqual(from(r), [500, -21000]);
  assert.deepEqual(r.legs().filter((l) => l.active).map((l) => [l.x0, l.z0, l.x1, l.z1]), [[500, -21000, 0, -8000]]);
  // a point put in front of it: flown first, from the same place; the next leg starts at that point again
  r.add(300, -15000, { index: r.active }); assert.deepEqual(from(r), [500, -21000]); r.sequence(); assert.deepEqual(from(r), [300, -15000]);
  r.setPosition(0, -14000, 0); r.restartLeg(); assert.deepEqual(from(r), [300, -15000], 'a leg between two points stays one'); }

// the TO point deleted: direct to the next one from the aircraft
{ const r = fresh(); r.add(0, -1000); const b = r.add(9000, -2000); r.add(0, -9000); r.sequence(); r.setPosition(50, -1500, 0); r.remove(b.id); assert.deepEqual(from(r), [50, -1500]);
  // a point far behind added or deleted: nothing changes for the leg being flown
  const p = r.add(1, 1, { index: 0 }); assert.deepEqual(from(r), [50, -1500]); r.remove(p.id); assert.deepEqual(from(r), [50, -1500]); assert.equal(r.activeWaypoint.z, -9000); }

// points already passed deleted, one after the other: the leg being flown stays where it is
{ const r = fresh(), a = r.add(0, -1000), b = r.add(0, -5000); r.add(5000, -5000); r.sequence(); r.sequence(); r.setPosition(900, -5100, 0);
  r.remove(b.id); assert.deepEqual(from(r), [0, -5000]); r.remove(a.id); assert.deepEqual([r.active, ...from(r)], [0, 0, -5000]); assert.equal(r.legs().length, 1); }

// every leg that is drawn has a start; the approach of a one-point route is still built along the leg into that point
{ const r = fresh(); for (let i = 1; i < 5; i++) r.add(i * 1000, -i * 3000); r.sequence(); r.sequence();
  assert.deepEqual(r.legs().map((l) => [l.index, l.x0, l.done, l.active]), [[1, 1000, true, false], [2, 2000, false, true], [3, 3000, false, false]]); assert.equal(r.clearance().length, 4); assert.equal(r.clearance()[0], -Infinity); }

// two points on the same spot: flown to the end, by a coarse aircraft that turns at its bank limit
for (const [cat, V, bank] of [['airliner', 130, 25], ['fighter', 200, 45]]) for (const gap of [0, 1]) {
  const r = fresh(); r.add(0, -8000); r.add(gap, -8000);
  const L = createLnav(), dt = 1 / 20; let x = 0, z = 0, trk = 0, t = 0;
  for (; t < 200 && !r.finished; t += dt) {
    const o = L.update(r, { x, z, vx: V * Math.sin(trk), vz: -V * Math.cos(trk), alt: 900, hdg: trk, onGround: false, category: cat, headingGain: 1.2, rollTime: 2 }, dt);
    if (!o.valid) break;
    const d = Math.atan2(Math.sin(o.trackCmd - trk), Math.cos(o.trackCmd - trk)), w = 9.81 * Math.tan(bank * Math.PI / 180) / V * dt;
    trk += Math.max(-w, Math.min(w, d)); x += V * Math.sin(trk) * dt; z -= V * Math.cos(trk) * dt;
  }
  assert.ok(r.finished && t < 8000 / V + 5, `${cat}, ${gap} m apart: ${t.toFixed(0)} s`);
}
// in a worker (?sim=worker): the page hears of the route when it changes, not every step after the first point (whose leg has no start of its own: NaN)
{ const { createSimWorker, routeData } = await import('../src/sim/worker-core.js'), { makeWorld } = await import('./sim-worker-world.mjs');
  const out = [], core = createSimWorker((m) => out.push(m), { loadSpec: (id) => import(`../src/aircraft/${id}/spec.js`).then((m) => m.default), loadWorld: async () => makeWorld('sf', 0) });
  let id = 0, active = 0, told = 0, steps = 0;
  const send = async (m) => { await core.onMessage({ id: ++id, ...m }); return out.at(-1); };
  await send({ t: 'init', world: {} }); await send({ t: 'create', aircraft: 'a320neo', contacts: [] });
  await send({ t: 'cmd', name: 'reset', args: [{ x: 0, z: 0, heading: 0, altitude: 1500, speed: 130 }] });
  const r = createRoute(); r.setPosition(0, 0, 0); r.add(0, -2500); r.add(0, -40000);
  await send({ t: 'route', data: routeData(r) }); await send({ t: 'cmd', name: 'setRoute', args: [true] }); await send({ t: 'cmd', name: 'autopilot', args: [] });
  while (steps < 200) {
    const m = await send({ t: 'step', dt: 1 / 60, input: { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 } });
    assert.notEqual(m.t, 'error', m.message);
    if (m.route) { active = m.route.active; told++; }
    if (active) steps++;
    assert.ok(id < 3000, 'the first point is reached');
  }
  assert.ok(told <= 3, `${told} route messages in ${id} steps`);
}
console.log('PASS a leg starts where it was begun, a deleted point behind changes nothing, two points on one spot are flown');
