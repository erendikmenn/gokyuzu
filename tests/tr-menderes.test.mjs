import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MAP } from '../src/maps/tr.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const points = [
  [-154420, 309900, 'Menderes'],
  [-164316, 329426, 'Gümüldür'],
  [-160969, 332205, 'Özdere Orta (Ortaköy)'],
  [-159014, 335421, 'Kalemlik'],
  [-157483, 335228, 'Çukuraltı'],
  [-154741, 335854, 'Özdere'],
  [-149515, 335132, 'Ahmetbeyli'],
];
for (const [x, z, title] of points) {
  assert.equal(MAP.regionName(x, z, false), title+' üzeri');
  assert.ok(MAP.labels.some(l => l.t === title && l.min), title+' needs a zoom-dependent chart label');
}
assert.equal(MAP.regionName(-166376, 330136, true), 'Ege Denizi üzeri');
assert.equal(MAP.regionName(-156724, 336516, true), 'Ege Denizi üzeri');
assert.equal(MAP.regionName(-157000, 290000, true), 'İzmir Körfezi üzeri');
assert.equal(MAP.regionName(-158800, 321000, true), 'Tahtalı Baraj Gölü üzeri');
console.log('PASS Menderes towns and Aegean harbours are distinct on the regional chart');

// The district is installed separately. Exercise the worker's actual quadtree
// and wet bits when its terrain is present, including the original LTBJ edge.
const index = new URL('../assets/tr/terrain/index.json', import.meta.url);
if (existsSync(index) && JSON.parse(readFileSync(index)).depthInsets) {
  const { fly, mirror } = loadRegionalTerrain();
  const west = [-166376, 330136], east = [-156724, 336516];
  for (const [x, z, title] of points) {
    const height = fly(x, z);
    assert.ok(height > .1 && height < 200, title);
    assert.equal(mirror.isWater(x, z), false, title);
    assert.ok(mirror.nodeAt(x, z).L >= 12, title);
  }
  for (const [x, z] of [west, east]) {
    assert.ok(Math.abs(fly(x, z)) < .03);
    assert.equal(mirror.isWater(x, z), true);
    assert.equal(mirror.nodeAt(x, z).L, 13);
  }
  const path = [[-151872, 306779], points[0], points[1], west, [-165741, 330506],
    points[2], points[3], points[4], east, points[5], points[6]];
  let samples = 0, last = fly(...path[0]);
  for (let k = 1; k < path.length; k++) {
    const [x, z] = path[k-1], [u, v] = path[k];
    const steps = Math.ceil(Math.hypot(u-x, v-z)/4);
    for (let j = 1; j <= steps; j++) {
      const a = x+(u-x)*j/steps, b = z+(v-z)*j/steps;
      const height = fly(a, b);
      assert.ok(Number.isFinite(height) && height >= -.1 && height < 560);
      assert.ok(Math.abs(height-last) < 5, 'abrupt terrain change at '+[a, b]);
      assert.ok(mirror.nodeAt(a, b).L >= 10, 'missing local terrain at '+[a, b]);
      last = height;
      samples++;
    }
  }
  console.log('PASS', samples, 'Menderes terrain samples from LTBJ through both harbours to Ahmetbeyli');
}
