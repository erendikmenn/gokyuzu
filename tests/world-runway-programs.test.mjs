import assert from 'node:assert/strict';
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
