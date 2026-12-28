import assert from 'node:assert/strict';
import * as T from 'three';
import { createTerrainShared, createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { terrainLighting } from '../src/world-sf/terrain.js';
const shared = createTerrainShared({rootMinX:0,rootMinZ:0});
const style = terrainLighting({daylight:true,quality:{deviceClass:'desktop'}}, shared);
const initial = {...terrainMaterialState};
const native = createTerrainMaterial(shared, {});
const survey = createTerrainMaterial(shared, {}, null, {
  ...initial, ...style, water:1,
  survey:{key:'overlap',vertex:s=>'// grid\n'+s,fragment(sh){sh.fragmentShader+='\n// grade';}}
});
const shader = m => {
  const sh = { ...T.ShaderLib.standard, uniforms:{} };
  m.onBeforeCompile(sh);
  return sh;
};
assert.equal(native.defines.SF_WATER,initial.water);
assert.equal(survey.defines.SF_WATER,1);
assert.deepEqual(terrainMaterialState,initial);
assert.notEqual(native.customProgramCacheKey(),survey.customProgramCacheKey());
const a = shader(native), b = shader(survey);
assert.ok(!a.vertexShader.includes('// grid') && !a.fragmentShader.includes('// grade'));
assert.ok(b.vertexShader.includes('// grid') && b.fragmentShader.includes('// grade'));
assert.equal(b.uniforms.uLand,shared.uLand);
for (const s of [a,b]) assert.ok(s.fragmentShader.includes('sfWaveSlope'));
native.dispose();
survey.dispose();
console.log('PASS independent regional and streamed variants of the native material');
