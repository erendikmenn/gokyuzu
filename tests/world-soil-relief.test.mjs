// Test the native World material before the first elevation page arrives.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { createGameTerrain } from '../src/maps/world/game-terrain.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

test('empty summit data and a moving survey grid leave the first flight intact', t => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture());
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const renderer = { capabilities: { maxTextureSize: 1024 }, initTexture() {}, copyTextureToTexture() {} };
  const origin = { lat: 36.5468, lon: 29.119 }, utm = freeGrid(origin);
  const map = { id: 'world', utm, fields: [] };
  const terrain = createGameTerrain({ renderer, map, focus: { x: 0, y: 1280, z: 0 },
    quality: { id: 'low', deviceClass: 'desktop' }, runways: { airports: [] }, nightK: 0 });
  const ground = terrain.object.getObjectByName('survey-terrain');
  let released = 0;
  for (const item of [ground.material, ground.geometry]) item.addEventListener('dispose', () => released++);
  try {
    assert.equal(ground.material.name, 'sf-terrain');
    const u = ground.material.uniforms;
    // Real 1× KSFO exit. At this point the rounded telemetry blend was
    // already zero, but the actual fractional weight still disabled
    // depth writes and drew the back skirts across nearer terrain.
    for (const weight of [0,.0000475385297,.19129415,.5,.92,1,.5,0]) {
      terrain.setRegionBlend(weight);
      assert.equal(u.uSurfaceFade.value, weight);
      assert.equal(ground.material.depthWrite, true, 'occlude skirts at '+weight);
    }
    assert.equal(u.uPeak.value, null);
    assert.equal(u.uPeakArea.value.w, 0);
    assert.equal(u.uLandscape.value, 1);
    assert.equal(terrain.stats.summit, null);
    const camera = new T.PerspectiveCamera();
    for (let i = 0; i <= 40; i++) {
      camera.position.set(.37 * i, 1280, -1.13 * i);
      terrain.update(0, camera);
      const { x, z } = camera.position;
      assert.deepEqual(ground.position.toArray(), [x, 0, z]);
      const { lon, lat } = utm.inv(x, -z);
      assert.deepEqual(u.uWorldAnchor.value.toArray(), [x, z, lon, lat]);
      // Quantize the two pieces separately, as in the uniform upload.
      const local = u.uGeoLocal.value.toArray().map(Math.fround);
      const east = u.uGeoWhole.value.x + local[0] - 180;
      const north = 90 - u.uGeoWhole.value.y - local[1];
      const [a, b] = utm.fwd(east, north);
      assert.ok(Math.hypot(a - x, b + z) < .005);
      assert.equal(terrain.getHeight(0, 0), 0);
      assert.equal(terrain.levelAt(0, 0), -1);
    }
  } finally {
    terrain.dispose();
  }
  assert.equal(ground.parent, null);
  assert.equal(released, 2);
});
