// Run without a browser, tiles or network. Exercise the same uniforms shared
// by the route vertex and fragment programs before any tiles have arrived.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWorldFloor } from '../src/maps/world/surface-view.js';

test('the empty summit layer cannot flatten or shadow the first route', t => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const previous = globalThis.irtifaEarth;
  globalThis.irtifaEarth = 'data:,';
  t.after(() => { globalThis.irtifaEarth = previous; });
  const renderer = { capabilities:{ maxTextureSize:1024 }, initTexture() {} };
  const scene = new THREE.Scene();
  const floor = createWorldFloor(renderer, scene, 0);
  try {
    const ground = scene.children.find(m => m.material.defines.ROUTE_RELIEF);
    const u = ground.material.uniforms;
    assert.equal(u.uPeak.value,null);
    assert.equal(u.uPeakArea.value.w,0);
    assert.equal(u.uRockFade.value,0);
    assert.equal(u.uLandscape.value,1);
  } finally {
    floor.dispose();
  }
  assert.equal(scene.children.length,0);
});
