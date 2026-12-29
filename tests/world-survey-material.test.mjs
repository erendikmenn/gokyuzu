import assert from 'node:assert/strict';
import * as T from 'three';
import { createTerrainShared, createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { terrainLighting } from '../src/world-sf/terrain.js';
import { flightMaterial } from '../src/maps/world/survey-material.js';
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

// The water tint and moving foam are installed on the streamed survey.
// Check the generated program so a renamed insertion point in the common
// SF shader cannot leave downward flow disconnected from its wave phases.
assert.doesNotMatch(a.fragmentShader,/riverCrest|waterFlow|waterTint|inlandPhoto|riverEdge/);
for(const id of ['low','high']){
  const m=flightMaterial({daylight:true,quality:{id,deviceClass:'desktop'}},
    createTerrainShared({rootMinX:0,rootMinZ:0}));
  const src=shader(m).fragmentShader;
  assert.match(src,/if\(uNight<\.5 && shore<\.5 && features\.b>\.5/);
  assert.match(src,/waterFlow=fn\.xz/);
  assert.ok(src.indexOf('inlandPhoto=mix(')>0);
  assert.match(src,/shoulder,[^;]+focus[^;]+\(1\.-features\.b\)/);
  assert.ok(src.indexOf('wcol=mix(wcol,channel.rgb')>src.indexOf('inlandPhoto=mix('));
  const edge=src.slice(src.indexOf('// Damp sediment'),src.indexOf('riverEdge=vec4(silt'));
  assert.ok(edge.includes('image.a>.15') && edge.includes('shore<.5'));
  assert.equal(edge.match(/bankSample\(streetTap,/g)?.length,4);
  const drop=src.indexOf('riverCrest*=smoothstep');
  const spray=src.indexOf('if(riverCrest>');
  assert.ok(drop>src.indexOf('float faceSlope =') && drop<spray);
  assert.ok(spray<src.indexOf('diffuseColor.rgb = mix(wcol, land'));
  const waves=src.slice(spray,src.indexOf('float spray=',spray));
  assert.equal(waves.match(/textureGrad\(uWaveTex,/g)?.length,2);
  assert.ok(waves.includes('- drift*phase') && waves.includes('- drift*fract(phase+.5)'));
  m.dispose();
}
