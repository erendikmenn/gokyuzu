import assert from 'node:assert/strict';
import { MAP } from '../src/maps/tr.js';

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
assert.equal(MAP.regionName(-158800, 321000, true), 'Göl üzeri');
console.log('PASS Menderes towns and Aegean harbours are distinct on the regional chart');
