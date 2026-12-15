// The local map, never a guest message, places the room's starting lineup.
import assert from 'node:assert/strict';
import { seatSpawn, nearSpawn } from '../src/online/spawns.js';
import { CAP, FLAGS, frame } from '../src/online/protocol.js';

const runway = { id: 'TR-LTAC-03R', name: 'Ankara', x: 335055, z: 293021, heading: 0.72 };
const air = { ...runway, altitude: 2300, airborne: true, id: 'TR-AIR-ANK' };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (const base of [runway, air]) {
  const spawns = [];
  for (let i = 0; i < CAP.free; i++) {
    const p = seatSpawn(base, { setup: { mode: 'free', map: 'tr' }, id: i });
    spawns.push(p);
    if (i === 0) assert.deepEqual(p, base);
    if (!base.altitude) {
      assert.equal(p.altitude, undefined);
      assert.ok(Math.abs((p.x - base.x) * Math.cos(p.heading) + (p.z - base.z) * Math.sin(p.heading)) < 0.001);
    }
    for (let j = 0; j < i; j++) assert.ok(dist(p, spawns[j]) > 63);
  }
  const [a, b] = [0, 1].map((id) => seatSpawn(base, { setup: { mode: 'tag', map: 'tr' }, id }));
  assert.ok(dist(a, b) > 1100 && Math.abs(b.heading - a.heading - Math.PI) < 0.001);
  assert.ok(a.altitude === b.altitude && a.altitude >= 2700 && a.airborne && b.airborne);
}
const latest = { ...frame(), agl: 1200, y: 2200, vz: -212 };
for (const start of [{ ...air, final: true }, { ...air, id: 'AIR-SFO-FINAL' }]) {
  const second = seatSpawn(start, { setup: { mode: 'free' }, id: 1 });
  assert.ok(Math.abs(dist(second, start) - 1650) < .01 && second.altitude > start.altitude);
  assert.ok(Math.abs((second.x - start.x) * Math.cos(start.heading) + (second.z - start.z) * Math.sin(start.heading)) < .01);
}
const peer = (mods) => ({ latest: { ...latest, ...mods }, received: 200 });
assert.deepEqual(nearSpawn(peer(), 210, 'ist'), { x: 36, z: 145, heading: 0, altitude: 2218, airborne: true });
assert.equal(nearSpawn(peer(), 1100, 'ist'), null);
assert.equal(nearSpawn(peer(), 210, 'ist', { getHeight: () => 2400 }), null);
for (const flags of [FLAGS.paused, FLAGS.crashed, FLAGS.ground]) assert.equal(nearSpawn(peer({ flags }), 210, 'ist'), null);
for (const bad of [{ x: 78000 }, { z: -80000 }, { agl: 100 }, { y: NaN }, { y: 18000 }, { x: NaN }]) {
  assert.equal(nearSpawn(peer(bad), 210, 'ist'), null);
}
assert.ok(nearSpawn(peer({ x: 400000, z: -380000 }), 210, 'tr'));
console.log('PASS private runway and aerial starts, tag symmetry, guarded opt-in regroup');
