// The seas' colours by day (src/world-sf/sea.js) and the water programs that use them.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seaColours, seaLook } from '../src/world-sf/sea.js';
import { DAY_GRADE } from '../src/world-sf/environment-atmosphere.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { createHorizonRing } from '../src/world-sf/terrain-horizon.js';

const turquoise = ({ shallow }) => shallow[1] / shallow[0];
assert.ok(turquoise(seaColours('tr', 290000)) > 2 * turquoise(seaColours('tr', 0)), 'turquoise shallows belong to the Aegean');
assert.deepEqual(seaColours('tr', 0), seaColours('ist')); assert.ok(turquoise(seaColours('sf')) < 2.2, 'the Bay is grey-green');
for (let z = 0; z < 300000; z += 1500) {
  const a = seaColours('tr', z), b = seaColours('tr', z + 1500);
  for (const k of ['deep', 'ocean', 'shallow']) a[k].forEach((v, i) => assert.ok(Math.abs(v - b[k][i]) < 0.0016, 'no visible step from sea to sea'));
}

const tex = new THREE.Texture(), tile = () => ({ uImg: { value: tex }, uImgXform: { value: new THREE.Vector4() }, uTile: { value: new THREE.Vector4(4, 1, 0, 0) }, uMorph: { value: 0 } });
const shared = createTerrainShared({ depthTex: tex, waveTex: tex, detailTex: tex, rootMinX: 0, rootMinZ: 0, rootSize: 1 });
const compile = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
terrainMaterialState.sea = null;
const old = createTerrainMaterial(shared, tile());
terrainMaterialState.sea = seaLook(DAY_GRADE);
const now = createTerrainMaterial(shared, tile());
assert.ok(!compile(old).includes('radiance *= mix(SF_SEA_SKY') && !old.defines.SF_SEA_ROUGH);
assert.ok(compile(now).includes('radiance *= mix(SF_SEA_SKY') && now.defines.SF_SEA_ROUGH && now.customProgramCacheKey() !== old.customProgramCacheKey());
const ring = (sea) => createHorizonRing({ rootMinX: 0, rootMinZ: 0, rootSize: 1, waveUniform: { value: tex }, sea }).material;
const far = ring({ ...seaLook(DAY_GRADE), uWaterOcean: shared.uWaterOcean });
assert.equal(far.userData.uniforms.uWaterOcean, shared.uWaterOcean, 'the far ring takes the tiles\' colour');
assert.ok(compile(far).includes('uWaterOcean, hzOcean') && !compile(ring(null)).includes('uWaterOcean'));
terrainMaterialState.sea = null;
console.log('PASS sea colours by map, no steps, water programs keyed apart, far ring matches');
