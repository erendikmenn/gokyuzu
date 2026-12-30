import assert from 'node:assert/strict';
import { DoubleSide } from 'three';
import { airfieldPrograms } from '../src/maps/world/game-airfield.js';
import { runwayPrograms } from '../src/maps/world/world-airfield-runway.js';
const root=runwayPrograms();
assert.equal(root.visible,false);
assert.deepEqual(root.children.map(m=>m.material.name),['world-strip-course','world-strip-paint','world-strip-soft','world-strip-verge']);
const programs=new Set(),geometry=new Set(),textures=new Set();
for (const mesh of root.children) {
  assert.ok(mesh.receiveShadow && !mesh.castShadow);
  const mat=mesh.material,shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <roughnessmap_fragment>'};
  mat.onBeforeCompile(shader);
  assert.ok(!shader.fragmentShader.includes('#include <roughnessmap_fragment>'));
  geometry.add(mesh.geometry);
  textures.add(mat.roughnessMap);
  programs.add(mat.customProgramCacheKey()+JSON.stringify(mat.defines));
  assert.equal(mat.roughnessMap.image,null);
}
assert.equal(programs.size,4);
assert.equal(geometry.size,1);
assert.equal(textures.size,1);
console.log('PASS hidden paved, runway paint and soft surface programs share an empty texture');

// An airport with no paved runway (e.g. CN19) still mounts both of
// these surfaces. The stage must retain their programs through a gap.
const full=airfieldPrograms();
assert.equal(full.visible,false);
assert.deepEqual(full.children.slice(0,4).map(m=>m.material.name),root.children.map(m=>m.material.name));
const [apron,terminal]=full.children.slice(4);
assert.equal(full.children.length,6);
assert.equal(apron.geometry,terminal.geometry);
assert.equal(apron.material.map,null);
assert.equal(terminal.material.map.image,null);
assert.equal(apron.material.customProgramCacheKey(),'world-airport-v4');
assert.equal(terminal.material.customProgramCacheKey(),'world-terminal-v1');
for (const mesh of [apron,terminal]){
  assert.equal(mesh.receiveShadow,true);
  assert.equal(mesh.castShadow,mesh===terminal);
  assert.equal(mesh.geometry.attributes.detail.itemSize,3);
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <map_fragment>\n#include <roughnessmap_fragment>'};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/attribute vec3 detail/);
  assert.equal(shader.uniforms.airportNight.value,0);
  if (mesh===apron) {
    assert.ok(shader.uniforms.pavingGrain.value?.isTexture);
    assert.match(shader.fragmentShader,/uniform sampler2D pavingGrain/);
  }
  assert.match(shader.fragmentShader,mesh===terminal?/texture2D\(map,coord\)/:/vec3 tar/);
}
console.log('PASS streamed apron and terminal retain hidden shader references without building panel textures');

for(const night of [0,1]) {
  const group=airfieldPrograms(night,{isWebGLRenderer:true});
  assert.equal(group.visible,false);
  const [apron,terminal,compact,station,runway]=group.children.slice(4);
  assert.equal(compact.geometry,apron.geometry);
  assert.equal(compact.material.defines.WORLD_COMPACT,1);
  assert.equal(apron.material.defines.WORLD_COMPACT,undefined);
  assert.equal(compact.material.map,null);
  assert.equal(compact.receiveShadow,true);
  assert.equal(compact.castShadow,false);
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <roughnessmap_fragment>'};
  compact.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.pavingGrain.value,terminal.material.map);
  assert.equal(station.geometry.attributes.fixture.count,0);
  assert.equal(station.count,0);
  assert.equal(runway.geometry.instanceCount,0);
  assert.equal(runway.material.name,'apt-lights');
  assert.ok(runway.material.isShaderMaterial && station.material.isShaderMaterial);
  for(const lamp of [runway,station]){
    assert.equal(lamp.castShadow,false);
    assert.ok(!Object.values(lamp.material.uniforms).some(u=>u.value?.isTexture));
  }
}
assert.equal(airfieldPrograms(0,{isWebGPURenderer:true}).children.length,6);
console.log('PASS streamed compact pavement and zero-instance station and approach lights on WebGL');

// Warm the actual equipment layout, including the shared lamp hook.
const [attached,cab,distant,shade,beacons]=airfieldPrograms(0,{isWebGLRenderer:true}).children.slice(9);
assert.ok(attached.isInstancedMesh && attached.instanceColor.isInstancedBufferAttribute);
assert.equal(attached.count,0);
assert.equal(attached.instanceMatrix.count,0);
assert.equal(attached.instanceColor.count,0);
assert.equal(attached.geometry,cab.geometry);
assert.equal(cab.geometry,distant.geometry);
assert.equal(attached.material.vertexColors,false);
assert.equal(distant.material.side,DoubleSide,'the far GLB is two-sided');
assert.equal(shade.geometry.getAttribute('normal').itemSize,3);
assert.equal(shade.geometry.getAttribute('color').itemSize,4);
assert.equal(shade.geometry.getAttribute('color').count,0);
assert.equal(shade.material.vertexColors,true);
assert.equal(shade.material.transparent,true);
assert.equal(shade.material.depthWrite,false);
assert.equal(shade.material.map.image,null);
assert.equal(beacons.material.toneMapped,false);
for(const mesh of [shade,beacons]){
  assert.ok(mesh.isInstancedMesh && mesh.material.isMeshBasicMaterial);
  assert.equal(mesh.instanceMatrix.count,0);
  assert.equal(mesh.count,0);
  assert.equal(mesh.castShadow,false);
}
assert.ok(cab.material.vertexColors && distant.material.vertexColors);
for(const mesh of [attached,cab,distant]){
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  assert.equal(mesh.material.map,null);
  const shader={uniforms:{},fragmentShader:'#include <lights_fragment_end>'};
  mesh.material.onBeforeCompile(shader);
  if(mesh===distant){
    assert.equal(shader.uniforms.apronLamp,undefined);
    assert.notEqual(mesh.material.customProgramCacheKey(),'apron-work-lamps');
  } else {
    assert.equal(shader.uniforms.apronLamp.value.length,4);
    assert.equal(mesh.material.customProgramCacheKey(),'apron-work-lamps');
    assert.match(shader.fragmentShader,/float rampIrradiance/);
  }
}
console.log('PASS arrival programs share the stand lamp shader and retain no fleet or vehicle assets');
