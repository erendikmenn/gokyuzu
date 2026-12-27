// Atlas has its own day programs, but uses the same geometry, sampler set and seasonal switches as alpine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { findPort } from '../src/core/node-ports.js';
import '../src/world-sf/node/terrain.js';
import { atlasRegion } from '../src/world-sf/terrain-climate.js';
import { terrainSeason } from '../src/world-sf/terrain.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState, setTerrainWaterQuality, applyWaterDefine, snowRise } from '../src/world-sf/terrain-material.js';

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
const world = await season({ map: { id: 'world' }, region: { origin: { lat: -15 } } });
assert.equal(world.snow, 0);
assert.equal(world.alpine.atlas.pole, -0.5);
assert.equal(world.alpine.atlas.top, 9000);
assert.equal((await season({ map: { id: 'sf' } }, 'alpine')).snow, 2850);
assert.deepEqual(atlasRegion({ latitude: -45, humidity: -1, snowLine: -100 }), { pole: -1, wet: 0, line: 0 });
assert.deepEqual(atlasRegion({ latitude: NaN, humidity: Infinity, snowLine: NaN }), { pole: 0, wet: 0.5, line: 0 });
const regional = (latitude, humidity) => season({ map: { id: 'region', terrainClimate: { latitude, humidity, snowLine: 3900 } } });
const south = await regional(-35, 0.2), north = await regional(35, 0.2), wet = await regional(35, 0.9);
assert.equal(south.snow, 3900);
assert.match(south.alpine.land, /dot\(up.xz, vec2\(85.0, 165.0\)\)/);
assert.match(north.alpine.land, /dot\(up.xz, vec2\(85.0, -165.0\)\)/);
assert.equal(north.alpine.atlas.top, 4370);

// In normal spring weather all runway ends are below the early snow rejection.
const { airports } = JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url)));
const margin = Number(/above > -([\d.]+)/.exec(tr.alpine.land)[1]);
for (const field of airports) for (const r of field.runways) for (const e of r.ends) {
  const line = tr.snow + snowRise.at(e.x, e.z);
  assert.ok((e.endElevation ?? e.elevation ?? field.elevation) < line - margin, field.icao + ' ' + e.ident);
}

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
    const material = new MeshStandardNodeMaterial();
    material.setupLighting = () => vec3(1);
    const graph = findPort(m).factory(m, key, () => material);
    const inputs = new Map();
    for (const node of [graph.normalNode, graph.setupLighting({})]) node.traverse(n => inputs.set(n.name, n));
    assert.equal(inputs.has('sfRelief'), !!state.alpine);
    // Block-local VarNodes reinitialize these to zero when the normal and lighting stacks read them.
    if (state.alpine?.atlas) {
      assert.ok(inputs.get('sfRelief').isPropertyNode);
      if (state.snow) assert.ok(inputs.get('sfSnow').isPropertyNode);
    }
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
  assert.doesNotMatch(atlas.fragmentShader, /float [dm]fade/);   // no second coat of grain or crowns
  const photo = kind === 'mesh' ? 'uImg, vSfUv' : 'uImgArr, vec3(vSfUv, ' + (kind === 'layer' ? 'uImgLayer' : 'vSfLayer') + ')';
  assert.ok(atlas.fragmentShader.includes('textureLod(' + photo + ', 2.0)'));
  assert.doesNotMatch(prior.fragmentShader, /textureLod\(uImg/);
  assert.equal(build(none, kind, far).fragmentShader, base.fragmentShader);
}

// No tile or clock phase. Both axes repeat an integer number of times when the origin moves.
const f = build(tr, 'batch', true).fragmentShader;
const local = f.slice(f.indexOf('if (img.a > 0.9'), f.indexOf('vec2 dh ='));
assert.doesNotMatch(local, /uTime|textureGrad\(uDetailTex, [^;]*vSfUv|texture\(|dFdx|dFdy/);
assert.match(local, /texels < 3.0 && uTile.y > 1.0/);
assert.match(local, /smoothstep\(0.95, 1.0, avg.a\) \* smoothstep\(2.0, 5.0, min\(edge.x, edge.y\)\)/);
assert.equal(local.match(/textureGrad\(uDetailTex/g).length, 3);
for (const [r, period, distance, footprint] of [[7, 1024, 9600, 28], [8, 256, 3200, 7], [9, 64, 800, 2]]) {
  const turn = 'SF_R' + r;
  const coefficients = local.split(turn + ' = mat2(')[1].split(')')[0].split(', ').map(Number);
  for (const a of coefficients) assert.ok(Number.isInteger(8192 * a / period), turn);
  assert.ok(local.includes(turn + ' * vSfNear / ' + period + '.0'));
  assert.ok(local.includes('sfDist < ' + distance + '.0 && span < ' + footprint + '.0'));
  assert.ok(local.includes(', ' + distance + '.0, sfDist)') && local.includes(', ' + footprint + '.0, span)'));
}
assert.ok(local.indexOf('#if SF_ATLAS > 0 && SF_WATER >= 1') < local.indexOf('textureGrad'));
assert.match(local, /#if SF_ATLAS >= 3 && SF_WATER >= 2/);
assert.match(f, /dFdx\(relief\)/);
const keys = new Set();
terrainMaterialState.ground = [0.7, 0.7];
for (const [deviceClass, cap] of [['software', 0], ['entry', 0], ['phone', 0], ['tablet', 1], ['integrated', 2], ['desktop', 3]]) {
  const { m } = build(await season({ quality: { deviceClass } }), 'mesh', true);
  assert.equal(m.defines.SF_ATLAS, cap);
  assert.equal(m.defines.SF_GROUND_FAR, undefined);
  for (const [level, water] of [['simple', 0], ['medium', 1], ['high', 2]]) {
    setTerrainWaterQuality(level);
    applyWaterDefine(m);
    assert.equal(m.defines.SF_WATER, water);
    if (deviceClass !== 'software' && deviceClass !== 'phone') keys.add(m.customProgramCacheKey());
  }
}
assert.equal(keys.size, 12);
assert.ok(build(alpine, 'mesh', false).m.defines.SF_GROUND_FAR);
console.log('PASS atlas seasonal policy, bounded regional inputs, shared geometry and independent day programs');
