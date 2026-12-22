// src/core/dark-lights.js: the point and spot loops of three's light chunk skip lights that are off; the sun and
// directional loops, and the terrain's own copy, stay whole. A three.js upgrade that changes the chunk shows up here.
import assert from 'node:assert/strict';
import * as THREE from 'three';
const original = THREE.ShaderChunk.lights_fragment_begin;
const { skipDarkLights } = await import('../src/core/dark-lights.js');
const chunk = THREE.ShaderChunk.lights_fragment_begin;
const GUARD = 'if ( directLight.visible ) RE_Direct( directLight,';
assert.equal(chunk.split(GUARD).length - 1, 2, 'point and spot loops guarded');
assert.equal(chunk.replaceAll('if ( directLight.visible ) RE_Direct', 'RE_Direct'), original, 'nothing else changed');
assert.ok(chunk.indexOf(GUARD) > chunk.indexOf('getPointLightInfo(') && chunk.lastIndexOf(GUARD) < chunk.indexOf('getSunLightInfo('));
assert.match(THREE.ShaderChunk.lights_pars_begin, /light\.visible = \( light\.color != vec3\( 0\.0 \) \)/, 'three still marks black lights');
assert.equal(skipDarkLights('void main() {}'), 'void main() {}', 'an unknown chunk is left alone');
const { createTerrainMaterial } = await import('../src/world-sf/terrain-material.js');
assert.equal(typeof createTerrainMaterial, 'function');
console.log('PASS lights that are off are skipped');
