// The turquoise box of a landing mission lies on the runway it marks. It was drawn level at one height: over a runway that falls it hung in the air
// (35R at İstanbul Havalimanı 2.3 to 4.7 m, so the box looks 45 to 90 m nearer than it is), under one that rises its far part was not to be seen.
//   node tests/touchdown-box.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { createMarkers } from '../src/world-sf/markers.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { touchdownBox, LANDING_BANDS } from '../src/missions/landing-score.js';

const added = [], mk = createMarkers({ add: (o) => added.push(o), remove() {} }), v = new Vector3();
const near = (a, b) => Math.abs(a - b) < 0.02;
/** Heights of the drawn box over the ground, and how far its corners lie from the zone they mark. */
function drawn(e, category, ground) {
  const b = touchdownBox(e, category, ground); mk.setRunwayBox(b);
  const box = added[0].children.find((o) => o.isMesh && o.visible); box.updateMatrixWorld(true);
  let lo = Infinity, hi = -Infinity, off = 0;
  for (let k = 0; k <= 20; k++) for (const side of [-1, 1]) {
    v.set(side, 0, k / 20).applyMatrix4(box.matrixWorld); const h = v.y - ground(v.x, v.z), s = (v.x - e.x) * e.dx + (v.z - e.z) * e.dz, across = Math.abs((v.x - e.x) * e.dz - (v.z - e.z) * e.dx);
    lo = Math.min(lo, h); hi = Math.max(hi, h); off = Math.max(off, Math.abs(s - (b.from + (b.to - b.from) * k / 20)), Math.abs(across - e.width * 0.46));
  }
  return { lo, hi, off };
}
let n = 0, sloped = 0;
for (const map of ['sf', 'ist', 'tr']) for (const e of runwayEnds(JSON.parse(readFileSync(new URL(`../data/${map}/runways.json`, import.meta.url))))) {
  const ground = (x, z) => e.elevation + e.slope * ((x - e.x) * e.dx + (z - e.z) * e.dz);
  for (const category of ['airliner', 'fighter']) {
    const d = drawn(e, category, ground); n++; if (Math.abs(e.slope) > 0.004) sloped++;
    assert.ok(near(d.lo, 0.3) && near(d.hi, 0.3), `${map} ${e.name} (${category}), ${(e.slope * 100).toFixed(2)} %: ${d.lo.toFixed(2)} to ${d.hi.toFixed(2)} m over the runway`);
    assert.ok(d.off < 0.05, `${map} ${e.name} (${category}): the box lies ${d.off.toFixed(2)} m beside the zone`);
  }
}
assert.ok(sloped > 50, `${sloped} sloped ends`);
// ground a metre higher between the ends than their straight line: the box is lifted over it
{ const e = { x: 0, z: 0, dx: 0, dz: -1, course: 0, elevation: 10, slope: 0.005, width: 45 }, [a, b] = LANDING_BANDS.airliner.tdzIdeal, ground = (x, z) => 10 - 0.005 * z + Math.max(0, 1 - Math.abs(-z - (a + b) / 2) / 400);
  assert.ok(drawn(e, 'airliner', ground).lo > 0.29, 'the box lies under a rise of the runway'); }
mk.dispose();
console.log(`PASS the touchdown box lies 0.3 m over the runway: ${n} of 3 maps' runway ends and categories, ${sloped} of them on a slope`);
