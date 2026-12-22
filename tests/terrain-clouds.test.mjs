// The terrain material's hook for the clouds' shade (terrainMaterialState.clouds, src/world-sf/cloud-ground.js): without clouds the shader's
// text and the program key are what they were, with them the hook sees the finished text and the program is another one.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';

const build = () => {
  const m = createTerrainMaterial(createTerrainShared({ rootMinX: 0, rootMinZ: 0 }), { uImg: { value: null }, uImgXform: { value: new THREE.Vector4() } });
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  return { m, sh, key: m.customProgramCacheKey() };
};
assert.equal(terrainMaterialState.clouds, null, 'no clouds unless they are asked for');
const plain = build();
let seen = '';
terrainMaterialState.clouds = (sh) => { seen = sh.fragmentShader; sh.fragmentShader += '\n// shaded'; };
const shaded = build();
assert.equal(seen, plain.sh.fragmentShader); assert.ok(shaded.sh.fragmentShader.endsWith('// shaded'));
assert.ok(seen.includes('directLight.color *= mix( 1.0, vSunVis, uSunVisOn );') && seen.includes('varying vec3 vSfWorld;'), 'what cloud-ground.js holds on to');
assert.notEqual(shaded.key, plain.key); assert.equal(plain.m.customProgramCacheKey(), shaded.key, 'materials that are there already change with it');
terrainMaterialState.clouds = null;
const after = build(); assert.equal(after.sh.fragmentShader, plain.sh.fragmentShader); assert.equal(after.key, plain.key);
console.log('PASS terrain hook for the clouds: untouched without them');
