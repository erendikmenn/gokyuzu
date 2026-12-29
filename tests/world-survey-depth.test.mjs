// Check the shader source and uniform bindings injected by the Three.js material hooks.
// Only World mode should share the globe's depth adjustment after log depth.
import assert from 'node:assert/strict';
import { Matrix4, ShaderLib } from 'three';
import { createTerrainMaterial } from '../src/world-sf/terrain-material.js';
import { fadeDepth } from '../src/maps/world/relief.js';

const fade={value:0};
for(const batch of [null,{row:10}])for(const regional of [false,true]){
  const shared=regional ? {uRegionView:{value:new Matrix4()},uSurfaceFade:fade} : {};
  const material=createTerrainMaterial(shared,{},batch);
  const program={...ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(program);
  material.dispose();
  assert.equal(program.vertexShader.includes(fadeDepth),regional,'only the World region shares its depth ramp with the globe');
  if(!regional)continue;
  assert.equal(program.uniforms.uSurfaceFade,fade);
  assert.ok(program.vertexShader.indexOf(fadeDepth)>program.vertexShader.indexOf('#include <logdepthbuf_vertex>'));
}

console.log('PASS  World and standalone terrain depth in batched and single-tile shaders');
