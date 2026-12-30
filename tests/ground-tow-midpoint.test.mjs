import assert from 'node:assert/strict';
import { towOptions } from '../src/ground/tow-path.js';
import { atStand } from '../src/ground/stands.js';
import { worldApron } from '../src/ground/world-apron.js';
import { clearTowPath } from '../src/ground/guidance.js';
import jet from '../src/aircraft/a350/spec.js';

// The taxi axis at EGLL 417, in metres from the lead-in stop.
// © OpenStreetMap contributors / OpenMapTiles, ODbL 1.0. See NOTICE.
const stop = { x: 0, z: 0, h: 293.509, nose: 25.91 };
const paths = [[{ x: 25.73, z: 181.89 }, { x: 154.25, z: -116.95 }]];
const gate = { ...atStand(stop, -stop.nose), headingDeg: stop.h, heading: stop.h * Math.PI / 180, id: '417' };
const apt = worldApron({ gate, x: 0, z: 0, radius: 1200, taxiPaths: () => paths }, {}, null, jet);
const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => false };
const options = towOptions(stop, jet, paths);
const clear = options.filter(path => clearTowPath(apt, world, jet, path));
assert.ok(clear.length >= 2, 'find an arc with all gear on the marked pavement in either direction');
assert.ok(clear.some(path => Math.cos(path.exit.h * Math.PI / 180) > .90));
assert.ok(clear.some(path => Math.cos(path.exit.h * Math.PI / 180) < -.90));
assert.ok(clear.length < options.length, 'keep rejecting turns with wheels beyond either edge');
for (const path of clear) {
  assert.ok(path.offset < 1 && path.length < 105 && path.length > 95);
  const mid = path.points[Math.floor(path.points.length / 2)];
  const water = (x,z) => Math.hypot(x - mid.x, z - mid.z) < .5;
  assert.ok(!clearTowPath(apt, { ...world, isWater: water }, jet, path));
  assert.ok(!clearTowPath(apt, { ...world, hitTest: () => true }, jet, path));
}
console.log('PASS EGLL stand 417 pushback clears both pavement edges while retaining water and obstacle checks');
