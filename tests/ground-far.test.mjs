// Crowns and field patches of the day look (src/world-sf/terrain-material.js SF_GROUND_FAR).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';

const tex = new THREE.Texture(), tile = () => ({ uImg: { value: tex }, uImgXform: { value: new THREE.Vector4() }, uTile: { value: new THREE.Vector4(4, 1, 0, 0) }, uMorph: { value: 0 } });
const shared = createTerrainShared({ depthTex: tex, waveTex: tex, detailTex: tex, rootMinX: 0, rootMinZ: 0, rootSize: 1 });
const make = (ground) => { Object.assign(terrainMaterialState, { ground }); return createTerrainMaterial(shared, tile()); };
const plain = make(null), both = make([0.6, -0.8]);
assert.ok(!('SF_GROUND_FAR' in plain.defines), 'phones and the classic look keep their program');
assert.equal(both.defines.SF_GROUND_SUN, 'vec2(0.6000,-0.8000)');
assert.equal(new Set([plain, both].map((m) => m.customProgramCacheKey())).size, 2, 'a program each');
const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; both.onBeforeCompile(sh);
const at = (s) => { const i = sh.fragmentShader.indexOf(s); assert.ok(i > 0, s); return i; };
assert.ok(at('vec2 sfGx = dFdx') < at('#if defined(SF_GROUND_FAR)') && at('#if defined(SF_GROUND_FAR)') < at('  // water: skipped for pure-land fragments'), 'gradients first, land before water');
Object.assign(terrainMaterialState, { ground: null });
console.log('PASS far ground detail: own programs, off where not asked for');
