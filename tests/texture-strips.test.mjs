// A large compressed picture goes up in strips (src/core/texture-strips.js): every block once and in its place, within the budget of
// a step, three's callback only at the end; what cannot be cut goes up whole.
//   node tests/texture-strips.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { textureStrips, STRIP_BYTES } from '../src/core/texture-strips.js';

const MB = 1 << 20;
function setup({ broken = false } = {}) {
  const props = new WeakMap(), log = [];
  const gl = { TEXTURE0: 1, TEXTURE_2D: 2, compressedTexSubImage2D(target, level, x, y, w, h, format, data) { if (broken) throw Error('driver'); log.push({ level, x, y, w, h, format, data, tex: renderer.bound }); } };
  const renderer = {
    isWebGLRenderer: true, bound: null, getContext: () => gl, extensions: { get: (n) => ({ COMPRESSED_RGBA_BPTC_UNORM_EXT: 111, COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT: 222, COMPRESSED_RGB_S3TC_DXT1_EXT: 333, n }) },
    state: { activeTexture() {}, bindTexture(t, x) { this.b = x; renderer.bound = x; } },
    properties: { get(o) { if (!props.has(o)) props.set(o, {}); return props.get(o); } },
    initTexture(t) { const p = this.properties.get(t); p.__webglTexture = this.properties.get(t.source).tex ||= {}; if (t.source.dataReady !== false) log.push({ whole: t.name }); t.onUpdate?.(t); },
  };
  return { renderer, log };
}
/** A picture of size s with all its levels; every block row carries its own number. */
function picture(name, s, block = 16, colorSpace = THREE.NoColorSpace) {
  const mipmaps = []; let n = 0;
  for (let w = s; w >= 1; w >>= 1) { const rows = Math.ceil(w / 4), size = rows * block, shared = new Uint8Array(rows * size + 8), data = shared.subarray(8); for (let r = 0; r < rows; r++) data.fill(++n % 251, r * size, (r + 1) * size); mipmaps.push({ width: w, height: w, data }); }
  const t = new THREE.CompressedTexture(mipmaps, s, s, block === 16 ? THREE.RGBA_BPTC_Format : THREE.RGB_S3TC_DXT1_Format); t.name = name; t.colorSpace = colorSpace; t.needsUpdate = true;
  return t;
}
const sum = (a) => a.reduce((n, e) => n + (e.data ? e.data.byteLength : 0), 0);

{ // a 4096² picture
  const { renderer, log } = setup(), t = picture('skin_normal', 4096), levels = t.mipmaps, total = levels.reduce((n, m) => n + m.data.byteLength, 0); let told = 0;
  t.onUpdate = () => { told++; t.mipmaps = []; };   // (its levels are dropped once it is up)
  const q = textureStrips(renderer, [t]); let steps = 0, more = true;
  while (more) { const n = log.length; more = q.step(); steps++; assert.ok(sum(log.slice(n)) <= STRIP_BYTES, `step ${steps}: ${sum(log.slice(n))}`); assert.equal(told, more ? 0 : 1, 'told at the end only'); assert.equal(q.left, more ? 1 : 0); }
  assert.equal(steps, Math.ceil(total / STRIP_BYTES)); assert.equal(sum(log), total);
  assert.ok(log.every((e) => e.format === 111 && e.tex === renderer.properties.get(t).__webglTexture && t.source.dataReady));
  levels.forEach((m, i) => {   // each level whole, its rows in place
    const own = log.filter((e) => e.level === i); let y = 0;
    for (const e of own) { assert.deepEqual([e.x, e.y, e.w], [0, y, m.width]); assert.ok(e.y % 4 === 0 && (e.h % 4 === 0 || e.y + e.h === m.height)); y += e.h; }
    assert.equal(y, m.height); assert.deepEqual(Buffer.concat(own.map((e) => e.data)), Buffer.from(m.data));
  });
}
{ // small ones share a step; a large one that cannot be cut goes alone; one that is up already is left out
  const { renderer, log } = setup(), image = (name, s) => { const t = new THREE.Texture({ width: s, height: s }); t.name = name; return t; };
  const up = image('up', 512); renderer.properties.get(up).__webglTexture = {};
  const q = textureStrips(renderer, [image('a', 256), up, image('b', 256), image('big', 2048), image('c', 256), picture('small', 1024, 8)]), said = [];
  for (let more = true; more;) { const n = log.length; more = q.step(); said.push(log.slice(n).map((e) => e.whole).join('+')); }
  assert.deepEqual(said, ['a+b', 'big', 'c+small']);
}
{ // the view is about to draw it: the rest now
  const { renderer, log } = setup(), t = picture('cockpit_atlas', 4096, 8, THREE.NoColorSpace), rest = picture('later', 4096, 8), q = textureStrips(renderer, [t, rest]);
  q.step(); q.finish(); assert.equal(sum(log), sum(t.mipmaps)); assert.equal(q.left, 1); assert.ok(log.every((e) => e.format === 333)); q.finish(); assert.equal(q.left, 1, 'nothing begun: nothing done');
}
{ // two of three's textures, one on the card: filled once
  const { renderer, log } = setup(), a = picture('a', 4096), b = a.clone(); let told = 0; b.onUpdate = () => told++;
  const q = textureStrips(renderer, [a, b]); while (q.step());
  assert.equal(sum(log), sum(a.mipmaps)); assert.equal(told, 1); assert.ok(renderer.properties.get(b).__webglTexture === renderer.properties.get(a).__webglTexture);
}
{ // display colours: the card's sRGB format
  const { renderer, log } = setup(), q = textureStrips(renderer, [picture('skin_color', 4096, 16, THREE.SRGBColorSpace)]); while (q.step());
  assert.ok(log.length > 1 && log.every((e) => e.format === 222));
}
{ // thrown away half way (another aircraft was chosen): nothing more goes up, least of all into what is bound then
  const { renderer, log } = setup(), t = picture('gone', 4096), next = picture('next', 4096), q = textureStrips(renderer, [t, next]); let told = 0; t.onUpdate = () => told++;
  q.step(); const n = log.length; delete renderer.properties.get(t).__webglTexture;
  q.finish(); assert.equal(log.length, n); assert.equal(told, 0); assert.equal(q.left, 1); assert.ok(t.source.dataReady);
  while (q.step()); assert.equal(sum(log.slice(n)), sum(next.mipmaps)); assert.ok(log.slice(n).every((e) => e.tex === renderer.properties.get(next).__webglTexture));
}
{ // a step that fails leaves the picture to its first draw, whole
  const { renderer } = setup({ broken: true }), t = picture('t', 4096), v = t.version, q = textureStrips(renderer, [t]);
  assert.throws(() => q.step(), /driver/); assert.ok(q.left === 0 && t.version > v && t.source.dataReady);
}
assert.equal(STRIP_BYTES, 2 * MB);
console.log('PASS texture strips: every block once, the budget, whole ones, finish, shared, thrown away, failure');
