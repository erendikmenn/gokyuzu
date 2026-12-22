// src/core/smooth-shadows.js: three's noise-turned PCF samples give way to a fixed tent; the other filters and the point light keep
// their text. A three.js upgrade that changes the chunk shows up here. The tent's weights are checked against the area they stand for.
import assert from 'node:assert/strict';
import * as THREE from 'three';
const original = THREE.ShaderChunk.shadowmap_pars_fragment;
const { smoothShadows } = await import('../src/core/smooth-shadows.js');
const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
assert.notEqual(chunk, original, 'the 2D PCF filter is replaced');
assert.equal(chunk.split('interleavedGradientNoise( gl_FragCoord.xy )').length, original.split('interleavedGradientNoise( gl_FragCoord.xy )').length - 1, 'only that one');
assert.ok(chunk.indexOf('vec2 mapSize') > chunk.indexOf('SHADOWMAP_TYPE_PCF') && chunk.indexOf('vec2 mapSize') < chunk.indexOf('SHADOWMAP_TYPE_VSM'));
assert.equal(smoothShadows('void main() {}'), 'void main() {}', 'an unknown chunk is left alone');

// one dimension: two bilinear reads must give the tent's three weights … ((1-f)² , 2 + 2f - 2f², f²)/4 on four texels at most
const tap = (row, x) => { const p = x - 0.5, i = Math.floor(p), k = p - i; return row(i) * (1 - k) + row(i + 1) * k; };   // x in texels
const tent = (row, x) => { const c = Math.floor(x + 0.5), f = x + 0.5 - c, w0 = 3 - 2 * f, w1 = 1 + 2 * f; return (w0 * tap(row, c - 1.5 + (2 - f) / w0) + w1 * tap(row, c + 0.5 + f / w1)) / 4; };
for (const x of [10, 10.2, 10.5, 10.77, 11]) assert.ok(Math.abs(tent(() => 1, x) - 1) < 1e-12, 'weights add up to one');
let last = tent((i) => +(i >= 10), 5);
for (let x = 5; x < 15; x += 0.01) {
  const v = tent((i) => +(i >= 10), x);
  assert.ok(v >= last - 1e-12 && v - last < 0.006, `edge rises evenly at ${x}`); last = v;
}
assert.ok(Math.abs(tent((i) => +(i >= 10), 10) - 0.5) < 1e-12, 'half shadow on the edge: no shift');
console.log('PASS shadow edges without grain');
