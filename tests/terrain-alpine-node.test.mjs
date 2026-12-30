// The WebGPU and node WebGL2 backends build their own graph. Check the named variables in the real port's
// lighting inputs and that a previously built spring graph cannot be reused for a winter mission.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { findPort } from '../src/core/node-ports.js';
import '../src/world-sf/node/terrain.js';
import { terrainSeason } from '../src/world-sf/terrain.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';

const tex = new THREE.Texture();
const shared = createTerrainShared({ rootMinX: 0, rootMinZ: 0, waveTex: tex, detailTex: tex, depthTex: tex });
shared.uSfAnchor = { value: new THREE.Vector2() };
const keys = new Set();
for (const [enabled, snowLine] of [[false, undefined], [true, undefined], [true, 700], [true, 0]]) {
  const ctx = { renderer: { isWebGPURenderer: true }, map: { id: 'tr' }, daylight: true, air: { snowLine } };
  const q = new URLSearchParams(enabled ? 'terrainExp=alpine' : '');
  Object.assign(terrainMaterialState, await terrainSeason(ctx, q));
  const m = createTerrainMaterial(shared, { uImg: { value: tex } });
  const key = m.customProgramCacheKey(), port = findPort(m);
  const graph = port.factory(m, key, () => new MeshStandardNodeMaterial());
  const names = new Set();
  graph.normalNode.traverse((n) => { if (n.name) names.add(n.name); });
  assert.ok(names.has('sfWaterN') && names.has('sfLandA'));
  assert.equal(names.has('sfRelief'), enabled);
  assert.equal(Number(m.defines.SF_SNOW || 0), snowLine ?? 2130);
  assert.ok(!keys.has(key), key);
  keys.add(key);
}
console.log('PASS alpine node port normal graph, water and seasonal program keys');
