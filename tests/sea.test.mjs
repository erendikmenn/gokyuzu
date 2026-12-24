// The seas' colours by day (src/world-sf/sea.js) and the water programs that use them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { seaColours, seaLook, GLINT_FAR } from '../src/world-sf/sea.js';
import { DAY_GRADE, GROUND_ORDER, SKY_ORDER } from '../src/world-sf/environment-atmosphere.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { createHorizonRing } from '../src/world-sf/terrain-horizon.js';

const turquoise = ({ shallow }) => shallow[1] / shallow[0];
assert.ok(turquoise(seaColours('tr', 290000)) > 2 * turquoise(seaColours('tr', 0)), 'turquoise shallows belong to the Aegean');
assert.deepEqual(seaColours('tr', 0), seaColours('ist')); assert.ok(turquoise(seaColours('sf')) < 2.2, 'the Bay is grey-green');
for (let z = 0; z < 300000; z += 1500) {
  const a = seaColours('tr', z), b = seaColours('tr', z + 1500);
  for (const k of ['deep', 'ocean', 'shallow']) a[k].forEach((v, i) => assert.ok(Math.abs(v - b[k][i]) < 0.0016, 'no visible step from sea to sea'));
}
// the whole country (km east, km south of Galata): each sea its colour, Lake Van its own, no step on the way anywhere
const at = (x, z) => seaColours('tr', z * 1000, x * 1000);
for (const [x, z] of [[-66, 42], [100, -83], [458, -100], [906, -90], [1037, -152]]) assert.deepEqual(at(x, z), seaColours('ist'), `Marmara and Black Sea ${x}, ${z}`);
for (const [x, z] of [[-261, 232], [164, 480], [501, 473], [485, 621], [405, 591]]) assert.deepEqual(at(x, z), at(-155, 291), `Aegean and Mediterranean ${x}, ${z}`);
for (const k of ['deep', 'shallow']) assert.ok(at(1206, 149)[k][1] > 1.1 * Math.max(at(-155, 291)[k][1], at(0, 0)[k][1]), 'Lake Van is brighter than either');
for (let x = -300; x < 1445; x += 6) for (let z = -205; z < 730; z += 6) for (const b of [at(x + 1.5, z), at(x, z + 1.5)]) {
  const a = at(x, z);
  for (const k of ['deep', 'ocean', 'shallow']) for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[k][i] - b[k][i]) < 0.0026, `step at ${x}, ${z}`);
}

const tex = new THREE.Texture(), tile = () => ({ uImg: { value: tex }, uImgXform: { value: new THREE.Vector4() }, uTile: { value: new THREE.Vector4(4, 1, 0, 0) }, uMorph: { value: 0 } });
const shared = createTerrainShared({ depthTex: tex, waveTex: tex, detailTex: tex, rootMinX: 0, rootMinZ: 0, rootSize: 1 });
const compile = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
terrainMaterialState.sea = null;
const old = createTerrainMaterial(shared, tile());
terrainMaterialState.sea = seaLook(DAY_GRADE);
const now = createTerrainMaterial(shared, tile());
assert.ok(!compile(old).includes('radiance *= mix(SF_SEA_SKY') && !old.defines.SF_SEA_ROUGH);
assert.ok(compile(now).includes('radiance *= mix(SF_SEA_SKY') && now.defines.SF_SEA_ROUGH && now.customProgramCacheKey() !== old.customProgramCacheKey());
const ring = (sea) => createHorizonRing({ rootMinX: 0, rootMinZ: 0, rootSize: 1, waveUniform: { value: tex }, sea }).material;
const far = ring({ ...seaLook(DAY_GRADE), uWaterOcean: shared.uWaterOcean });
assert.equal(far.userData.uniforms.uWaterOcean, shared.uWaterOcean, 'the far ring takes the tiles\' colour');
assert.ok(compile(far).includes('uWaterOcean, hzOcean') && !compile(ring(null)).includes('uWaterOcean'));
for (const m of [now, far]) assert.ok(compile(m).includes(`/ ${GLINT_FAR.toFixed(1)}, 4.0`), 'the sun\'s mirror image fades with distance'); assert.ok(!compile(old).includes('reflectedLight.directSpecular *='));
// WebGL: everything that stands on the ground, the ground (only where it is nearer), the sky; the ground's depth never reaches the sky's (the far plane), or the horizon's edge pixels are lost
assert.ok(GROUND_ORDER < SKY_ORDER && GROUND_ORDER > 100, 'after every other opaque part (render orders up to 21)');
for (const m of [old, now, far, ring(null)]) assert.equal(m.depthFunc, THREE.LessDepth, 'at equal depth the ground gives way');
for (const m of [old, now, far, ring(null)]) assert.match(compile(m), /#include <logdepthbuf_fragment>\s+#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\s+gl_FragDepth = min\(gl_FragDepth, 0\.9999998\);/);
const src = (f) => fs.readFileSync(new URL('../src/world-sf/' + f, import.meta.url), 'utf8');
assert.match(src('environment.js'), /dome\.renderOrder = renderer\.isWebGPURenderer \? -1000 : SKY_ORDER;/); assert.match(src('environment.js'), /if \(!renderer\.isWebGPURenderer\) skyMat\.defines = \{ \.\.\.skyMat\.defines, SF_SKY_FAR: 1 \};/);
assert.match(src('terrain.js'), /groundOrder = renderer\.isWebGPURenderer \? 0 : GROUND_ORDER;/);
for (const [f, line] of [['terrain.js', 'ring.renderOrder = groundOrder;'], ['terrain.js', 'mesh.renderOrder = groundOrder;'], ['terrain-batch.js', 'mesh.renderOrder = GROUND_ORDER;']]) assert.ok(src(f).includes(line), f + ': ' + line);
// the foot of a seawall (KSFO, before 28R): on the finest tiles what rises from the sea is land also where the triangle is flatter than the steep rule asks
for (const m of [old, now]) assert.ok(compile(m).includes('if (uTile.x < 4.5 && vSfWorld.y < 6.0) a = max(a, smoothstep(0.03, 0.08, faceSlope) * smoothstep(0.05, 0.25, vSfWorld.y));'), 'no row of teeth along the wall');
terrainMaterialState.sea = null;
// a wave octave is left out exactly where its weight has reached zero, in both renderers: the picture has no step there
const gl = compile(old), tsl = fs.readFileSync(new URL('../src/world-sf/node/terrain.js', import.meta.url), 'utf8');
for (const [from, to] of [[900, 3500], [60, 350]]) {
  assert.match(gl, new RegExp(`if \\(dist < ${to}\\.0\\) s \\+= .*smoothstep\\(${from}\\.0, ${to}\\.0, dist\\)\\);`));
  assert.match(tsl, new RegExp(`If\\(d\\.lessThan\\(${to}\\)[\\s\\S]{0,260}smoothstep\\(${from}, ${to}, d\\)`));
}
console.log('PASS sea colours by map, no steps, water programs keyed apart, far ring matches');
