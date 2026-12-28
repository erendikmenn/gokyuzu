// ?terrainExp=alpine: the day material, its region and mission line, unchanged position and morph.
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

const build = (state, kind, far, regional = false) => {
  Object.assign(terrainMaterialState, state);
  const shared = createTerrainShared({ rootMinX: 0, rootMinZ: 0 });
  if (regional) shared.uRegionView = { value: new THREE.Matrix4().makeRotationY(2.4) };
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
  assert.equal(f.includes('SF_R4 * vSfNear / 2048.0'), far);
  assert.ok(f.includes('dFdx(relief)') && f.includes('normal - mat3(viewMatrix) * sfRelief'));
  assert.ok(f.indexOf('float cliff') < f.indexOf('// water: skipped'));
  const rotated = build(tr, kind, far, true).fragmentShader;
  assert.ok(rotated.includes('vec4(sfWaterN, 0.0) * uRegionView'));
  assert.ok(rotated.includes('normal - sfRelief * mat3(uRegionView)'));
  assert.ok(rotated.includes(kind === 'batch' ? 'uRegionView * vec4(normalize(sfVertexN)' : 'uRegionView * vec4(normalize(vNormal)'));
  assert.equal(rotated.includes('vec4(g.xyz * 255.0 - 128.0, 0.0) * uRegionView'), kind === 'batch');
  assert.equal(build(spring, kind, far).fragmentShader, base.fragmentShader);
}
// The strongest possible cold bias must still melt before both height shortcuts. Channel deviations are ±0.5,
// shelter is signed, and the horizontal part of a unit normal has length at most 1.
const f = tr.alpine.land;
const numbers = (re) => { const m = re.exec(f); assert.ok(m, String(re)); return m.slice(1).map(Number); };
const [east, south, hollow] = numbers(/dot\(up.xz, vec2\(([\d.]+), (-[\d.]+)\)\) \+ hollow \* ([\d.]+)/);
const [b, g] = numbers(/drift.b \* ([\d.]+) \+ drift.g \* ([\d.]+)/);
const [cracks, light, gain] = numbers(/cracks \* ([\d.]+) \+ clamp\(l - 0.12, -0.12, ([\d.]+)\) \* ([\d.]+)/);
const [fade] = numbers(/cover = smoothstep\(-([\d.]+)/);
const maxRise = Math.hypot(east, south) + hollow + 0.5 * (b + g + cracks) + light * gain + fade;
assert.ok(east > 0 && south < 0 && hollow > 0, 'east, north and hollows are colder');
for (const re of [/SF_SNOW - ([\d.]+)/, /above > -([\d.]+)/, /float above = -([\d.]+)/]) assert.ok(numbers(re)[0] >= maxRise);

// No tile input or clock. Re-anchoring a pattern at the next 8 km corner must shift it by whole repeats on both axes.
const anchored = build(tr, 'batch', true).fragmentShader;
assert.doesNotMatch(f, /uTime|vSfUv|texture\(/);
assert.equal(f.match(/textureGrad\(uDetailTex/g).length, 4);
for (const [name, period, cutoff] of [['SF_R4', 2048, 0], ['SF_R5', 512, 8500], ['SF_R6', 128, 2400], ['', 32, 500]]) {
  const turn = name ? name + ' * ' : '';
  assert.ok(anchored.includes(turn + 'vSfNear / ' + period + '.0 + fract(' + turn + 'uSfAnchor / ' + period + '.0)'));
  const matrix = name ? f.split(name + ' = mat2(')[1].split(')')[0].split(', ').map(Number) : [1, 0, 0, 1];
  for (const a of matrix) assert.ok(Number.isInteger(8192 * a / period));
  if (cutoff) assert.ok(f.includes('sfDist < ' + cutoff + '.0') && f.includes(', ' + cutoff + '.0, sfDist)'));
}
Object.assign(terrainMaterialState, none);
console.log('PASS alpine material opt-in, regional snow and mission lines, mesh, layer and batch variants');
