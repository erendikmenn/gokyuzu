import assert from 'node:assert/strict';
import test from 'node:test';
import { ShaderLib, Vector3 } from 'three';
import { createTerrainShared, createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { NIGHT_GROUND_FRAG } from '../src/world-sf/night_ground.js';
import { lampPower, twilightSun } from '../src/maps/world/twilight.js';
import { flightMaterial } from '../src/maps/world/survey-material.js';
import { bridgeMaterial } from '../src/maps/world/bridge-material.js';
import { cityMaterials } from '../src/maps/world/city-materials.js';

function compile(m) {
  const shader={...ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(shader);
  return shader;
}

test('civil dusk starts smoothly after sunset, with no lamp jump at four degrees',()=>{
  let last=0;
  for(let i=-20;i<=850;i++) {
    const degrees=i/100;
    const value=lampPower(degrees/8);
    assert.ok(value>=last && value-last<.003);
    if(degrees<=0)assert.equal(value,0);
    if(degrees>0 && degrees<6)assert.ok(value>0&&value<1);
    if(degrees>=6)assert.equal(value,1);
    last=value;
  }
  assert.ok(lampPower(1/8)>.08&&lampPower(1/8)<.25);
  assert.ok(lampPower(4.05/8)-lampPower(3.95/8)<.025);
  for (const missing of [null,undefined,NaN])assert.equal(lampPower(missing),0);
});

test('global terrain, bridges and atlas use the same real sun and the same lamp output',()=>{
  const baseline={...terrainMaterialState};
  const original=createTerrainMaterial(createTerrainShared({rootMinX:0,rootMinZ:0}),{});
  const originalShader=compile(original);
  for(const degrees of [9,2.51,2.49,.5,.01,0,-.01,-.1,-1,-3.95,-4.05,-6,-8]) {
    const nightK=Math.max(0,-degrees/8);
    const partial=degrees<2.5&&degrees>-6;
    const sunDirection=new Vector3(-Math.cos(degrees*Math.PI/180),Math.sin(degrees*Math.PI/180),0);
    const position=sunDirection.toArray();
    const ctx={sunDirection,nightK,quality:{deviceClass:'desktop'}};
    const u=createTerrainShared({rootMinX:0,rootMinZ:0});
    u.uNight={value:nightK>0?1:0};
    const surface=flightMaterial(ctx,u), bridge=bridgeMaterial(u);
    const atlas=cityMaterials(ctx,nightK>0,{});
    const terrain=compile(surface),span=compile(bridge),near=compile(atlas.select(true)),far=compile(atlas.select(false));
    assert.equal(!!surface.defines.WORLD_TWILIGHT,partial);
    assert.equal(!!bridge.defines.WORLD_TWILIGHT,partial);
    assert.equal(terrain.uniforms.uNight,u.uNight);
    assert.equal(near.uniforms.uCityNight.value,lampPower(nightK));
    assert.equal(far.uniforms.uCityNight.value,lampPower(nightK));
    assert.ok(terrain.fragmentShader.includes(NIGHT_GROUND_FRAG));
    assert.equal(span.uniforms.uBridgeNight,u.uNight);
    for(const s of [terrain,near,far,span]) {
      const value=s.uniforms.uTwilightSun?.value;
      assert.equal(!!value,partial);
      if(partial)assert.deepEqual(value.toArray(),[...position,lampPower(nightK)]);
    }
    assert.deepEqual(twilightSun(ctx)?.value,u.uTwilightSun?.value);
    assert.deepEqual(sunDirection.toArray(),position);
    assert.deepEqual(terrainMaterialState,baseline);
    assert.equal(compile(original).fragmentShader,originalShader.fragmentShader);
    assert.equal(originalShader.uniforms.uTwilightSun,undefined);
    atlas.dispose();surface.dispose();bridge.dispose();
  }
  for (const nightK of [0,.75,1,undefined])assert.equal(twilightSun({nightK}),undefined);
  original.dispose();
});
