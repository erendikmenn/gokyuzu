// The tanker flies like an aircraft: 310 kt on its own track with announced 25° turns, then home: approach, landing, taxi
// and stand on every field, with the real flight model all the way (src/refuel/tanker-flight.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTankerFlight } from '../src/refuel/tanker-flight.js';
import { NOTICE, placeTanker } from '../src/refuel/track.js';
import { chooseBase } from '../src/refuel/bases.js';
import spec, { CG_Z, REFUEL_IAS } from '../src/refuel/kc135-spec.js';
import { GROUND_Y, loadTanker } from '../src/refuel/kc135-rig.js';

const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const KT = 0.514444, DT = 1 / 60;
const MAP = Object.fromEntries(['sf', 'ist', 'tr'].map((m) => [m, { runways: read(`data/${m}/runways.json`), box: read(`data/${m}/region.json`).local }]));

function begin(map, x, z, track, altitude = 3500, height = null) {
  const { runways, box } = MAP[map], base = chooseBase(runways, x, z);
  const world = { getGroundHeight: height || (() => base.ref.elevation - 3), isWater: () => false };
  const s = placeTanker({ x, z, track, lead: 6000 }, box);
  return createTankerFlight({ world, runways, box, start: { x: s.x, z: s.z, altitude, heading: s.heading } });
}

// ---- the flight data stand on the drawn aircraft's wheels
{
  const rig = await loadTanker(null);
  for (const [i, name] of ['gear_nose', 'gear_main_L', 'gear_main_R'].entries()) {
    const c = spec.contacts[i].position, g = rig.root.getObjectByName(name);
    assert.ok(Math.abs(c.y - GROUND_Y) < 0.01);
    if (g) assert.ok(Math.abs(g.position.x - c.x) < 0.3 && Math.abs(g.position.z - (c.z + CG_Z)) < 0.8, `${name} at ${g.position.z}`);
  }
}

// ---- on the track: ten minutes at one speed and height, every turn announced and gentle
for (const [map, x, z, h] of [['sf', 0, -10000, 0], ['sf', 20000, 10000, 2], ['ist', 15000, 0, 1], ['tr', 5000, 5000, 1]]) {
  const t = begin(map, x, z, h), { box } = MAP[map];
  let bank = 0, slow = Infinity, fast = 0, off = 0, out = 0, notice = null, turns = 0, straight = 0, before = 0;
  while (t.time < 600) {
    t.step(DT);
    const m = t.model;
    bank = Math.max(bank, Math.abs(m.roll)); slow = Math.min(slow, m.ias); fast = Math.max(fast, m.ias); off = Math.max(off, Math.abs(m.position.y - 3500));
    out = Math.max(out, box.minX - m.position.x, m.position.x - box.maxX, box.minZ - m.position.z, m.position.z - box.maxZ);
    if (t.turn && notice === null) { notice = t.time; turns++; }
    if (!t.turn) notice = null;
    if (Math.abs(m.roll) > 3) { assert.ok(t.turn && t.time - notice > NOTICE - 0.5, 'no turn without notice'); before = t.time; }
    straight = Math.max(straight, t.time - before);
  }
  assert.ok(slow > REFUEL_IAS - 2 * KT && fast < REFUEL_IAS + 2 * KT, `${map}: ${(slow / KT).toFixed(1)}-${(fast / KT).toFixed(1)} kt`);
  assert.ok(bank < 25.6 && off < 15, `${map}: bank ${bank.toFixed(1)}, height ±${off.toFixed(0)} m`);
  assert.ok(out < 7000, `${map}: ${out.toFixed(0)} m outside the map`);
  assert.ok(straight > 80, `${map}: longest straight leg ${straight.toFixed(0)} s`);
  console.log(`${map}: ${(slow / KT).toFixed(1)}-${(fast / KT).toFixed(1)} kt, bank ${bank.toFixed(1)}°, ${turns} turns, longest leg ${straight.toFixed(0)} s, ${Math.max(0, out).toFixed(0)} m outside`);
}

// ---- high ground ahead: it climbs over it in time
{
  const ridge = (x, z) => (Math.hypot(x - 40000, z) < 9000 ? 3300 : 0);
  const t = begin('tr', 0, 0, Math.PI / 2, 3000, ridge);
  let least = Infinity;
  while (t.time < 420) { t.step(DT); least = Math.min(least, t.position.y - ridge(t.position.x, t.position.z)); }
  assert.ok(least > 500, `clears the ridge by ${least.toFixed(0)} m`);
}

