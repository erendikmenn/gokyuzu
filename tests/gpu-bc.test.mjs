// The block encoder's bookkeeping (src/core/gpu-bc.js) and the rule its pictures live by: they exist only on the card, so
// nothing may mark them for a new upload (three would make an empty texture: black trees, black walls).
import fs from 'node:fs';
import { depthTextures } from '../src/world-sf/terrain-depth.js';
import * as THREE from 'three';
import { chainLayout, bandsOf, framesOf, compressedTexture, blockEncoder, textureEncoder, compressInto, uploadPicture, FAMILIES, glFormat, encoderReport } from '../src/core/gpu-bc.js';
import { setAnisotropy } from '../src/world-sf/city_material.js';

let bad = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`); if (!ok) bad++; };

// 1. offsets: levels one after the other, the pictures of a level together, small levels rounded up to a block
{
  const { parts, bytes } = chainLayout(512, 512, 10, 3);
  check('a 512² chain has 10 levels down to one texel', parts.length === 10 && parts[9].w === 1 && parts[9].bw === 1);
  check('level 0: 128 x 128 blocks of 16 bytes, three pictures', parts[0].bytes === 128 * 128 * 16 * 3 && parts[0].at === 0);
  check('no gap and no overlap', parts.every((p, i) => p.at === (i ? parts[i - 1].at + parts[i - 1].bytes : 0)) && bytes === parts[9].at + parts[9].bytes);
  const r = chainLayout(260, 132, 3).parts;
  check('levels off the 4 texel grid are rounded up', r[1].w === 130 && r[1].bw === 33 && r[1].bh === 17 && r[2].bw === 17 && r[2].bh === 9, JSON.stringify(r));
}
// 1b. the drawing: every block of every picture and level once, at the place the buffer wants it (one read per band: on Direct3D 11 every
// further read into a buffer waits for the card). The shader finds its block as below (gpu-bc.js load).
{
  const SHAPES = [['a terrain tile', 512, 512, 10, 1, 256, 1024], ['its small copy', 256, 256, 9, 1, 256, 1024], ['off the grid', 260, 132, 5, 3, 256, 1024], ['the self test', 16, 16, 3, 1, 256, 1024],
    ['the atlas', 512, 512, 10, 44, 1024, 1024], ['the atlas read once', 512, 512, 10, 50, 1024, Infinity], ['a large picture in flight', 2048, 1024, 12, 1, 1024, 64], ['a wide one in flight', 4096, 516, 13, 1, 1024, 64]];
  for (const [name, w, h, levels, count, line, rows] of SHAPES) {
    const { parts, bytes } = chainLayout(w, h, levels, count), bands = bandsOf(parts, count, line, rows), seen = new Uint8Array(bytes / 16);
    let wrong = 0, twice = 0, outside = 0, row = 0;
    for (const b of bands) {
      if (b.top !== row || b.rows > rows || b.rows < 1) wrong++;
      row += b.rows;
      for (const [p, i, x, y, rw, rh, first] of b.draws) {
        if (x < 0 || y < 0 || x + rw > line || y + rh > b.rows) outside++;
        for (let fy = y; fy < y + rh; fy++) for (let fx = x; fx < x + rw; fx++) {
          const k = fy * line + fx - first, bx = k % p.bw, by = Math.floor(k / p.bw), at = (b.top + fy) * line + fx;
          if (k < 0 || by >= p.bh || at !== p.at / 16 + (i * p.bh + by) * p.bw + bx) wrong++;
          if (seen[at]++) twice++;
        }
      }
    }
    check(`${name}: every block once and in its place (${bands.length} read${bands.length > 1 ? 's' : ''})`, !wrong && !twice && !outside && seen.every(Boolean) && row * line * 16 >= bytes, JSON.stringify({ wrong, twice, outside, row }));
  }
  // an array in flight: every level once and whole, the facades' largest one alone in its frame
  const parts = chainLayout(512, 512, 10, 50).parts, frames = framesOf(parts);
  check('a level is written once', frames.flatMap(({ from, to }) => parts.slice(from, to)).map((p) => p.level).sort((a, b) => a - b).join() === '0,1,2,3,4,5,6,7,8,9');
  check('the large levels have a frame each', JSON.stringify(frames.slice(-2)) === '[{"from":1,"to":2},{"from":0,"to":1}]', JSON.stringify(frames));
  check('the small ones share theirs, three at most', frames.length === 5 && frames.every(({ from, to }) => to - from <= 3));
  check('a terrain tile is one read', bandsOf(chainLayout(512, 512, 10).parts, 1, 256, 1024).length === 1);
}
// 2. textures: storage only
{
  const t = compressedTexture('bc7s', 1024, 1024, 11), a = compressedTexture('bc5', 256, 256, 9, 128);
  check('a colour picture is sRGB BC7', t.format === THREE.RGBA_BPTC_Format && t.colorSpace === THREE.SRGBColorSpace && t.isCompressedTexture === true);
  check('three uploads nothing itself', t.source.dataReady === false && a.source.dataReady === false && t.generateMipmaps === false);
  check('an array has its layers', a.isCompressedArrayTexture === true && a.image.depth === 128 && a.format === THREE.RED_GREEN_RGTC2_Format);
}
// 3. where it stays off
{
  check('no renderer, WebGPU: no encoder', blockEncoder(null).ok === false && blockEncoder({ isWebGPURenderer: true, getContext() {} }).ok === false);
  const never = { getContext() { throw new Error('asked'); } };
  check('software: not even asked', await textureEncoder(never, { deviceClass: 'software' }) === null);
}
// 3b. phones and tablets: ASTC and EAC, of the same size a block; the desktop's formats are not asked for there
{
  const asked = (deviceClass) => { const names = []; globalThis.WebGL2RenderingContext ||= class { isContextLost() { return false; } }; const gl = new WebGL2RenderingContext(); return textureEncoder({ getContext: () => gl, extensions: { has: (n) => { names.push(n); return false; } } }, { deviceClass }).then((e) => [e, names.join(' ')]); };
  for (const cls of ['phone', 'tablet']) { const [e, names] = await asked(cls); check(`${cls}: asks for ASTC, none without it`, e === null && names === 'WEBGL_compressed_texture_astc', names); }
  { const [e, names] = await asked('desktop'); check('desktop: asks for BC7', e === null && names === 'EXT_texture_compression_bptc', names); }
  // a page whose picture went (or that died) while the driver had the encoder: the tab's next pages do without; one that got through leaves nothing behind
  const kept = new Map(); globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  await asked('phone'); await null; check('phone: the mark goes once the test is over', kept.size === 0);
  kept.set('gokyuzu.encoder', '1');
  { const [e, names] = await asked('phone'); check('phone: not even asked after such a page', e === null && names === '' && encoderReport() === 'al' && kept.size === 1, names); }
  { const [, names] = await asked('desktop'); check('desktop: asked all the same', names === 'EXT_texture_compression_bptc', names); }
  delete globalThis.sessionStorage;
  const t = compressedTexture('bc7s', 512, 512, 10, 4, 'astc'), n = compressedTexture('bc5', 256, 256, 9, 0, 'astc');
  check('its colour pictures are ASTC 4x4, its two-channel ones EAC', t.format === THREE.RGBA_ASTC_4x4_Format && t.colorSpace === THREE.SRGBColorSpace && n.format === THREE.RG11_EAC_Format);
  check('the names the blocks are copied with', glFormat('bc7s', 'astc') === 0x93D0 && glFormat('bc7', 'astc') === 0x93B0 && glFormat('bc5', 'astc') === 0x9272 && glFormat('bc7s') === 0x8E8D && glFormat('bc5') === 0x8DBD);
  // (ASTC: a "void extent" block, one colour without a place: bits 0-8 1FC, bits 10-63 set, four 16-bit channels of zero)
  const none = new Uint8Array(16); none.set(FAMILIES.astc.none);
  const low = new DataView(none.buffer).getBigUint64(0, true), high = new DataView(none.buffer).getBigUint64(8, true);
  check('its clear block is clear', (low & 0x1ffn) === 0x1fcn && ((low >> 9n) & 1n) === 0n && low >> 10n === (1n << 54n) - 1n && high === 0n, low.toString(16));
  // Depth encoding moved out of terrain.js. Require all three owners
  // while checking every other SF module that starts an upload as well.
  const owners = new Set(['terrain-batch.js', 'city_material.js', 'terrain-depth.js']);
  const root = new URL('../src/world-sf/', import.meta.url);
  for (const file of fs.readdirSync(root).filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(new URL(file, root), 'utf8');
    const calls = src.match(/\bcompressedTexture\s*\([^)]*\)/g) || [];
    if (!calls.length) continue;
    owners.delete(file);
    check(file + ': every compressed texture has the encoder\'s family',
      calls.every(c => /\.family\s*\)$/.test(c)), calls.join(' '));
  }
  check('terrain imagery, city and depth uploads are all covered', owners.size === 0, [...owners].join(', '));
}
// 3c. A phone must keep both depth/distance and the half-sized offshore
// mask in EAC. Verify the actual allocations and both copy destinations.
for (const [family, format] of [['bc', THREE.RED_GREEN_RGTC2_Format], ['astc', THREE.RG11_EAC_Format]]) {
  let freed = 0, released = 0;
  const copied = {}, renderer = { initTexture(t) { t.addEventListener('dispose', () => released++); } };
  const encoder = { family, start(kind, [source], options) {
    return { done: Promise.resolve(), copyTo(output) { copied[kind] = { source, output, options }; }, free() { freed++; } };
  } };
  const pair = await depthTextures({ renderer }, { width: 64, height: 32 }, encoder, true, false);
  for (const [name, kind, base] of [['uDepthTex', 'bc5', 0], ['uDepthB', 'bc5blue', 1]]) {
    const output = pair[name], copy = copied[kind];
    check(family + ' ' + name + ': encoder family and mip match the destination',
      output && copy?.output === output && output.format === format && output.source.dataReady === false &&
      output.image.width === (64 >> base) && output.image.height === (32 >> base) &&
      copy.options.base === base && copy.options.levels === 7 - base);
    output?.dispose();
  }
  check(family + ': one shared source, both jobs and their input released',
    freed === 2 && released === 1 && copied.bc5?.source === copied.bc5blue?.source);
}
// 4. anisotropy goes to the card without a new upload
{
  const set = [], gl = { TEXTURE_2D: 1, TEXTURE_2D_ARRAY: 2, getExtension: () => ({ TEXTURE_MAX_ANISOTROPY_EXT: 9 }), bindTexture() {}, texParameterf: (...a) => set.push(a) };
  const renderer = { getContext: () => gl, capabilities: { getMaxAnisotropy: () => 16 }, properties: { get: () => ({ __webglTexture: {} }) }, state: { reset() {} } };
  const t = compressedTexture('bc7s', 512, 512, 10), a = compressedTexture('bc7s', 512, 512, 10, 4), v = [t.version, a.version];
  setAnisotropy(renderer, new Set([t, a]), 8);
  check('a plain and an array picture get it, each on its own target', JSON.stringify(set) === '[[1,9,8],[2,9,8]]', JSON.stringify(set));
  check('neither is marked for an upload', t.version === v[0] && a.version === v[1] && t.anisotropy === 8);
  const trees = fs.readFileSync(new URL('../src/world-sf/city_trees.js', import.meta.url), 'utf8');
  check('the trees use it for pictures that exist only on the card', /isCompressedTexture && !map\.source\.dataReady\) packed\.add/.test(trees) && /setAnisotropy\(ctx\.renderer, packed/.test(trees));
}
// 5. a small copy that is still being encoded when the full-size picture comes does not replace it
{
  const jobs = [], renderer = { initTexture() {} };
  const encoder = { start(kind, from, { w }) { let end; const j = { w, copied: 0, freed: 0, done: new Promise((r) => { end = r; }), end: () => end(), copyTo() { j.copied++; }, free() { j.freed++; } }; jobs.push(j); return j; } };
  const picture = (n) => ({ width: n, height: n, close() {} }), t = new THREE.Texture();
  let rank = 0;
  const small = compressInto(renderer, encoder, t, picture(1024), false, () => rank === 0);
  await Promise.resolve();
  rank = 1;
  const full = compressInto(renderer, encoder, t, picture(2048), false, () => rank === 1);
  await Promise.resolve();
  jobs[1].end(); const first = await full;
  jobs[0].end(); const second = await small;
  check('the full-size picture stays', first === t && second === null && t.image.width === 2048 && jobs[1].copied === 1 && jobs[0].copied === 0, JSON.stringify([t.image, jobs]));
  check('both jobs give their memory back', jobs[0].freed === 1 && jobs[1].freed === 1);
  const plain = compressInto(renderer, encoder, new THREE.Texture(), picture(512));
  await Promise.resolve(); jobs[2].end();
  check('without the question every picture is taken', (await plain).image.width === 512);
}
// 6. pictures that arrive together in flight share the frames: one strip at a time, every row of each once
{
  // (a clock of its own: on a busy machine a strip that is seen late makes the next wait look short)
  let now = 0;
  const wait = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms = 0) => { const at = now + ms; return setImmediate(() => { now = Math.max(now, at); f(); }); };
  const real = globalThis.createImageBitmap, calls = [], gl = new Proxy({}, { get: (_, k) => k === 'texSubImage2D' ? (...a) => calls.push({ at: now, y: a[3], h: a[5], of: a[8].of }) : typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : 1 });
  globalThis.createImageBitmap = async (of, x, y, width, height) => ({ of, width, height, close() {} });
  const renderer = { initTexture() {}, getContext: () => gl, properties: { get: () => ({ __webglTexture: {} }) }, state: { activeTexture() {}, bindTexture() {}, pixelStorei() {} } };
  const pictures = [0, 1, 2].map((id) => ({ id, width: 2048, height: 1024, close() { this.closed = true; } }));
  await Promise.all(pictures.map((p) => uploadPicture(renderer, p, {}, true)));
  globalThis.createImageBitmap = real; globalThis.setTimeout = wait;
  const later = calls.slice(3).map((c, i) => c.at - calls[i + 2].at), rows = pictures.map((p) => calls.filter((c) => c.of === p).reduce((n, c) => n + c.h, 0));
  check('three pictures at once: after the first strips one every 16 ms', calls.length === 12 && later.every((d) => d === 16), later.map((d) => d.toFixed(1)).join(' '));
  check('every row goes up, the pictures are closed', rows.every((n) => n === 1024) && pictures.every((p) => p.closed), rows.join(' '));
}
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('gpu-bc: ok');
