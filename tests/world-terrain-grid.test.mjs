import assert from 'node:assert/strict';
import { createFlightGrid, visibilityRange, writeTiles } from '../src/maps/world/terrain-grid.js';
import { perimeter } from '../src/world-sf/terrain-grid.js';
import { halfGridIndex } from '../src/world-sf/terrain-batch.js';

const grid = createFlightGrid(), { geometry } = grid;
assert.deepEqual(geometry.index.array, halfGridIndex(perimeter()).array);
const boxes = geometry.attributes.iGroundBox;
assert.equal(boxes.count, 148);
let state = 5383915;
const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2**32;
let max = 0;
for (let i = 0; i < 10000; i++) {
  const p = {lon:i < 2 ? (i ? 180 : -180) : rand()*360-180, lat:i < 4 ? i*60-90 : rand()*180-90, altitudeM:rand()*13800};
  grid.update(p, p.altitudeM, {id:i % 2 ? 'low' : 'high'});
  const count = geometry.instanceCount;
  assert.ok(count > 4 && count <= boxes.count);
  max = Math.max(max, count);
  const dist = i%7 === 0 ? 0 : visibilityRange(p.altitudeM) * Math.sqrt(rand()) * .98;
  const bearing = 6.28 * rand(), px = dist*Math.cos(bearing), pz = dist*Math.sin(bearing);
  let inside = 0;
  for (let j = 0; j < count; j++) {
    const a=boxes.getX(j), b=boxes.getY(j);
    if (px>=a && pz>=b && px<a+boxes.getZ(j) && pz<b+boxes.getW(j)) inside++;
  }
  assert.equal(inside, 1, JSON.stringify({p,px,pz,count}));
}
const samples = new Float64Array(boxes.array.length);
const other = new Float64Array(samples.length);
for(const lat of [0,38,62,70,84]) {
  const n = writeTiles(samples, -180,lat,0,80000);
  assert.equal(n,writeTiles(other,180,lat,0,80000));
  assert.deepEqual(samples.slice(0,n*4),other.slice(0,n*4));
}
geometry.dispose();
console.log('PASS native shared indices and skirts, one terrain owner at 10,000 positions, max', max, 'instances');