// ---- home: every field, from different places and directions
const cost = [];
for (const [map, x, z, h] of [['sf', 0, -10000, 0], ['sf', 15000, -20000, 2], ['ist', -10000, 5000, 1.6], ['ist', 20000, -20000, 4],
  ['tr', -140000, 270000, 0.5], ['tr', -200000, 300000, 3], ['tr', 330000, 60000, 3], ['tr', 360000, 110000, 5]]) {
  const t = begin(map, x, z, h), m = t.model;
  while (t.time < 120) t.step(DT);
  t.release();
  let phase = '', at = t.time, sink = 0, stray = 0, jump = 0, p = t.position.clone(), turned = 0, off = 0, flaps = 0, gear = 0, n = 0;
  const t0 = performance.now();
  while (t.phase !== 'parked' && t.time < 3000) {
    const v = m.verticalSpeed, gs = m.groundSpeed;
    t.step(DT); n++;
    assert.ok(!m.crashed, `${map} ${t.base.icao}: ${m.crashReason}`);
    jump = Math.max(jump, t.position.distanceTo(p) - Math.max(gs, m.groundSpeed, 0.1) * DT * 1.05 - 0.02); p.copy(t.position);
    if (t.phase !== phase) {
      if (t.phase === 'landing') { sink = -v; const q = t.base.local(t.position.x, t.position.z); off = Math.abs(q.o); assert.ok(m.sys.gear > 0.99); flaps = m.sys.flapIndex; }
      if (t.phase === 'taxi') { const q = t.base.local(t.position.x, t.position.z); assert.ok(Math.abs(q.o) < 3 && Math.abs(q.s) < t.base.ref.length / 2); }
      if (phase === 'track') at = t.time;
      phase = t.phase;
    }
    if (m.sys.gear > 0.02 && !gear) { gear = m.ias; assert.ok(gear < 235 * KT, `gear out at ${(gear / KT).toFixed(0)} kt`); }
    if (t.phase === 'taxi') {
      // the main wheels stay on the taxi line
      const a = m.heading * Math.PI / 180, k = t.taxi.index, L = t.taxi.line, mz = spec.contacts[1].position.z;
      const wx = t.position.x - Math.sin(a) * mz, wz = t.position.z + Math.cos(a) * mz, i = Math.max(1, Math.min(L.n - 1, k));
      const dx = L.x[i] - L.x[i - 1], dz = L.z[i] - L.z[i - 1];
      stray = Math.max(stray, Math.abs((wx - L.x[i]) * dz - (wz - L.z[i]) * dx) / Math.hypot(dx, dz));
      turned = Math.max(turned, m.groundSpeed);
    }
  }
  const name = `${map} → ${t.base.icao} ${t.end?.ident}`;
  assert.equal(t.phase, 'parked', `${name}: still ${t.phase} after ${t.time.toFixed(0)} s`);
  assert.ok(sink > 0.05 && sink < 2, `${name}: touched down at ${sink.toFixed(2)} m/s`);
  assert.ok(off < 4 && flaps >= 3, `${name}: ${off.toFixed(1)} m off the centreline, flaps ${flaps}`);
  assert.ok(stray < 2, `${name}: main wheels ${stray.toFixed(2)} m off the taxi line`);
  assert.ok(turned < 13, `${name}: taxies at ${turned.toFixed(1)} m/s`);
  assert.ok(jump < 0.05, `${name}: jumped ${jump.toFixed(2)} m in a frame`);
  assert.ok(Math.hypot(t.stand.x - t.position.x, t.stand.z - t.position.z) < 1, `${name}: on the stand`);
  assert.ok(Math.abs(m.position.y - (t.base.level(t.position.x, t.position.z) - GROUND_Y)) < 0.25, `${name}: on its wheels`);
  cost.push((performance.now() - t0) / n * 1000);
  // engines run down and it stays there
  const q = t.position.clone();
  for (let i = 0; i < 60 * 30; i++) t.step(DT);
  assert.equal(t.fan, 0); assert.ok(q.distanceTo(t.position) < 0.05);
  console.log(`${name}: parked after ${((t.parkedAt - at) / 60).toFixed(1)} min, sink ${sink.toFixed(2)} m/s, gear at ${(gear / KT).toFixed(0)} kt, wheels ${stray.toFixed(2)} m off the line`);
}

// ---- an approach that does not work out is flown again, not forced; and it can be called back on the way
{
  const t = begin('ist', -10000, 5000, 1.6), m = t.model;
  t.release();
  while (t.phase !== 'approach' || m.position.y > 330) t.step(DT);
  m._pos.y += 150; m._prevPos.y += 150;
  let around = false;
  while (t.phase !== 'parked' && t.time < 4500) { t.step(DT); around ||= t.phase === 'leaving' && t.time > 60 && m.sys.gear < 0.5; assert.ok(!m.crashed, m.crashReason); }
  console.log(`thrown 150 m high on final: ${around ? 'went around' : 'recovered'} and parked`);
  assert.equal(t.phase, 'parked');
  const b = begin('ist', -10000, 5000, 1.6);
  b.release();
  while (b.phase !== 'return') b.step(DT);
  for (let i = 0; i < 60 * 60; i++) b.step(DT);
  assert.ok(b.recall());
  for (let i = 0; i < 60 * 150; i++) b.step(DT);
  assert.equal(b.phase, 'track');
  assert.ok(Math.abs(b.ias - REFUEL_IAS) < 2 * KT && Math.abs(b.position.y - 3500) < 20 && b.model.sys.flapIndex === 0, 'back on the track');
}

// ---- its own exact clock: whatever the frame times, the same path
{
  const a = begin('ist', 15000, 0, 1), b = begin('ist', 15000, 0, 1);
  let seed = 7, ta = 0, worst = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    const dt = 0.004 + rnd() * 0.03; a.step(dt); ta += dt;
    while (b.time + 1 / 240 <= ta) b.step(1 / 240);
    const rest = ta - b.time, w = b.velocity;
    if (i < 10) continue;             // (there is nothing to interpolate from before the first sub-step)
    worst = Math.max(worst, Math.hypot(a.position.x - b.position.x - w.x * rest, a.position.y - b.position.y - w.y * rest, a.position.z - b.position.z - w.z * rest));
  }
  assert.ok(worst < 0.02, `uneven frames move it ${worst.toFixed(4)} m off`);
  console.log(`uneven frames: ${(worst * 1000).toFixed(2)} mm off the even ones`);
}
cost.sort((a, b) => a - b);
console.log(`refuel-tanker ok (${cost[cost.length >> 1].toFixed(1)} µs per frame)`);
