// Exercise the reversible blend used between globe details and a local
// survey. Use actual Three.js materials to check the renderer state.
import assert from 'node:assert/strict';
import * as T from 'three';
import { surveyDetailsFade } from '../src/maps/world/region-objects.js';

const overlay = new T.Group(), tile = new T.Group();
const stone = new T.MeshStandardMaterial(), lamp = new T.MeshBasicMaterial({ transparent: true, opacity: .4 });
const shared = () => [stone.blending, stone.blendSrc, stone.blendDst, stone.blendAlpha, stone.opacity, stone.depthWrite, stone.version];
const initial = shared();
tile.renderOrder = -2;
tile.add(new T.Mesh(undefined, [stone, lamp]), new T.Mesh(undefined, stone));
overlay.add(tile);
const set = surveyDetailsFade(overlay);
for (const w of [0, .09, .1, .5, .54]) {
  set(w);
  assert.deepEqual(shared(), initial);
}
let prior = 1;
for (let i = 541; i < 1000; i++) {
  set(i / 1000);
  assert.equal(stone.blending, T.CustomBlending);
  assert.equal(stone.blendSrc, T.ConstantAlphaFactor);
  assert.equal(stone.blendDst, T.OneMinusConstantAlphaFactor);
  assert.ok(stone.blendAlpha <= prior && prior - stone.blendAlpha < .005);
  assert.ok(tile.renderOrder > 1000);
  assert.equal(lamp.opacity, .4);
  assert.equal(lamp.blending, T.NormalBlending);
  if (i === 850) assert.ok(stone.blendAlpha < .08, 'the detail fades before the hill reaches its footing');
  prior = stone.blendAlpha;
}
assert.ok(prior < .0001);
set(1);
assert.deepEqual(shared(), initial);
assert.equal(tile.renderOrder, -2);
set(.77);
assert.ok(Math.abs(stone.blendAlpha - .25) < 1e-6);
overlay.remove(tile);
set(.9);
assert.deepEqual(shared(), initial, 'evicted tile released');
overlay.add(tile);
set(.77);
set(0);
assert.deepEqual(shared(), initial, 'restored on a reversal or region change');
assert.equal(tile.renderOrder, -2);
console.log('PASS  Regional scene blend preserves opaque depths, lamps and evicted tiles');
