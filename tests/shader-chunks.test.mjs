// three.js shader-patch anchors: every chunk / GLSL string the game patches into three's built-in materials must still
// exist in the installed three. A renamed or rewritten chunk makes `shader.fragmentShader.replace('#include <x>', …)`
// a silent no-op (the effect just disappears, no compile error), so a three upgrade is checked here first.
// Covers: `.replace('#include <x>', …)` and literal GLSL anchors in onBeforeCompile patches, `THREE.ShaderChunk.x`
// reads and the chunks src/world-sf/environment-atmosphere.js overwrites globally, `#include <x>` in the game's own
// ShaderMaterials, and the three-internal GLSL names the injected code reads or writes.
// Run: node tests/shader-chunks.test.mjs (no framework: prints a PASS/FAIL table, exits 1 on failure).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

// all of three's GLSL: chunks + the ShaderLib programs (where the `#include <x>` lines of a built-in material live)
const chunks = THREE.ShaderChunk;
const libText = Object.values(THREE.ShaderLib).map((s) => `${s.vertexShader}\n${s.fragmentShader}`).join('\n');
const allGlsl = `${libText}\n${Object.values(chunks).join('\n')}`;

const files = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n.endsWith('.js')) files.push(p);
  }
})(path.join(ROOT, 'src'));

const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const lineOf = (text, i) => text.slice(0, i).split('\n').length;
const STR = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|\x60((?:[^\x60\\$]|\\.)*)\x60)`;
let patched = 0, own = 0;
const overwritten = new Set();
// patches on top of the game's own shader patches: file → the files whose injected GLSL it patches
const LAYERED = {
  'src/maps/world/city-foundation.js': ['src/world-sf/city_material.js'],
  'src/world-sf/mapexp.js': ['src/world-sf/city_material.js'],
  'src/world-sf/terrain-material.js': ['src/world-sf/terrain-atlas.js', 'src/world-sf/terrain-alpine.js'],
};
const codeOf = (f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

for (const f of files) {
  const text = readFileSync(f, 'utf8');
  const patches = /onBeforeCompile|ShaderChunk|ShaderMaterial/.test(text);
  if (!patches) continue;

  // 1. string anchors of .replace(…) (regex replaces and the game's own placeholders are not three's)
  for (const m of text.matchAll(new RegExp(String.raw`\.replace(?:All)?\(\s*${STR}`, 'g'))) {
    const s = m[1] ?? m[2] ?? m[3];
    const at = `${rel(f)}:${lineOf(text, m.index)}`;
    const inc = /^#include <(\w+)>$/.exec(s);
    if (inc) {
      patched++;
      check(`${at} replace #include <${inc[1]}>`, chunks[inc[1]] !== undefined && libText.includes(s), chunks[inc[1]] === undefined ? 'no such ShaderChunk' : 'not in any ShaderLib program');
    } else if (/[;(]/.test(s)) {
      patched++;
      // (a patch layered on the game's own patch: the anchor is GLSL the game injects itself, so it must be in the
      // layered-on file's code, comments stripped; only the known layers in LAYERED)
      // or (the batched terrain variant over terrain-material.js's own GLSL) in this file's code outside any replace anchor
      const rest = codeOf(f).replace(new RegExp(String.raw`\.replace(?:All)?\(\s*${STR}`, 'g'), '');
      const own = !allGlsl.includes(s) && ((LAYERED[rel(f)] || []).some((g) => codeOf(path.join(ROOT, g)).includes(s)) || rest.includes(s));
      check(`${at} replace '${s.slice(0, 48)}'${own ? ' (game GLSL)' : ''}`, allGlsl.includes(s) || own, 'anchor text not found in three GLSL or the game\'s own injected GLSL');
    }
  }
  // 2. reads of THREE.ShaderChunk.x / ShaderChunk['x'] and global overwrites ShaderChunk.x = …
  for (const m of text.matchAll(/ShaderChunk(?:\.(\w+)|\[\s*'(\w+)'\s*\])/g)) {
    const name = m[1] || m[2];
    check(`${rel(f)}:${lineOf(text, m.index)} ShaderChunk.${name}`, typeof chunks[name] === 'string');
  }
  for (const m of text.matchAll(/\b(?:C_|ShaderChunk)\[\s*'(\w+)'\s*\]\s*=[^=]|\b(?:C_|ShaderChunk)\.(\w+)\s*=[^=]/g)) {
    const name = m[1] || m[2];
    if (name in Object.prototype) continue;
    check(`${rel(f)}:${lineOf(text, m.index)} overwrite ShaderChunk.${name}`, typeof chunks[name] === 'string');
    overwritten.add(name);
  }
  // 3. #include <x> in the game's own shaders (ShaderMaterial GLSL and injected code): the chunk must exist
  for (const m of text.matchAll(/#include <(\w+)>/g)) {
    own++;
    if (typeof chunks[m[1]] !== 'string') check(`${rel(f)}:${lineOf(text, m.index)} #include <${m[1]}>`, false, 'no such ShaderChunk');
  }
}
check(`found the patches (${patched} replace anchors, ${own} includes)`, patched >= 40 && own >= 150);

