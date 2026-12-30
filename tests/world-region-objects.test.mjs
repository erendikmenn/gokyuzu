// Exercise the reversible blend used between globe details and a local
// survey. Use actual Three.js materials to check the renderer state.
import assert from 'node:assert/strict';
import * as T from 'three';
import { surveyDetailsFade } from '../src/maps/world/region-objects.js';

const overlay = new T.Group(), tile = new T.Group(), block = new T.Group();
const stone = new T.MeshStandardMaterial({ blendSrc: T.OneFactor, blendDst: T.ZeroFactor, blendAlpha: .31 });
const roof = new T.MeshStandardMaterial({ opacity: .8, depthWrite: false });
const lamp = new T.MeshBasicMaterial({ transparent: true, opacity: .4, depthWrite: false, blendAlpha: .65 });
const glow = new T.MeshBasicMaterial({ blending: T.CustomBlending, blendAlpha: .2 });
const state = m => [m.blending, m.blendSrc, m.blendDst, m.blendAlpha, m.transparent, m.opacity, m.depthWrite, m.version];
const initial = state(stone), roofState = state(roof), lampState = state(lamp), glowState = state(glow);
overlay.renderOrder = 3;
tile.renderOrder = -2;
block.renderOrder = 12;
block.add(new T.Mesh(undefined, [stone, lamp, roof, glow]));
tile.add(block, new T.Mesh(undefined, stone));
overlay.add(tile);

// Stable frames only change alpha, once per shared material.
function countWrites(object, key) {
  let value = object[key], writes = 0;
  Object.defineProperty(object, key, { get: () => value, set(v) { value = v; writes++; } });
  return () => writes;
}
const modes = countWrites(stone, 'blending'), alphas = countWrites(stone, 'blendAlpha');
const orders = countWrites(block, 'renderOrder');
const set = surveyDetailsFade(overlay);
for (const w of [0, .09, .1, .5, .54]) {
  set(w);
  assert.deepEqual(state(stone), initial);
}
let prior = 1;
for (let i = 541; i < 1000; i++) {
  set(i / 1000);
  assert.equal(alphas(), i - 540);
  assert.equal(stone.blending, T.CustomBlending);
  assert.equal(stone.blendSrc, T.ConstantAlphaFactor);
  assert.equal(stone.blendDst, T.OneMinusConstantAlphaFactor);
  assert.ok(stone.blendAlpha <= prior && prior - stone.blendAlpha < .005);
  assert.equal(roof.blendAlpha, stone.blendAlpha);
  assert.equal(roof.opacity, .8);
  assert.equal(roof.depthWrite, false);
  assert.equal(overlay.renderOrder, 2301);
  assert.equal(tile.renderOrder, 2301);
  assert.equal(block.renderOrder, 2301);
  assert.deepEqual(state(lamp), lampState);
  assert.deepEqual(state(glow), glowState);
  if (i === 850) assert.ok(stone.blendAlpha < .08, 'the detail fades before the hill reaches its footing');
  prior = stone.blendAlpha;
}
assert.ok(prior < .0001);
assert.equal(modes(), 1);
assert.equal(orders(), 1);
set(1);
assert.deepEqual(state(stone), initial);
assert.deepEqual(state(roof), roofState);
assert.equal(overlay.renderOrder, 3);
assert.equal(tile.renderOrder, -2);
assert.equal(block.renderOrder, 12);

set(.77);
assert.ok(Math.abs(stone.blendAlpha - .25) < 1e-6);
block.visible = false;
set(.77);
assert.equal(block.renderOrder, 12);
assert.deepEqual(state(roof), roofState);
assert.equal(stone.blending, T.CustomBlending, 'the other visible mesh still uses stone');
block.visible = true;

const replacement = new T.Group();
replacement.renderOrder = 8;
overlay.remove(tile);
overlay.add(replacement);
replacement.add(block);
set(.9);
assert.equal(tile.renderOrder, -2);
assert.equal(replacement.renderOrder, 2301);
assert.equal(block.renderOrder, 2301);
assert.ok(roof.blendAlpha < .25);
set(.77);
assert.ok(Math.abs(roof.blendAlpha - .25) < 1e-6, 'reverses inside the transition');
roof.visible = false;
set(.77);
assert.deepEqual(state(roof), roofState);
assert.equal(stone.blending, T.CustomBlending);
roof.visible = true;

overlay.remove(replacement);
set(.77);
assert.deepEqual(state(stone), initial, 'evicted tile released');
assert.deepEqual(state(roof), roofState);
assert.equal(replacement.renderOrder, 8);
assert.equal(block.renderOrder, 12);
stone.blendAlpha = .42;
const reattached = state(stone);
overlay.add(replacement);
set(.77);
assert.equal(stone.blending, T.CustomBlending);
set(0);
assert.deepEqual(state(stone), reattached, 'restore the state at reattachment on reversal');
assert.deepEqual(state(roof), roofState);
assert.equal(replacement.renderOrder, 8);
console.log('PASS  Regional scene blend preserves opaque depths, lamps and evicted tiles');
