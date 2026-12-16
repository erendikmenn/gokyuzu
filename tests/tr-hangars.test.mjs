import assert from 'node:assert/strict';
import { planHangars, roofBays, walls } from '../tools/geo/tr/hangars/plan.mjs';

const rectangle = {
  id: 'w1', kind: 'hangar', h: 14, door_edge: 0, anchor: [327, -775],
  poly: [[302, -790], [352, -790], [352, -760], [302, -760]],
};
const field = (...buildings) => ({ icao: 'LTAC', buildings });

// Wall IDs stay in the original order even when the winding is reversed.
const a = walls(rectangle);
const b = walls({ ...rectangle, poly: [...rectangle.poly].reverse() });
assert.equal(a[0].width, 50);
assert.deepEqual(a[0].point(25, 8, .3), [0, 8, -15.3]);
assert.deepEqual(a[0].point(25, 8, .3), b[2].point(25, 8, .3));
assert.deepEqual(a[0].project([327, -765]), [25, 25]);
assert.throws(() => walls({ ...rectangle, poly: [[0, 0], [1, 0], [2, 0]] }), /Degenerate/);

const other = { ...rectangle, id: 'w2', kind: 'service' };
const cargo = { ...rectangle, id: 'w3', kind: 'cargo', anchor: [327, -804],
  poly: rectangle.poly.map(([x, z]) => [x, z - 29]) };
const [shop, depot] = planHangars(field(rectangle, other, cargo));
assert.equal(shop.anchor, 'hangar_w1');
assert.equal(shop.front.clear, false);
assert.equal(shop.explicit, true);
assert.equal(depot.anchor, 'cargo_w3');
assert.equal(depot.front.clear, true);
assert.equal(depot.explicit, false);
assert.equal(planHangars(field(other)).length, 0);
assert.throws(() => planHangars({ ...field(rectangle), icao: 'XXXX' }), /Unsupported/);

// A concave roof with both a notch and a courtyard. Test the full panel
// width since its centreline alone could miss a corner of the opening.
const stepped = { ...rectangle, anchor: [30, 30],
  poly: [[0, 0], [62, 0], [62, 55], [43, 55], [43, 17], [20, 17], [20, 55], [0, 55]],
  holes: [[[8, 26], [15, 26], [15, 39], [8, 39]]],
};
const front = walls(stepped)[0];
const bays = roofBays(stepped, front);
assert.ok(bays.length >= 4);
for (const { x: u, half, start, end } of bays) {
  const x = front.point(u, 0, -start)[0] + stepped.anchor[0];
  assert.ok(x - half > 0 && x + half < 62);
  assert.ok(start > 0 && start < end && end < 55);
  if (x + half >= 20 && x - half <= 43) assert.ok(end < 17);
  if (x + half >= 8 && x - half <= 15) assert.ok(end < 26 || start > 39);
}
console.log('PASS civil hangar orientation, elevation, wall clearance, stepped roofs and courtyard bounds');
