// Check the shader source and uniform bindings injected by the Three.js material hooks.
// Only regional terrain yields depth to the globe when World mode blends them.
import assert from 'node:assert/strict';
import { Matrix4, ShaderLib } from 'three';
import { createTerrainMaterial } from '../src/world-sf/terrain-material.js';
import { fadeDepth } from '../src/maps/world/relief.js';

// Pulling a 2 km-deep globe surface towards the eye used to bury a 20 m
// rooftop between weights .09 and .10. The globe must keep its true depth.
assert.match(fadeDepth,/^\s*#ifdef WORLD_REGION\b/);
assert.doesNotMatch(fadeDepth,/WORLD_FLIGHT/);

const fade={value:0};
for(const batch of [null,{row:10}])for(const regional of [false,true]){
  const shared=regional ? {uRegionView:{value:new Matrix4()},uSurfaceFade:fade} : {};
  const material=createTerrainMaterial(shared,{},batch);
  const program={...ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(program);
  material.dispose();
  assert.equal(program.vertexShader.includes(fadeDepth),regional,'only the World region yields depth');
  if(!regional)continue;
  assert.equal(program.uniforms.uSurfaceFade,fade);
  assert.ok(program.vertexShader.indexOf(fadeDepth)>program.vertexShader.indexOf('#include <logdepthbuf_vertex>'));
}

console.log('PASS  World and standalone terrain depth in batched and single-tile shaders');
