// The flown path and the map share a curve. A fixed sample never sequences
// early, but the guidance already sees the tangent ahead of that sample.
import assert from 'node:assert/strict';
import { createRoute } from '../src/nav/route.js';
import { createLnav } from '../src/nav/lnav.js';

const route = createRoute(), nav = createLnav();
route.setPosition(0, 0, 0);
for (const [x, z] of [[0, -1000], [100, -2000], [300, -3000], [600, -4000]]) {
  Object.assign(route.add(x, z, { alt: 1200 }), { fixedAlt: true, fixedSpd: true });
}
const state = { x: 0, z: 0, vx: 0, vz: -150, alt: 1200, hdg: 0, headingGain: 2, category: 'airliner' };
let last;
for (let d = 0; d < 1800; d += 2) {
  const out = nav.update(route, { ...state, z: -d, x: Math.max(0, d - 1000) / 10 }, 1 / 60);
  assert.equal(route.active, d < 1000 ? 0 : 1);
  assert.ok(out.trackCmd > 0 && out.trackCmd < .4);
  if (last != null) assert.ok(Math.abs(out.trackCmd - last) < .001);
  last = out.trackCmd;
}
console.log('PASS fixed vector samples keep a continuous heading and sequence at passage');
