// Night look (docs/visual/gece.md): the switches and backend gates that decide which programs a night page builds.
// - airport lights: the night candela variant only on WebGL; on the node backends the material keeps the key its port
//   is registered under ('apt-lights')
// - terrain: land light and water reflections are independent defines with their own cache keys (4 combinations)
// - the night light asset pair is checked before any upload (bad box / size mismatch → the black fallback stays)
// - the night city windows reach the ?mapexp building material too
// Run: node tests/night.test.mjs (no framework: prints a PASS/FAIL table, exits 1 on failure).
import * as THREE from 'three';
import { NIGHTFX, parseNightFx } from '../src/world-sf/night.js';
import { buildLights } from '../src/world-sf/airports_lights.js';
import { createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { nightPairError } from '../src/world-sf/night_ground.js';
import { materialKey } from '../src/core/node-ports.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

// ---- airport lights: backend gate
const meta = { origin: [0, 0], icao: 'TEST', radius: 100 };
const A = {
  'lights.pos': new Float32Array([0, 0, 0, 10, 0, 0]), 'lights.type': new Uint8Array([0, 12]), 'lights.hdg': new Float32Array([-1, 90]),
  'lights.param': new Float32Array([0, 0]), 'lights.mode': new Uint8Array([0, 0]),
};
const terrain = { getHeight: () => 0 };
const keyOf = (ctx) => materialKey(buildLights(meta, A, { terrain, ...ctx }).material);
check('apt: WebGPU night → port key apt-lights', keyOf({ nightK: 1, renderer: { isWebGPURenderer: true } }) === 'apt-lights',
  keyOf({ nightK: 1, renderer: { isWebGPURenderer: true } }));
check('apt: WebGL night → apt-lights-night', keyOf({ nightK: 1, renderer: {} }) === 'apt-lights-night');
check('apt: day → apt-lights', keyOf({ nightK: 0, renderer: {} }) === 'apt-lights');
{
  const m = buildLights(meta, A, { terrain, nightK: 1, renderer: {} }).material;
  check('apt night: near-field radius capped', /px = min\(px, uMinPx \* 40\.0\)/.test(m.vertexShader));
  const day = buildLights(meta, A, { terrain, nightK: 0, renderer: {} }).material;
  // the day / nightfx=0 program keeps the staging beam expression (no epsilon outside APT_NIGHT)
  const legacy = day.vertexShader.split('#else').slice(1).join('#else');
  check('apt day: staging beam expression', /float c = dot\(normalize\(vec3\(toCam\.x, 0\.0, toCam\.z\)\), d\);/.test(legacy));
}

// ---- terrain: 4 combinations of ground / water
const shared = {}, tile = {};
const keys = new Set();
for (const night of [0, 1, 2, 3]) {
  terrainMaterialState.night = night;
  const m = createTerrainMaterial(shared, tile);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  const land = 'SF_NIGHT_LAND' in m.defines, water = 'SF_NIGHT_WATER' in m.defines;
  check(`terrain night=${night}: defines`, land === !!(night & 1) && water === !!(night & 2), JSON.stringify(m.defines));
  check(`terrain night=${night}: light map sampler`, sh.fragmentShader.includes('uniform sampler2D uNightTex') === night > 0);
  if (night) check(`terrain night=${night}: samples clipped to the box`, sh.fragmentShader.includes('sfNightIn(uv)'));
  keys.add(m.customProgramCacheKey());
}
terrainMaterialState.night = 0;
check('terrain: 4 distinct program keys', keys.size === 4, [...keys].join(' '));

// ---- nightfx parsing for the two terrain parts
{
  const w = parseNightFx('?nightfx=water'), g = parseNightFx('?nightfx=-ground');
  check('nightfx=water: water on, ground off', w.water && !w.ground);
  check('nightfx=-ground: water stays on', g.water && !g.ground);
}

// ---- asset pair validation
check('pair ok', nightPairError({ box: [-1, -1, 1, 1], size: 2048 }, 2048, 2048) === '');
check('pair: 3-element box', nightPairError({ box: [0, 0, 1], size: 2048 }, 2048, 2048) !== '');
check('pair: zero-width box', nightPairError({ box: [0, 0, 0, 1], size: 2048 }, 2048, 2048) !== '');
check('pair: NaN in box', nightPairError({ box: [0, NaN, 1, 1] }, 2048, 2048) !== '');
check('pair: missing box', nightPairError({ size: 2048 }, 2048, 2048) !== '');
check('pair: size mismatch', nightPairError({ box: [0, 0, 1, 1], size: 2048 }, 4, 4) !== '');
check('pair: not square', nightPairError({ box: [0, 0, 1, 1] }, 2048, 1024) !== '');

// ---- mapexp buildings take the city's night defines
{
  const src = (await import('node:fs')).readFileSync(new URL('../src/world-sf/mapexp.js', import.meta.url), 'utf8');
  check('mapexp: city defines propagated + in key', /m\.defines = \{ \.\.\.\(m\.defines \|\| \{\}\), \.\.\.cityMaterial\.defines \}/.test(src) && /\+ cityKey;/.test(src));
}
void NIGHTFX;

let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  — ' + r.detail : ''}`); }
console.log(`\n${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);
