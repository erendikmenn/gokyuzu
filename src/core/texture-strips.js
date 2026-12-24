// A large compressed picture onto the card a strip at a time. three uploads a texture whole, in one call per level: a 4096² one
// (22 MB with its smaller levels) held a frame for 87 ms on an M4 Max that was busy, in flight, when the full aircraft replaces
// the light one. Here three only makes the storage (source.dataReady = false: the switch it has for that) and the blocks follow in
// strips of whole block rows, a budget at each step. Until the last step the texture must not be drawn, or finish() comes first.
import * as THREE from 'three';

export const STRIP_BYTES = 2 << 20;

/** The block rows of a texture's levels, or null where it has to go up whole (small, not block compressed, no storage of its own). */
function blockRows(t) {
  if (!t.isCompressedTexture || t.isCompressedArrayTexture || t.isCubeTexture || !t.mipmaps?.length || !t.source || t.source.dataReady === false) return null;
  const out = []; let all = 0;
  for (const { width: w, height: h, data } of t.mipmaps) {
    const rows = Math.ceil(h / 4), size = data ? data.byteLength / rows : 0;
    if (!(size > 0) || (size !== Math.ceil(w / 4) * 8 && size !== Math.ceil(w / 4) * 16)) return null;   // (4 x 4 blocks of 8 or 16 bytes: BC, ETC2, ASTC 4x4)
    out.push({ w, h, data, rows, size }); all += data.byteLength;
  }
  return all > STRIP_BYTES * 1.5 ? out : null;
}

/** What a texture is on the card without its smaller levels, about. */
const bytesOf = (t) => {
  const im = t.image || {}, px = (im.width || 0) * (im.height || 0) * (im.depth || 1);
  return t.isCompressedTexture ? px : px * 4;
};

/**
 * The textures of `list` (three's, not on the card yet) one after another.
 * @returns {{ step: (bytes?: number) => boolean, finish: () => void, left: number }} step: about `bytes` more (a picture that cannot be
 *   cut goes up whole, alone if it is larger), true while something is left to do; finish: the rest of the picture that was begun,
 *   now (before anything draws with it); left: pictures not complete
 */
export function textureStrips(renderer, list) {
  const wait = [...list], full = new Set();   // full: the card's textures that were filled here (two of three's can share one)
  let open = null;   // the picture that was begun: { t, tex, levels, format, level, row, done }
  const onCard = (t) => renderer.properties?.get(t).__webglTexture;
  function begin(t, levels) {
    const format = new THREE.WebGLUtils(renderer.getContext(), renderer.extensions).convert(t.format, t.colorSpace), done = t.onUpdate;
    if (!format) { renderer.initTexture(t); return; }
    t.onUpdate = null; t.source.dataReady = false;
    try { renderer.initTexture(t); } finally { t.source.dataReady = true; t.onUpdate = done; }
    const tex = onCard(t);
    if (full.has(tex)) { if (done) done(t); } else open = { t, tex, levels, format, level: 0, row: 0, done };
  }
  /** Blocks of the open picture, `bytes` of them at most (one row at least); returns what went up. */
  function strip(bytes) {
    const o = open, g = renderer.getContext(); let sent = 0;
    if (onCard(o.t) !== o.tex) { open = null; o.t.onUpdate = o.done; return 0; }   // (thrown away meanwhile: its blocks would land in whatever is bound)
    try {
      renderer.state.activeTexture(g.TEXTURE0);
      renderer.state.bindTexture(g.TEXTURE_2D, o.tex);
      while (sent < bytes && o.level < o.levels.length) {
        const { w, h, data, rows, size } = o.levels[o.level], n = Math.min(rows - o.row, Math.max(1, Math.floor((bytes - sent) / size))), y = o.row * 4;
        g.compressedTexSubImage2D(g.TEXTURE_2D, o.level, 0, y, w, Math.min(n * 4, h - y), o.format, new Uint8Array(data.buffer, data.byteOffset + o.row * size, n * size));
        sent += n * size; o.row += n;
        if (o.row >= rows) { o.level++; o.row = 0; }
      }
    } catch (e) { open = null; o.t.onUpdate = o.done; o.t.needsUpdate = true; throw e; }   // (three uploads it whole at its first draw)
    if (o.level >= o.levels.length) {
      open = null; full.add(o.tex);
      if (o.done) o.done(o.t);   // (three's callback after an upload: the levels are dropped there)
    }
    return sent;
  }
  return {
    get left() { return wait.length + (open ? 1 : 0); },
    step(bytes = STRIP_BYTES) {
      let room = bytes;
      while (room > 0 && (open || wait.length)) {
        if (open) { room -= strip(room); continue; }
        const t = wait[0];
        if (onCard(t)) { wait.shift(); continue; }
        const levels = renderer.isWebGLRenderer ? blockRows(t) : null, size = levels ? 0 : bytesOf(t);
        if (size > room && room < bytes) break;   // (whole, and something went up already: the next step's)
        wait.shift();
        if (levels) begin(t, levels); else { renderer.initTexture(t); room -= size; }
      }
      return !!open || wait.length > 0;
    },
    finish() { if (open) strip(Infinity); },
  };
}
