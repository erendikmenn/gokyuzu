// The block encoder's bookkeeping (src/core/gpu-bc.js) and the rule its pictures live by: they exist only on the card, so
// nothing may mark them for a new upload (three would make an empty texture: black trees, black walls).
import fs from 'node:fs';
import * as THREE from 'three';
import { chainLayout, compressedTexture, blockEncoder, desktopEncoder, compressInto } from '../src/core/gpu-bc.js';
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
  for (const deviceClass of ['phone', 'tablet', 'software']) check(`${deviceClass}: not even asked`, await desktopEncoder(never, { deviceClass }) === null);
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
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('gpu-bc: ok');
