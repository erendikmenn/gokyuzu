// Night air and far city lights (src/world-sf/night_sky.js NIGHT_AIR, night_ground.js SF_NIGHT_STREETS).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseNightFx } from '../src/world-sf/night.js';
import { NIGHT_AIR, NIGHT_SKY_PARS, carryRaw, cityGlow, glowCentres, nightSkyUniforms } from '../src/world-sf/night_sky.js';
import { NIGHT_GROUND_FRAG } from '../src/world-sf/night_ground.js';
import { patchAerialPerspective } from '../src/world-sf/environment-atmosphere.js';

assert.ok(parseNightFx('').air && parseNightFx('').streets && !parseNightFx('?nightfx=0').air && !parseNightFx('?nightfx=-streets').streets);
const glow = (map, x, z) => { const c = nightSkyUniforms(map, new THREE.Vector3(), new THREE.Vector3()).uGlowC.value; glowCentres(map, x, z, c); return cityGlow(map, x, z, c); };
// the city's light in the air: most over the centre, least far out, no steps on the way
const line = Array.from({ length: 200 }, (_, i) => glow('ist', 2500 + i * 500, -2500));
assert.ok(line[0] > 2 * line.at(-1) && line.every((g, i) => g > 0 && g <= 1.2 && (!i || Math.abs(g - line[i - 1]) < 0.1)));
assert.ok(glow('tr', 332000, 112000) > glow('tr', 200000, 180000), 'Ankara glows, the steppe does not'); assert.ok(glow('sf', -1800, -19000) > 0.8);
// the whole country: every large city has its light, and nothing jumps where one of the three lit ones is exchanged for another
for (const [n, x, z] of [['Adana', 576000, 418000], ['Diyarbakır', 1000000, 263000], ['Trabzon', 906000, -75000], ['Lefkoşa', 414000, 632000]]) assert.ok(glow('tr', x, z) > 0.45, n);
const three = () => nightSkyUniforms('tr', new THREE.Vector3(), new THREE.Vector3()).uGlowC.value; let was = three(), now = three(), swaps = 0, worst = 0;
for (let z = -200000; z < 730000; z += 5000) for (let x = -300000; x < 1445000; x += 1000) {
  glowCentres('tr', x, z, now);
  if (x > -300000 && now.some((c, i) => !c.equals(was[i]))) { swaps++; worst = Math.max(worst, Math.abs(cityGlow('tr', x, z, now) - cityGlow('tr', x, z, was))); }
  [was, now] = [now, was];
}
assert.ok(swaps > 100 && worst < 0.02, `${swaps} exchanges, largest step ${worst}`);
// the haze's three numbers (fog bank amount and top, city light) reach the shader as they were set, on the canvas (three turns fog colours into sRGB there) and in a texture
const fog = new THREE.Fog(0), up = (space) => fog.color.getRGB(new THREE.Color(), space);
fog.color.setRGB(0.3, 0.02, 0.21); assert.ok(up(THREE.SRGBColorSpace).b > 0.45, 'three still converts it: that is why'); assert.ok(up(THREE.SRGBColorSpace).r > 0.5);
assert.equal(carryRaw(fog.color), fog.color); for (const space of [THREE.SRGBColorSpace, THREE.LinearSRGBColorSpace]) assert.deepEqual(up(space).toArray(), [0.3, 0.02, 0.21]);
// haze and dome use one colour, so the sea ends in the sky
const p = { sunDir: new THREE.Vector3(0, -1, 0), sunColor: [0, 0, 0], ambient: [0.1, 0.1, 0.1] }, base = NIGHT_AIR.base.map((x) => x.toFixed(6)).join(',');
patchAerialPerspective({ ...p, night: NIGHT_AIR }); assert.ok(THREE.ShaderChunk.fog_pars_fragment.includes(base) && NIGHT_SKY_PARS.includes(NIGHT_AIR.base.join()));
patchAerialPerspective(p); assert.ok(!THREE.ShaderChunk.fog_pars_fragment.includes(base), 'day pages keep theirs');
// (this chunk is outside the block that declares the terrain's gradients: it has to take its own)
assert.ok(!/\bsfG[xy]\b/.test(NIGHT_GROUND_FRAG.replace(/#ifdef SF_NIGHT_WATER[\s\S]*/, '')));
console.log('PASS night air, city glow and far city lights');
