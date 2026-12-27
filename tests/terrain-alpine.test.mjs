// ?terrainExp=alpine: the day material, its region and mission line, never a change to geometry or samplers.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { terrainSeason } from '../src/world-sf/terrain.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState, snowRise } from '../src/world-sf/terrain-material.js';

const season = (value, ctx = {}, snow = true) => terrainSeason({ map: { id: 'tr' }, daylight: true, ...ctx },
  new URLSearchParams(value == null ? '' : { terrainExp: value }), snow);
const spring = { snow: 2130, alpine: null }, none = { snow: 0, alpine: null };
for (const value of [undefined, '1', 'Alpine', '', 'off']) assert.deepEqual(await season(value), spring);
assert.deepEqual(await season('alpine', { daylight: false, night: true }), none);
assert.deepEqual(await season('alpine', { daylight: false, nightK: 1 }), none);
assert.deepEqual(await season(null, { daylight: false }), none);
assert.equal((await season('alpine', { daylight: false })).snow, spring.snow);
assert.deepEqual(await season(null, { map: { id: 'sf' } }), none);
const phone = { quality: { deviceClass: 'phone' } };
assert.deepEqual(await season(null, phone), none);
assert.equal((await season('alpine', phone)).snow, 0);
assert.equal((await season('alpine', { ...phone, air: { snowLine: 100 } })).snow, 100);
assert.equal((await season('alpine', {}, false)).snow, 0);
const tr = await season('alpine'), other = await season('alpine', { map: { id: 'test' } });
assert.equal(tr.snow, spring.snow);
assert.equal(other.snow, 2850);

const build = (state, kind, far) => {
  Object.assign(terrainMaterialState, state);
  const shared = createTerrainShared({ rootMinX: 0, rootMinZ: 0 });
  if (far) shared.uSfAnchor = { value: new THREE.Vector2() };
  const tile = kind === 'layer' ? { uImgArr: { value: null } } : {};
  const m = createTerrainMaterial(shared, tile, kind === 'batch' ? { row: 31 } : null);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  return { ...sh, key: m.customProgramCacheKey(), defines: m.defines };
};
for (const kind of ['mesh', 'layer', 'batch']) for (const far of [false, true]) {
  const base = build(spring, kind, far), alt = build(tr, kind, far), generic = build(other, kind, far);
  assert.equal(new Set([base.key, alt.key, generic.key]).size, 3);
  assert.equal(base.defines.SF_ALPINE, undefined);
  assert.equal(alt.defines.SF_ALPINE, 1);
  assert.ok(!base.vertexShader.includes('vShelter'));
  assert.equal(alt.vertexShader.includes('texelFetch(uGeoShelter, sfTexel'), kind === 'batch');
  assert.equal(alt.vertexShader.includes('attribute float shelter;'), kind !== 'batch');
  assert.equal(alt.vertexShader.replace(/^(?:varying float vShelter;|uniform highp sampler2D uGeoShelter;|attribute float shelter;|vShelter = .*;)\n/gm, ''), base.vertexShader);
  assert.deepEqual(Object.keys(alt.uniforms), Object.keys(base.uniforms));
  assert.ok(!base.fragmentShader.includes('float cliff') && base.fragmentShader.includes('float bare'));
  const f = alt.fragmentShader;
  assert.ok(!f.includes('float bare') && f.includes('float cliff') && f.includes(snowRise.glsl('vSfWorld')));
  assert.ok(!generic.fragmentShader.includes(snowRise.glsl('vSfWorld')));
  assert.ok(f.includes(kind === 'batch' ? 'normalize(sfVertexN)' : 'normalize(vNormal)'));
  assert.equal(f.includes('SF_R2 * vSfNear / 2048.0'), far);
  assert.ok(f.indexOf('float cliff') < f.indexOf('// water: skipped'));
  assert.equal(build(spring, kind, far).fragmentShader, base.fragmentShader);
}
Object.assign(terrainMaterialState, none);
console.log('PASS alpine material opt-in, regional snow and mission lines, mesh, layer and batch variants');
