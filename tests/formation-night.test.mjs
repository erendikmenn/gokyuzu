// Renderer.compileAsync visits invisible materials during cockpit warmup.
// The F-4's named skeleton node shares its name with the actual strip.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NIGHT_SKIN } from '../src/aircraft/f4/model.js';
import { nightSkin } from '../src/aircraft/night-skin.js';
import { parseSkeleton } from '../src/app/aircraft-lod.js';

const scene = await parseSkeleton({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ material: 0, attributes: { POSITION: 0 } }] }],
  materials: [{ name: 'formation' }],
  accessors: [{ type: 'VEC3', count: 3, componentType: 5126, min: [-6, 0, 0], max: [-5, 1, 0] }],
}, { preload() {} });
const placeholder = scene.children[0].material;
assert.ok(placeholder.isMeshBasicMaterial && !placeholder.visible);
const real = new THREE.MeshStandardMaterial({ name: 'formation' });
scene.add(new THREE.Mesh(new THREE.BufferGeometry(), real));
nightSkin(scene, NIGHT_SKIN);
const basic = { ...THREE.ShaderLib.basic, uniforms: {} };
placeholder.onBeforeCompile(basic);
assert.equal(basic.fragmentShader, THREE.ShaderLib.basic.fragmentShader);
assert.deepEqual(basic.uniforms, {});
const strip = { ...THREE.ShaderLib.standard, uniforms: {} };
real.onBeforeCompile(strip);
assert.ok(strip.uniforms.uLampView);
assert.match(strip.fragmentShader, /\.x < -5\.00 \) totalEmissiveRadiance/);
console.log('PASS F-4 placeholder and live formation strips during warmup');
