// The pictures of the landmarks as layers of array textures, one array per size and format. The middle models (LOD1) carry small pictures only
// (64 to 256 a side), the same few in most of the buildings: with a layer per picture, walls, roofs and roads of all buildings are one material
// and one draw (landmarks.js collapseLod). Compressed blocks are copied as they are, all mip levels; of the plain pictures (64 a side) the card makes the
// levels, as it did for each: a wall looks exactly as with its own texture.
import * as THREE from 'three';

const DEPTH = { 64: 32, 128: 48, 256: 32 };   // layers per array (its memory is reserved at once: 0.2, 1 and 3 MB)
const N = Uint8Array, bytesOf = (d) => new N(d.buffer, d.byteOffset, d.byteLength);

const image = (t) => !t.isCompressedTexture && !t.isDataTexture && t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType && t.image?.width > 0 && t.generateMipmaps && !t.flipY && !t.premultiplyAlpha;
/** Can the picture be a layer? With all its data still here, square, repeated, and used as it is: block-compressed, or (the smallest) a plain picture. */
export function fits(t) {
  if (!t?.isTexture || t.isCompressedArrayTexture || t.isCompressedCubeTexture || t.channel) return false;
  const plain = image(t);
  if (!plain && (!t.isCompressedTexture || t.format === THREE.RGBAFormat || !t.mipmaps?.length || !t.mipmaps.every((m) => m.data?.byteLength))) return false;
  const { width: w, height: h } = plain ? t.image : t.mipmaps[0];
  if (w !== h || !DEPTH[w] || (!plain && t.mipmaps.length !== Math.log2(w) + 1)) return false;
  return t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping && t.minFilter === THREE.LinearMipmapLinearFilter && t.magFilter === THREE.LinearFilter
    && !t.offset.x && !t.offset.y && t.repeat.x === 1 && t.repeat.y === 1 && !t.rotation;
}

let pad = null;
/** A 2D canvas to read from (Safari before 16.4 has none off the page). */
const canvas = () => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }) : null) || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
/** The texels of a plain picture (the decoder's own: they are opaque and in the picture's colours, a 2D canvas gives them back as they are). */
function texels(t) {
  const { image: im } = t, { width: w, height: h } = im;
  if (im.data) return im.data;
  pad ??= canvas();
  pad.canvas.width = w; pad.canvas.height = h;
  pad.drawImage(im, 0, 0);
  return pad.getImageData(0, 0, w, h).data;
}

function hashOf(data) {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) h = Math.imul(h ^ data[i], 0x01000193);
  return `${data.length},${h >>> 0}`;
}
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

export function createPictures() {
  const sets = new Map(), layers = new WeakMap();   // (layers: texture source → its layer)
  const keyOf = (t) => `${image(t) ? `${t.image.width},plain` : t.mipmaps[0].width},${t.format},${t.type},${t.colorSpace},${t.anisotropy}`;
  return {
    sets,
    keyOf,
    texture: (key) => sets.get(key)?.texture ?? null,
    /** The layer of a picture, taken in if it is new; -1: the array is full, or the picture cannot be read (it keeps its own texture). */
    layer(t) {
      const key = keyOf(t);
      let s = sets.get(key);
      const known = layers.get(t.source);
      if (known && known.key === key) return known.k;
      const plain = image(t); let levels;
      try { levels = plain ? [texels(t)] : t.mipmaps.map((m) => bytesOf(m.data)); } catch { layers.set(t.source, { key, k: -1 }); return -1; }
      if (!s) {
        const w = plain ? t.image.width : t.mipmaps[0].width, depth = DEPTH[w];
        const tex = plain ? new THREE.DataArrayTexture(new N(w * w * 4 * depth), w, w, depth)
          : new THREE.CompressedArrayTexture(t.mipmaps.map((m, i) => ({ data: new N(levels[i].length * depth), width: m.width, height: m.height })), w, w, depth, t.format, t.type);
        tex.generateMipmaps = plain;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = t.minFilter; tex.magFilter = t.magFilter;
        tex.colorSpace = t.colorSpace; tex.anisotropy = t.anisotropy; tex.name = `lm_pictures_${w}`;
        sets.set(key, (s = { texture: tex, used: 0, depth, byHash: new Map(), data: plain ? [tex.image.data] : tex.mipmaps.map((m) => m.data) }));
      }
      const first = levels[0], hash = hashOf(first);
      let k = s.byHash.get(hash) ?? -1;
      if (k >= 0 && !same(first, s.data[0].subarray(k * first.length, (k + 1) * first.length))) k = -2;   // (two pictures with one hash: the second stays with its own texture)
      if (k === -1 && s.used < s.depth) {
        k = s.used++;
        s.byHash.set(hash, k);
        levels.forEach((d, i) => s.data[i].set(d, k * d.length));
        s.texture.addLayerUpdate(k);
        s.texture.needsUpdate = true;
      }
      if (k < 0) return -1;
      layers.set(t.source, { key, k });
      return k;
    },
  };
}