// 4. three-internal GLSL names the injected code relies on (declared by three's programs, not by the game)
const INTERNALS = [
  ['totalEmissiveRadiance', 'landmarks far LOD, city night windows'],
  ['material.specularColorBlended', 'terrain / horizon water specular'],
  ['material.specularF90', 'terrain / horizon water specular'],
  ['getSunLightInfo( sunLight, directLight );', 'terrain baked sun visibility'],
  ['getDirectionalLightInfo( directionalLight, directLight );', 'terrain baked sun visibility'],
  ['vFragDepth', 'airport pavement log-depth bias'],
  ['vIsPerspective', 'airport pavement log-depth bias'],
  ['logDepthBufFC', 'airport pavement log-depth bias'],
  ['vViewPosition', 'city / rotor / ada terrain normals'],
  ['faceDirection', 'ada terrain bump'],
  ['totalDiffuse', 'F-16 canopy output'],
  ['totalSpecular', 'F-16 canopy output'],
  ['vMapUv', 'ada runway markings'],
  ['objectNormal', 'landmark rope widening'],
  ['mvPosition', 'aerial perspective fog_vertex'],
  ['vFogDepth', 'fog chunks (game ShaderMaterials with fog: true)'],
];
for (const [name, use] of INTERNALS) check(`three GLSL declares ${name}`, allGlsl.includes(name), use);

// 5. chunks the game overwrites wholesale (environment-atmosphere.js) replace three's own text: when three changes that
// text, the game's copy silently drops the change. Pinned by hash: on a mismatch, diff the chunk against the previous
// three and carry the change into the game's version, then update the hash here.
const PINNED = { fog_pars_vertex: 'b12df3947710', fog_vertex: '5c31d4ed709c', fog_pars_fragment: '0c3c99c80298', fog_fragment: 'c9704277a412', tonemapping_fragment: 'ae44bb628d4c',
  lights_fragment_begin: 'bdda0f3b6fae',   // (dark-lights.js: three's own text with a guard in its point and spot loops)
  shadowmap_pars_fragment: 'c5f627a93a7b',   // (smooth-shadows.js: three's own text with another 2D filter)
  shadowmap_vertex: 'fc9bee9bbde0' };        // (near-shadows.js: the place under the sun seen from the camera)
const sha = (t) => createHash('sha1').update(t).digest('hex').slice(0, 12);
for (const name of overwritten) check(`overwritten chunk ${name} unchanged in three (sha1 ${PINNED[name] || '?'})`, PINNED[name] && sha(chunks[name] || '') === PINNED[name], `three's text is now sha1 ${sha(chunks[name] || '')}`);
check('every pinned chunk overwrite was found (five of the aerial perspective, one of the lights, two of the shadows)', overwritten.size === Object.keys(PINNED).length);

const fails = rows.filter((r) => !r.ok);
for (const r of rows) if (!r.ok || process.argv.includes('-v')) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? `  (${r.detail})` : ''}`);
console.log(`shader-chunks: three ${THREE.REVISION}, ${rows.length - fails.length}/${rows.length} checks pass`);
process.exit(fails.length ? 1 : 0);
