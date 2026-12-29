import assert from 'node:assert/strict';
import { ShaderLib, Vector2 } from 'three';
import { regionalSurface } from '../src/maps/world/regional-surface.js';
import { createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';

// Exercise the actual SF shader assembly for stand-alone tiles, texture
// arrays and batches. A mock made only of patch anchors misses scope errors.
for(const night of [0,1,3])for(const mode of ['tile','array','batch']){
  const source={uNight:{value:night},uGeoWhole:{value:new Vector2()},uCoverMap:{value:{}}};
  const detail=regionalSurface({},source);
  const build=nativeDetail=>{
    const tile=mode==='array'?{uImgArr:{}}:{};
    const material=createTerrainMaterial({nativeDetail},tile,mode==='batch'?{row:10}:null,{...terrainMaterialState,night});
    const program={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(program);material.dispose();
    return program;
  };
  const original=build(null),world=build(detail),fragment=world.fragmentShader;
  assert.equal(original.vertexShader,world.vertexShader);
  assert.doesNotMatch(original.fragmentShader,/regionalWater/);
  assert.doesNotMatch(fragment,/img\.a\s*=/);
  assert.equal((fragment.match(/float regionalWater=/g)||[]).length,1);
  assert.equal((fragment.match(/float basin=/g)||[]).length,1);
  assert.ok(fragment.indexOf('float regionalWater=')<fragment.indexOf('float basin='));
  assert.ok(fragment.indexOf('float basin=')<fragment.indexOf('sfLandA = a;'));
  assert.match(fragment,/smoothstep\(4\.,10\.,vSfWorld.y\)\*smoothstep\(\.94,1\.,img.a\)/);
  assert.match(fragment,/float maxSlope = basin>.0 \? .12/);
  assert.match(fragment,night?/regionalWater=\(1\.-regionalRoad.a\)/:/regionalWater=span\*coverage\*features.b/);
  const ripple=fragment.indexOf('float rippleGain=');
  assert.ok(fragment.indexOf('vec2 slope = sfWaveSlope(')<ripple && ripple<fragment.indexOf('slope *= fade'));
  assert.doesNotMatch(original.fragmentShader,/rippleGain/);
  assert.equal((fragment.match(/textureGrad\(uWaveTex/g)||[]).length,
    (original.fragmentShader.match(/textureGrad\(uWaveTex/g)||[]).length);
  if(night){
    assert.equal((fragment.match(/vectorSample\(regionalUV/g)||[]).length,1);
    assert.ok(fragment.indexOf('regionalRoad=vectorSample(')<fragment.indexOf('vec4 road=regionalRoad;'));
  }
}
