// Street light rings (docs/visual/gece.md "ground"): a country is too large for one light map, so two squares of finer
// light follow the camera inside the night atlas: 24 m per texel over 49 km and 96 m over 197 km (tools/geo/tr/lights.py;
// phones read half of each). Beyond them the atlas' first quarter shows the whole country. The third square of the atlas is
// spare: a moved ring is written there in strips, one per frame, and shown once complete, so no frame pays for a whole ring.
import * as THREE from 'three';

const STRIP = 16;                      // strips a ring is written in

/** Tiles that exist, from the manifest's runs [row, first, count, …]. */
export function tileSet(runs) {
  const set = new Set();
  for (let k = 0; k < runs.length; k += 3) for (let i = 0; i < runs[k + 2]; i++) set.add((runs[k + 1] + i) * 65536 + runs[k]);
  return set;
}

/** Where a ring lies for a camera at (x, z): the first texel's metre position, on a grid of an eighth of its side; null while the present one serves. */
export function ringOrigin(ring, x, z) {
  const { side } = ring, snap = side / 8;
  if (ring.at && Math.abs(x - ring.at[0] - side / 2) < snap && Math.abs(z - ring.at[1] - side / 2) < snap) return null;
  return [Math.round((x - side / 2 - ring.x0) / snap) * snap + ring.x0, Math.round((z - side / 2 - ring.z0) / snap) * snap + ring.z0];
}

/** Copies the part of a tile (two planes of 0…31) that lies in the strip `y0…y0+rows` of a ring at `at` into RG texels. */
export function copyTile(out, W, y0, rows, ring, at, i, j, tile) {
  const { T, cell, x0, z0 } = ring, dx = Math.round((x0 + i * T * cell - at[0]) / cell), dz = Math.round((z0 + j * T * cell - at[1]) / cell) - y0;
  const a = Math.max(0, -dx), b = Math.min(T, W - dx), c = Math.max(0, -dz), d = Math.min(T, rows - dz);
  for (let y = c; y < d; y++) {
    let s = y * T + a, o = ((y + dz) * W + a + dx) * 2;
    for (let x = a; x < b; x++, s++, o += 2) { const r = tile[s], g = tile[s + T * T]; out[o] = r << 3 | r >> 2; out[o + 1] = g << 3 | g >> 2; }
  }
}

/** Half the resolution of a tile (mean of the stored values, as the mip levels do it). */
export function halve(tile, T) {
  const h = T >> 1, out = new Uint8Array(h * h * 2);
  for (let p = 0; p < 2; p++) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
    const s = p * T * T + 2 * y * T + 2 * x;
    out[p * h * h + y * h + x] = (tile[s] + tile[s + 1] + tile[s + T] + tile[s + T + 1] + 2) >> 2;
  }
  return out;
}

/**
 * meta: night_lights.json with `rings`; atlas: the RG texture (its first quarter holds the country); uniforms: shared.uNightInsets
 * (0 and 1 the rings' transforms, 2 their quarters and the country's share of its own). load(url) → inflated bytes.
 */
