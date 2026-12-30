// Check visible drawbar lengths and their physical pivots on turns and grades.
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { rad, serviceRoads, station } from '../src/ground/ramp-traffic.js';

// The cart eye is at the point of the A-frame in ramp-fleet, well ahead
// of the bumper. Equal path distances between centres do not constrain it.
const fleet = ['a350', 'a320neo', 'b737'];
const rear = [0, 1.16, 1.46], span = [0, .66, .36];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const stop = { x: -9425313.23, z: 6987865.55, h: 359.5 };
for (const id of fleet) {
  const roads = serviceRoads(stop, id);
  for (const nose of [stop, station(stop, 2.5, 1.79, -5.99), station(stop, -2.5, -1.79, 5.99)]) {
    const { train } = roads.approach({ ...nose, h: (nose.h + 360) % 360 });
    const turned = [false, false, false];
    const midway = train(.37).map(p => ({ ...p }));
    let previous = train(0), lastK = 0;
    for (let frame = 1; frame <= 1440; frame++) {
      const k = Math.min(frame, 1440 - frame) / 720;
      const cars = train(k);
      for (let i = 1; i <= 2; i++) {
        const lead = cars[i - 1], cart = cars[i];
        // Leave one micrometre for subtraction in world coordinates.
        const gap = distance(station(lead, -rear[i]), station(cart, 2.03));
        assert.ok(Math.abs(gap - span[i]) < 1e-6, id + ' drawbar ' + i + ' at ' + k + ': ' + gap);
        assert.ok(distance(lead, cart) > 3.6, 'cart folded into its leader');
        if (Math.cos((lead.h - cart.h) * rad) < .95) turned[i] = true;
      }
      for (const [i, q] of cars.entries()) {
        const p = previous[i], step = distance(p, q);
        const a = (q.h - p.h) * rad, turn = Math.atan2(Math.sin(a), Math.cos(a));
        const mid = p.h * rad + turn / 2;
        const along = (q.x - p.x) * Math.sin(mid) - (q.z - p.z) * Math.cos(mid);
        const direction = frame <= 720 ? 1 : -1;
        assert.ok(step < .105 && direction * along >= .9999 * step, 'skid, jump or wrong direction');
        assert.ok(Math.abs(turn) * 2.2 <= Math.tan(.55) * step + 1e-8, 'steering lock');
        assert.equal(step > 0, Math.min(k, lastK) < .78, 'car stopped early or moved under the belt');
      }
      previous = cars;
      lastK = k;
    }
    assert.ok(turned[1] && turned[2], 'independent articulation at both hitches');
    assert.deepEqual(train(.37), midway, 'resuming midway must reproduce the same pose');
    for (const [i, cart] of previous.entries()) {
      assert.ok(distance(cart, station(roads.bays.train, -3.85 * i)) < 1e-6);
      assert.ok(Math.cos((cart.h - roads.bays.train.h) * rad) > .999999);
    }
  }
}
console.log('PASS rigid baggage drawbars, forward and reverse at both stop limits');

// Use the actual instance transforms. As on the LTAC approach, each
// upright chassis gets a different elevation from the same inclined slab.
const origin = { x: 0, y: 0, z: 0, h: 163.83574824 };
const matrix = new Matrix4(), point = new Vector3();
for (const id of fleet) {
  const root = new Group(), gear = equipment(root, undefined, id);
  const boxes = root.getObjectByName('service-equipment');
  const roads = serviceRoads(origin, id), { train } = roads.approach(origin);
  for (const grade of [0, .06, -.06]) for (let frame = 0; frame <= 120; frame++) {
    const k = frame / 120;
    const cars = train(k).map(p => ({ ...p, y: 951.103 + grade * (p.z - p.x / 30) }));
    gear.begin();
    gear.train(cars, origin, roads.layout.hold, k);
    gear.finish();
    let guide = 2;
    for (let i = 1; i <= 2; i++) {
      boxes.getMatrixAt(i - 1, matrix);
      const eye = station(cars[i], 2.03), pin = station(cars[i - 1], -rear[i]);
      // The box embeds 6 mm in each fitting. The two pivot heights differ
      // by 5 cm. Allow for Float32 translations at 951 m elevation
      // (0.031 mm rounding) and within 64 m of the stand horizontally.
      const length = Math.hypot(span[i], .05), tip = .5 * length / (length + .012);
      assert.ok(Math.abs(point.setFromMatrixColumn(matrix, 2).length() - length - .012) < 1e-6);
      point.set(0, 0, tip).applyMatrix4(matrix);
      assert.ok(distance(point, eye) < .000004 && Math.abs(point.y - cars[i].y - .45) < .00004);
      point.set(0, 0, -tip).applyMatrix4(matrix);
      assert.ok(distance(point, pin) < .000004 && Math.abs(point.y - cars[i].y - .50) < .00004);

      // The guide seats 25 mm inside the 90 mm beam and reaches the socket.
      const lift = cars[i].y - cars[i - 1].y;
      if (Math.abs(lift) <= .02) continue;
      boxes.getMatrixAt(guide++, matrix);
      const sign = Math.sign(lift);
      point.set(0, -.5 * sign, 0).applyMatrix4(matrix);
      assert.ok(distance(point, pin) < .000004 && Math.abs(point.y - cars[i - 1].y - .475) < .00004);
      point.set(0, .5 * sign, 0).applyMatrix4(matrix);
      assert.ok(distance(point, pin) < .000004 && Math.abs(point.y - cars[i].y - .475) < .00004);
    }
  }
  gear.dispose();
}
console.log('PASS actual drawbar lengths and pivots on level and inclined pavement');
