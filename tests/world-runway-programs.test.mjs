import assert from 'node:assert/strict';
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
