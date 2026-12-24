// Vertex data the shaders read as numbers with a fraction must not lie in memory as unscaled whole numbers: behind Direct3D 11 (every Windows PC)
// Chrome then compiles the program's vertex shader a second time at its first draw, linked ahead or not, and the picture stands still for it
// (ANGLE, D3DVertexExecutable::getSignature; 17-35 ms each on a Radeon).
//   node tests/vertex-numbers.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { asHalves, prepareCityGeometry } from '../src/world-sf/city_material.js';
import { OFF } from '../src/core/switches.js';

const whole = (a) => a && !(a.array instanceof Float32Array) && !a.normalized && !a.isFloat16BufferAttribute;
const WINDOWS = { kind: 'desktop', os: 'windows', engine: 'blink', gpu: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' }, MAC = { kind: 'desktop', os: 'mac', engine: 'blink', gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4)' };

{   // every whole number up to 2,048 is the very same number
  const n = Uint16Array.from({ length: 2049 }, (_, i) => i), a = new THREE.BufferAttribute(n, 1); assert.equal(asHalves(a), a);
  assert.ok(a.isFloat16BufferAttribute && a.array === n, 'the same bytes, no copy');
  for (let i = 0; i <= 2048; i++) assert.equal(THREE.DataUtils.fromHalfFloat(n[i]), i);
  asHalves(a); assert.equal(THREE.DataUtils.fromHalfFloat(n[255]), 255, 'not twice');
  const big = new THREE.BufferAttribute(Uint16Array.of(1, 2049), 1); asHalves(big); assert.deepEqual([...big.array], [1, 2049]); assert.ok(!big.isFloat16BufferAttribute, 'what it cannot hold stays');
  const scaled = new THREE.BufferAttribute(Uint16Array.of(1, 2), 1, true); asHalves(scaled); assert.deepEqual([...scaled.array], [1, 2]);
  assert.equal(asHalves(undefined), undefined);
}

const tile = (layer) => { const g = new THREE.BufferGeometry(), n = layer.length / 2; for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s)); g.setAttribute('uv2', new THREE.BufferAttribute(layer, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true)); g.setIndex([0, 1, 2]); return g; };
{   // a tile of İstanbul or Türkiye, on Windows and elsewhere; one of San Francisco
  const L = [18, 7, 43, 255, 0, 128], g = tile(Uint16Array.from(L)); prepareCityGeometry(g, WINDOWS);
  assert.deepEqual([...g.attributes.aLayer.array].map(THREE.DataUtils.fromHalfFloat), L); assert.ok(!Object.values(g.attributes).some(whole));
  const other = tile(Uint16Array.from(L)); prepareCityGeometry(other, MAC); assert.deepEqual([...other.attributes.aLayer.array], L);
  globalThis.location = { search: '?off=halves' }; const off = tile(Uint16Array.from(L)); prepareCityGeometry(off, WINDOWS); assert.deepEqual([...off.attributes.aLayer.array], L); delete globalThis.location;
  OFF.push({ gpu: /Intel/, off: ['halves'], why: 'test' }); const line = tile(Uint16Array.from(L)); prepareCityGeometry(line, WINDOWS); assert.deepEqual([...line.attributes.aLayer.array], L); OFF.pop();   // (a card's line in the table)
  const gpu = tile(Uint16Array.from(L)); prepareCityGeometry(gpu, {}); assert.deepEqual([...gpu.attributes.aLayer.array], L);   // (three's WebGPU path does not know the mark: city.js asks for nothing there)
  assert.match(readFileSync(new URL('../src/world-sf/city.js', import.meta.url), 'utf8'), /prepareCityGeometry\(mesh\.geometry, ctx\.renderer\?\.isWebGPURenderer \? \{\} : undefined\)/);
  const sf = tile(Float32Array.of(11.9995, 0.4632, 0, 0.5, 34, 1)), was = [...sf.attributes.uv2.array]; prepareCityGeometry(sf, WINDOWS); assert.deepEqual([...sf.attributes.aLayer.array], was);
  // the far tiles' common draw copies the bytes, and has to be told what they are
  const b = new THREE.BatchedMesh(4, 99, 99, new THREE.MeshBasicMaterial()); b.addGeometry(g); assert.deepEqual([...b.geometry.attributes.aLayer.array.slice(0, 6)], [...g.attributes.aLayer.array]);
  assert.match(readFileSync(new URL('../src/world-sf/city.js', import.meta.url), 'utf8'), /slotAdd\(F, geo, nv, ni\)[\s\S]{0,600}aLayer\?\.isFloat16BufferAttribute\) b\.geometry\.attributes\.aLayer\.isFloat16BufferAttribute = true/);
}

{   // nothing made in the code is unscaled whole numbers (an index is not vertex data; a picture's bytes are not either)
  const walk = (d) => readdirSync(new URL(d, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : e.name.endsWith('.js') ? [`${d}${e.name}`] : [])), bad = [];
  for (const f of walk('../src/')) {
    if (f.includes('/ada/')) continue;   // (the first island: not in the game)
    const s = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of s.matchAll(/setAttribute\([^;]*?new THREE\.(?:Instanced)?BufferAttribute\(new (?:Int|Uint)(?:8|16|32)Array\([^;]*?\), \d(, true)?\)/g)) if (!m[1]) bad.push(`${f}: ${m[0].slice(0, 120)}`);
    for (const m of s.matchAll(/new THREE\.(?:Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32)BufferAttribute\([^;]*?\)/g)) if (!/true\)$/.test(m[0]) && !/setIndex\($/.test(s.slice(m.index - 9, m.index))) bad.push(`${f}: ${m[0].slice(0, 120)}`);
    // (an array with a name, made somewhere else in the same file)
    const named = new Set([...s.matchAll(/(\w+) = (?:[^;=]*? : )?new (?:Int|Uint)(?:8|8Clamped|16|32)Array\(/g)].map((m) => m[1]));
    for (const m of s.matchAll(/new THREE\.(?:Instanced)?BufferAttribute\((?:\w+\.)?(\w+), \d(, true)?/g)) if (!m[2] && named.has(m[1]) && !/setIndex\($/.test(s.slice(m.index - 9, m.index))) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, ['../src/world-sf/landmarks.js: new THREE.BufferAttribute(pbr, 4']);   // (there it is the one of the two that holds fractions)
  assert.match(readFileSync(new URL('../src/world-sf/terrain-batch.js', import.meta.url), 'utf8'), /const ij = new Float32Array\(/);
}
console.log('PASS no program is fed whole numbers it would be compiled again for');
