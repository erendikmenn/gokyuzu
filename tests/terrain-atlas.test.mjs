// Atlas has its own day programs, but uses the same geometry, sampler set and seasonal switches as alpine.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { findPort } from '../src/core/node-ports.js';
import '../src/world-sf/node/terrain.js';
import { atlasRegion } from '../src/world-sf/terrain-atlas.js';
import { terrainSeason } from '../src/world-sf/terrain.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';

const season = (extra = {}, exp = 'atlas', snow = true) => terrainSeason({ map: { id: 'tr' }, ...extra },
  new URLSearchParams({ terrainExp: exp }), snow);
const none = { snow: 0, alpine: null };
for (const exp of ['Atlas', 'atlas1', 'off', '']) assert.deepEqual(await season({}, exp), none);
for (const extra of [{ night: true }, { nightK: 0.1 }]) assert.deepEqual(await season(extra), none);
const tr = await season(), alpine = await season({}, 'alpine');
assert.equal(tr.snow, 2130);
assert.equal(tr.alpine.writeShelter, alpine.alpine.writeShelter);
assert.equal((await season({ quality: { deviceClass: 'phone' } })).snow, 0);
assert.equal((await season({ air: { snowLine: 700 } })).snow, 700);
assert.equal((await season({ air: { snowLine: 700 } }, 'atlas', false)).snow, 0);
assert.equal((await season({ air: { snowLine: 0 } })).snow, 0);
assert.equal((await season({ map: { id: 'world' } })).snow, 0);
assert.equal((await season({ map: { id: 'sf' } }, 'alpine')).snow, 2850);
assert.deepEqual(atlasRegion({ latitude: -45, humidity: -1, snowLine: -100 }), { pole: -1, wet: 0, line: 0 });
assert.deepEqual(atlasRegion({ latitude: NaN, humidity: Infinity, snowLine: NaN }), { pole: 0, wet: 0.5, line: 0 });
const regional = (latitude, humidity) => season({ map: { id: 'region', terrainClimate: { latitude, humidity, snowLine: 3900 } } });
const south = await regional(-35, 0.2), north = await regional(35, 0.2), wet = await regional(35, 0.9);
assert.equal(south.snow, 3900);

const tex = new THREE.Texture();
function build(state, kind, far) {
  Object.assign(terrainMaterialState, state);
  const shared = createTerrainShared({ rootMinX: 0, rootMinZ: 0, waveTex: tex, detailTex: tex, depthTex: tex });
  if (far) shared.uSfAnchor = { value: new THREE.Vector2() };
  const tile = kind === 'layer' ? { uImgArr: { value: tex } } : { uImg: { value: tex } };
  const m = createTerrainMaterial(shared, tile, kind === 'batch' ? { row: 16 } : null);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  const key = m.customProgramCacheKey();
  if (kind === 'mesh') {
    const graph = findPort(m).factory(m, key, () => new MeshStandardNodeMaterial());
    const names = new Set();
    graph.normalNode.traverse(n => names.add(n.name));
    assert.equal(names.has('sfRelief'), !!state.alpine);
  }
  return { ...sh, key, m };
}

for (const kind of ['mesh', 'layer', 'batch']) for (const far of [false, true]) {
  const [base, prior, atlas, ...regions] = [none, alpine, tr, south, north, wet].map(s => build(s, kind, far));
  assert.equal(new Set([base, prior, atlas, ...regions].map(s => s.key)).size, 6);
  assert.equal(atlas.vertexShader, prior.vertexShader);
  assert.deepEqual(Object.keys(atlas.uniforms), Object.keys(prior.uniforms));
  for (const b of [base, prior]) {
    assert.equal(b.m.userData.atlas, undefined);
    assert.doesNotMatch(b.fragmentShader, /float moisture/);
  }
  assert.equal(atlas.m.defines.SF_ALPINE, 1);
  assert.match(atlas.fragmentShader, /float cliff/);
  assert.match(atlas.fragmentShader, /img.a > 0.9 && sfDist < 18000.0/);
  assert.match(atlas.fragmentShader, /float moisture/);
  assert.equal(build(none, kind, far).fragmentShader, base.fragmentShader);
}
console.log('PASS atlas seasonal policy, bounded regional inputs, shared geometry and independent day programs');
