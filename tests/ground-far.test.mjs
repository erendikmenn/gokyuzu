// Crowns, field patches and summit snow of the day look (src/world-sf/terrain-material.js SF_GROUND_FAR / SF_SNOW).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState, SNOW_LINE, snowRise, SNOW_GAIN, SNOW_LIT, ROCK } from '../src/world-sf/terrain-material.js';

const tex = new THREE.Texture(), tile = () => ({ uImg: { value: tex }, uImgXform: { value: new THREE.Vector4() }, uTile: { value: new THREE.Vector4(4, 1, 0, 0) }, uMorph: { value: 0 } });
const shared = createTerrainShared({ depthTex: tex, waveTex: tex, detailTex: tex, rootMinX: 0, rootMinZ: 0, rootSize: 1 });
const make = (ground, snow) => { Object.assign(terrainMaterialState, { ground, snow }); return createTerrainMaterial(shared, tile()); };
const plain = make(null, 0), both = make([0.6, -0.8], 2130), one = make([0.6, -0.8], 0);
assert.ok(!('SF_GROUND_FAR' in plain.defines) && !('SF_SNOW' in plain.defines), 'phones and the classic look keep their program');
assert.equal(both.defines.SF_GROUND_SUN, 'vec2(0.6000,-0.8000)'); assert.equal(both.defines.SF_SNOW, '2130.0');
assert.equal(new Set([plain, both, one].map((m) => m.customProgramCacheKey())).size, 3, 'a program each');
const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; both.onBeforeCompile(sh);
const at = (s) => { const i = sh.fragmentShader.indexOf(s); assert.ok(i > 0, s); return i; };
assert.ok(at('vec2 sfGx = dFdx') < at('#if defined(SF_GROUND_FAR)') && at('#ifdef SF_SNOW') < at('  // water: skipped for pure-land fragments'), 'gradients first, land before water');
// the line over the whole country (m): white tops on the high mountains, none on the plateaus and in the towns
const line = (x, z) => SNOW_LINE + snowRise.at(x * 1000, z * 1000);
for (const [n, h, x, z] of [['Uludağ', 2543, 24, 106], ['Erciyes', 3917, 571, 245], ['Demirkazık', 3756, 552, 324], ['Medetsiz', 3524, 510, 378], ['Kaçkar', 3931, 1030, -75], ['Süphan', 4058, 1210, 114],
  ['Ağrı', 5137, 1321, 3], ['Cilo', 4135, 1343, 256]]) assert.ok(h > line(x, z) + 200, `${n}: ${Math.round(line(x, z))} m`);
for (const [n, h, x, z] of [['Erzurum', 1900, 1056, 27], ['Kars', 1770, 1198, -78], ['Ardahan plateau', 2200, 1165, -120], ['Van', 1700, 1268, 152], ['Tekir pass, Erciyes', 2200, 575, 240]]) assert.ok(h < line(x, z) - 400, `${n}: ${Math.round(line(x, z))} m`);
for (let x = -300; x < 1445; x += 5) for (let z = -205; z < 730; z += 5) assert.ok(snowRise.at(x * 1000, z * 1000) >= 0);   // (the shaders skip what is lower than SF_SNOW - 770)
assert.ok(sh.fragmentShader.includes(snowRise.glsl('vSfWorld')));
// where the shaders stop looking for snow none can be left, or it would end on a level line: the lowest patch the numbers in the shader allow
{
  const f = sh.fragmentShader, num = (re) => { const m = re.exec(f); assert.ok(m, String(re)); return m.slice(1).map(Number); };
  const [stop] = num(/if \(above > -(\d+)\.0\)/), [low] = num(/if \(vSfWorld\.y > SF_SNOW - (\d+)\.0\)/), [fade, , b, g] = num(/smoothstep\(-(\d+)\.0, (\d+)\.0, above \+ sn\.x \* (\d+)\.0 \+ sn\.y \* (\d+)\.0\)/), [top, gain] = num(/min\(l - 0\.12, ([\d.]+)\) \* (\d+)\.0;/);
  assert.ok(stop >= fade + 0.5 * (b + g), `${stop} m`); assert.ok(low >= stop + top * gain, `${low} m`);
}
// snow in the light is white (as bright as the camera's curve lets it be, never warmer than the light on it), its shadow keeps the sky's colour; other ground is left alone
assert.ok(at('if (sfSnow > 0.0) outgoingLight *=') < at('#include <opaque_fragment>'), 'after the light, before haze and film');
{ const o = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; make([0.6, -0.8], 0).onBeforeCompile(o); assert.ok(!o.fragmentShader.includes('outgoingLight *=')); }
{ const lit = (c) => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, t = Math.min(1, Math.max(0, (l - SNOW_LIT[0]) / (SNOW_LIT[1] - SNOW_LIT[0]))), k = t * t * (3 - 2 * t); return c.map((v, i) => v * (1 + (SNOW_GAIN[i] - 1) * k)); };
  const sun = lit([0.62, 0.55, 0.46]), shade = [0.075, 0.095, 0.14]; assert.ok(sun[0] <= sun[1] * 1.02 && sun[1] <= sun[2] * 1.04 && sun[1] > 0.85, sun.join()); assert.deepEqual(lit(shade), shade); }
// steep ground sheds it: nothing below the slope where the shader begins to look, whatever the noise says; mostly bare from 41 degrees on
{ const f = sh.fragmentShader, stop = Number(/if \(up\.y < ([\d.]+)\)/.exec(f)[1]), from = Number(/\* smoothstep\(([\d.]+), [\d.]+, 1\.0 - up\.y\) \* snow/.exec(f)[1]);
  assert.ok(Math.abs(1 - stop - from) < 1e-9 && 1 - Math.cos(41 * Math.PI / 180) > (ROCK[0] + ROCK[1]) / 2 && 1 - Math.cos(25 * Math.PI / 180) < from, `${stop} ${from}`); }
Object.assign(terrainMaterialState, { ground: null, snow: 0 });
console.log('PASS far ground detail and snow: own programs, off where not asked for');