export function createNightRings({ base, meta, atlas, renderer, uniforms, load, inset }) {
  const { path, tile, cells, origin: [x0, z0], tiles } = meta.rings;
  const W = atlas.image.width >> 1, half = W < tile * 4, T = half ? tile >> 1 : tile;
  const rings = cells.map((c, k) => ({ k, T, cell: half ? c * 2 : c, side: W * (half ? c * 2 : c), x0, z0, has: tileSet(tiles[k]), at: null, slot: 0, wait: 0 }));
  const cache = new Map();             // 'ring/i_j' → { bytes | null, used }
  const strip = new THREE.DataTexture(new Uint8Array(W * (W / STRIP) * 2), W, W / STRIP, THREE.RGFormat, THREE.UnsignedByteType);
  strip.unpackAlignment = 2;
  let spare = 1, job = null, tick = 0;
  const place = new THREE.Vector2();

  // A local map has one RG page of exactly W² texels. It replaces
  // the fine ring inside its bounds, using the existing spare quarter
  // and strip budget. No extra sampler or full-texture upload.
  let fixed = null, fetching = false, retryAt = 0, disposed = false;
  function nativePage(x, z, now) {
    if (!inset || !inset.near(x,z)) {
      if (!rings[0].fixed) fixed = null;
      return null;
    }
    if (!fixed && !fetching && now >= retryAt) {
      fetching = true;
      Promise.resolve().then(inset.load).then(page => {
        if (!disposed && page?.w === W && page.h === W && page.data.length === W*W*2) fixed = page;
      }).catch(()=>{}).finally(() => {
        fetching = false;
        if (!fixed) retryAt = performance.now() + 30000;
      });
    }
    if (!fixed) return null;
    const [left,top,right,bottom] = fixed.box;
    // Restore the moving ring early enough to cover a 16× departure.
    const edge = Math.min(x-left,right-x,z-top,bottom-z);
    return edge > (rings[0].fixed ? 4000 : 6500) ? fixed : null;
  }

  function tilesOf(ring, at) {
    const s = T * ring.cell, out = [];
    for (let j = Math.floor((at[1] - z0) / s); j * s + z0 < at[1] + ring.side; j++) for (let i = Math.floor((at[0] - x0) / s); i * s + x0 < at[0] + ring.side; i++) {
      if (ring.has.has(i * 65536 + j)) out.push([i, j]);
    }
    return out;
  }
  async function get(ring, i, j) {
    const key = ring.k + '/' + i + '_' + j;
    let e = cache.get(key);
    if (!e) {
      cache.set(key, e = { used: tick });
      e.ready = load(base + path + key + '.bin').then((b) => { const a = new Uint8Array(b); e.bytes = half ? halve(a, tile) : a; }, (err) => { cache.delete(key); throw err; });
    }
    e.used = tick;
    await e.ready;
    return e.bytes;
  }
  function start(ring, at) {
    const need = tilesOf(ring, at), mine = job = { ring, at, need, tiles: null, y: 0 };
    tick++;
    Promise.all(need.map(([i, j]) => get(ring, i, j))).then((t) => { mine.tiles = t; },
      () => { if (job === mine) { job = null; ring.wait = performance.now() + 5000; } });   // (the ring in use, or the country's own light, stays)
  }
  function write() {
    const { ring, at, need, tiles: bytes } = job, rows = W / STRIP, out = strip.image.data;
    if (job.fixed) out.set(job.fixed.data.subarray(job.y*W*2, (job.y+rows)*W*2));
    else {
      out.fill(0);
      need.forEach(([i, j], k) => copyTile(out, W, job.y, rows, ring, at, i, j, bytes[k]));
    }
    strip.needsUpdate = true;
    const last = job.y + rows >= W;
    atlas.mipmapsAutoUpdate = last;    // once, with the last strip
    renderer.copyTextureToTexture(strip, atlas, null, place.set((spare & 1) * W, (spare >> 1) * W + job.y));
    job.y += rows;
    if (!last) return;
    const was = ring.slot;
    ring.slot = spare;
    ring.fixed = job.fixed || null;
    ring.at = ring.fixed ? null : at;
    const w = ring.fixed ? at[2]-at[0] : ring.side, h = ring.fixed ? at[3]-at[1] : ring.side;
    uniforms[ring.k].set(1 / w, 1 / h, -at[0] / w, -at[1] / h);
    uniforms[2].setComponent(ring.k, ring.slot);
    spare = was || [1, 2, 3].find((s) => rings.every((r) => r.slot !== s));
    job = null;
    if (cache.size > 90) for (const [key, e] of [...cache].sort((a, b) => a[1].used - b[1].used).slice(0, cache.size - 60)) if (e.used < tick) cache.delete(key);
  }
  return {
    rings,
    get busy() { return !!job || fetching; },
    get inset() { return rings[0].fixed || null; },
    dispose() {
      disposed = true;
      fixed = rings[0].fixed = job = null;
      cache.clear();
      strip.dispose();
    },
    /** Once per frame with the camera's place. */
    update(x, z) {
      if (disposed) return;
      const now = performance.now(), page = nativePage(x,z,now);
      // Turning back mid-upload must never expose the wrong page.
      if (job?.ring.k === 0 && (job.fixed || null) !== page) job = null;
      if (job) { if (job.tiles) write(); return; }
      for (const ring of rings) {
        if (ring.k === 0 && page) {
          if (ring.fixed === page) continue;
          job = { ring, fixed:page, at:page.box, tiles:[], y:0 };
          write();
          return;
        }
        if (ring.k === 0 && fetching && !ring.slot) continue;
        const at = now >= ring.wait && ringOrigin(ring, x, z);   // (a lost connection is asked again; the other ring goes on meanwhile)
        if (at) { start(ring, at); return; }
      }
    },
  };
}
