// The ground far from a map's origin (src/world-sf/terrain-far.js): every pattern of the terrain shaders is read near the
// camera there, the İstanbul and San Francisco shaders stay as they are.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createTerrainShared, createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { isFar, setAnchor } from '../src/world-sf/terrain-far.js';

const region = (id) => JSON.parse(readFileSync(new URL(`../data/${id}/region.json`, import.meta.url)));   // (what src/maps/index.js gives the terrain)
assert.equal(isFar(region('tr')), true); assert.equal(isFar(region('ist')), false); assert.equal(isFar(undefined), false);

const sources = (far, batch) => {
  const shared = createTerrainShared({ rootMinX: 0, rootMinZ: 0 }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  if (far) shared.uSfAnchor = { value: new THREE.Vector2() };
  const m = createTerrainMaterial(shared, batch ? {} : { uImg: { value: null }, uImgXform: { value: new THREE.Vector4() } }, batch && { row: 8 });
  m.onBeforeCompile(sh);
  return { ...sh, key: m.customProgramCacheKey() };
};
for (const night of [0, 3]) for (const batch of [false, true]) {
  terrainMaterialState.night = night;
  const near = sources(false, batch), far = sources(true, batch), patterns = [...near.fragmentShader.matchAll(/(?<![\w.])(p|vSfWorld\.xz) \/ /g)].length;
  assert.ok(!near.fragmentShader.includes('uSfAnchor') && !near.vertexShader.includes('uSfAnchor') && near.key !== far.key);
  assert.ok(patterns >= 10, patterns + ' patterns');
  assert.equal([...far.fragmentShader.matchAll(/\+ fract\((SF_R\d \* )?uSfAnchor \/ (?:\d+\.\d+|\w+|\([^()]*\))\)/g)].length, patterns, 'every pattern has its phase');
  assert.ok(!/vSfWorld\.xz \/|sfWaveSlope\(vSfWorld|dFd[xy]\(vSfWorld/.test(far.fragmentShader));
  assert.ok(far.vertexShader.includes('vSfNear = transformed.xz') && far.vertexShader.includes('instanceMatrix[3].xz + ') === batch);
}
terrainMaterialState.night = 0;

// the same pattern in the GPU's numbers: steps of centimetres become less than a millimetre, wherever it is read
const f = Math.fround, anchor = new THREE.Vector2(), wrap = (v) => v - Math.floor(v), off = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
setAnchor(anchor, 16500, 0); setAnchor(anchor, undefined, 0); assert.equal(anchor.x, 16384);   // (a frame without a camera)
for (const x0 of [-262144, 341000, 1277534, 1444000]) for (const T of [7.9, 23, 97, 2900]) {
  let world = 0, near = 0, first = null;
  setAnchor(anchor, x0, 0);
  const lead = f(wrap(f(f(anchor.x) / f(T))));
  for (let k = 0; k < 200; k++) {
    const x = x0 + k * 0.0137, exact = wrap(x / T), n = f(f(f(x - anchor.x) / f(T)) + lead), w = f(f(x) / f(T));
    first ??= n - x / T;
    near = Math.max(near, off(n - first, x / T) * T); world = Math.max(world, off(w, exact) * T);   // (first: the anchor's own rounding, the same for the whole picture)
  }
  assert.ok(near < 0.0015 + T * 2e-6, `${x0} ${T}: ${near}`);
  if (x0 > 1e6) assert.ok(world > 0.05, 'the plain way jumps by ' + world);
}
console.log('PASS ground patterns read near the camera on a large map only, steps under 2 mm out to the eastern border');
