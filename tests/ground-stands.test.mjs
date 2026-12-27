import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { atStand, createStandAllocator } from '../src/ground/stands.js';

const stand = (ref, x, extra) => ({ ref, x, z: 0, h: 0, cls: 'narrow', occ: false, jb: true, ...extra });
const field = (...stands) => ({ origin: [500, -400], stands });
const remote = stand('', -100, { cls: 'remote', jb: false });
const meta = field(remote, stand('A', 0), stand('A2', 20), stand('B', 100, { cls: 'wide' }), stand('C', 180, { cls: 'small' }));
const original = structuredClone(meta);
const a = createStandAllocator(meta);
const first = a.reserve(boeing, { from: { x: 500, z: -400 } });
assert.deepEqual(atStand(first, -first.nose), { x: 500, z: -386.15 });
const second = a.reserve({ ...airbus, span: 48 });
assert.equal(second.ref, 'B');
assert.equal(a.reserve({ ...airbus, span: 48 }), null);
const last = a.reserve(airbus);
assert.equal(last.ref, 'P1');
assert.equal(last.bridge, false);
assert.equal(createStandAllocator(meta).reserve(airbus, { from: atStand(last, -last.nose) }).ref, last.ref);
assert.equal(a.reserve(airbus), null, 'no squeezing into the alternate centre line');
assert.ok(a.release(first));
assert.equal(a.release(first), false);
assert.equal(a.reserve(airbus, { clear: (p) => p.ref !== 'A' }).ref, 'A2');
assert.deepEqual(meta, original);
assert.equal(createStandAllocator(meta).reserve({ ...boeing, span: 70 }), null);
assert.equal(createStandAllocator(meta).reserve({ ...airbus, contacts: [] }), null);
assert.equal(createStandAllocator(field(stand('A', 0))).reserve({ ...boeing, length: 51 }), null);

const crossing = field(stand('P', 0), stand('X', 0, { h: 90, occ: true, z: 69 }), remote);
assert.equal(createStandAllocator(crossing).reserve(airbus).ref, 'P');
assert.equal(createStandAllocator(crossing).reserve(airbus, { back: 45 }).cls, 'remote');
assert.equal(createStandAllocator(field(stand('P', 0), stand('X', 35, { occ: true }))).reserve(airbus), null);

const lane = createStandAllocator(field(stand('P', 0), stand('X', 41, { z: 55, occ: true })));
const lease = lane.reserve(airbus, { back: 55 });
assert.ok(lane.clearForTow(lease, airbus, lease, 52));
assert.ok(!lane.clearForTow(lease, airbus, { ...lease, h: 355 }, 52), 'five degrees can swing a wing into a neighbour');
lane.release(lease);
assert.ok(!lane.clearForTow(lease, airbus, lease, 52));

const file = new URL('../assets/sf/airports/ksfo.json', import.meta.url);
if (existsSync(file)) {
  const ksfo = JSON.parse(readFileSync(file));
  for (const spec of [airbus, boeing]) {
    const sfo = createStandAllocator(ksfo);
    for (const ref of ['A15', 'G6']) {
      const stop = sfo.reserve(spec, { back: 60, clear: (p) => p.ref === ref });
      assert.equal(stop?.cls, 'wide', ref);
      assert.ok(stop.bridge);
      const s = ksfo.stands.find((s) => s.ref === ref);
      assert.equal(s.occ, false);
      const mark = atStand(stop, stop.offset || 0);
      assert.ok(Math.abs(mark.x - s.x - ksfo.origin[0]) < 1e-6);
      assert.equal(stop.offset || 0, ref === 'G6' ? 12 : 0);
    }
    assert.equal(sfo.reserve(spec, { clear: (p) => p.ref === 'A12' }), null);
  }
}
console.log('PASS ground stands: fit, leases, swept clearance, remote fallback and KSFO stops');
