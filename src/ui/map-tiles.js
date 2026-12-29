// High-zoom detail layer for the navigation map: the terrain's imagery pyramid (assets/<map>/terrain/img/<L>/i_j.webp,
// the same files the 3D terrain streams, so they usually come from the HTTP cache), restyled like the baked minimap
// image (src/ui/tools/bake_bay_map.py: desaturated, darkened, cool tint) with canvas blend modes, water left transparent
// so the base map's navy water and shelf show through. Tile existence comes from world.terrain.nodes (the terrain
// quadtree); without it the layer stays empty and the base map alone is drawn.
import { terrainPicture } from '../world-sf/terrain-images.js';
import { retryIn } from '../core/assets.js';
import { activeMap } from '../maps/index.js';
import { terrainKey as KEY, imageryUrl } from '../world-sf/terrain-address.js';

const MAX_TILES = 72;                                   // processed 512² canvases kept (≈ 1 MB each)
const MAX_INFLIGHT = 4;

/** An aerial tile in the chart's colours: a canvas of its size. */
export function chartTile(bmp, band, top=0) {
  const c = band || document.createElement('canvas');
  if(!band){ c.width = bmp.width; c.height = bmp.height; }
  const g = c.getContext('2d');
  const y=top ? -top : 0;
  if(band)g.globalCompositeOperation = 'copy';
  g.drawImage(bmp, 0, y);
  // desaturate 58 %, darken with the bake's cool tint (0.78 / 0.84 / 0.92 × 0.62), then restore the land mask
  g.globalCompositeOperation = 'saturation'; g.fillStyle = 'rgba(128,128,128,0.58)'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgb(123,133,146)'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(bmp, 0, y);
  g.globalCompositeOperation = 'source-over';
  return c;
}

export function createDetailTiles({ compact = false, changed = null } = {}) {
  const limit = compact ? 9 : MAX_TILES;
  const parallel = compact ? 1 : MAX_INFLIGHT;
  let nodes = null, root = null, assets, overviewKey, insetLevel = 0;
  const cache = new Map();          // key → { state: 'load' | 'ready' | 'fail', canvas, used, L, x0, z0, size }
  let inflight = 0, frame = 0;
  const tries = new Map();          // key → its failures (core/assets.js retryIn)
  const want = [];                  // requests of this frame (reused): [key, prio, …]

  function setWorld(world) {
    const t = world && world.terrain;
    assets = world?.assets || activeMap().assets;
    const next = typeof t?.nodes?.get === 'function' ? t.nodes : null;
    const inset=world?.inset;
    const overview=!compact && world?.axes ? inset ? KEY(inset.level,inset.i,inset.j) : 0 : null;
    if (nodes === next && (root || !nodes) && overview===overviewKey) return;
    overviewKey=overview;
    insetLevel = inset?.level || 0;
    if (nodes !== next) {
      // Different maps reuse numeric tile keys. A late decode must not attach
      // to the next world or consume one of its request slots.
      for (const e of cache.values()) if (e.canvas) e.canvas.width = e.canvas.height = 0;
      cache.clear(); tries.clear();
      inflight = 0;
      nodes = next;
    }
    root = nodes?.get(KEY(0, 0, 0)) || null;
    // One 512 px overview of the whole native grid (~58 KB for the Bay).
    // Start it when the J chart opens, before a runway click changes scale
    // and queues edge detail. HUDs and the large country tree opt out.
    const native=overviewKey==null ? null : nodes?.get(overviewKey);
    if (native?.img && native.size===131072 && !cache.has(overviewKey)) load(native);
    if (root) changed?.();
  }
  const available = () => !!(nodes && root);

  function load(n) {
    const key = KEY(n.L, n.i, n.j);
    const e = { state: 'load', canvas: null, used: frame, L: n.L, x0: n.x0, z0: n.z0, size: n.size };
    cache.set(key, e);
    inflight++;
    terrainPicture(n, imageryUrl(new URL(`../../${assets}terrain/`, import.meta.url).href, n))
      .then((b) => createImageBitmap(b))
      .then((bmp) => {
        if (cache.get(key) !== e) { bmp.close?.(); return; }
        try { e.canvas = chartTile(bmp); e.state = 'ready'; const t = tries.get(key); if (t) t.fails = 0; }
        finally { bmp.close?.(); }
      })
      .catch((err) => {
        e.state = 'fail';
        if (cache.get(key) !== e) return;
        const t = tries.get(key) || {}, wait = retryIn(t, err);
        tries.set(key, t);
        // (a timer: the big map draws only when something changed, so nobody would look at a time kept here)
        if (wait !== null) setTimeout(() => { if (cache.get(key) === e) { cache.delete(key); changed?.(); } }, wait);
      })
      .finally(() => {
        if (cache.get(key) !== e) return;
        inflight--;
        changed?.();  // the next queued tile can now start, even after a failure
      });
  }

  function evict() {
    if (cache.size <= limit) return;
    const list = [...cache.entries()].filter(([, e]) => e.state !== 'load').sort((a, b) => a[1].used - b[1].used);
    for (let k = 0; k < list.length && cache.size > limit; k++) {
      const [key, e] = list[k];
      if (e.used === frame) break;
      if (e.canvas) { e.canvas.width = 0; e.canvas.height = 0; }
      cache.delete(key);
    }
  }

  /**
   * Draw the detail tiles over the view (world rect x0..x1, z0..z1) at the level matching `mpp` (meters per device
   * pixel) and request the missing ones. X / Y project world → CSS px, s = CSS px per meter. Returns true while tiles
   * are still loading. The changed callback invalidates the chart on completion. onlyLevel: draw just that level of the files (the coarse layer under the base map,
   * which continues the land past the baked map's edges).
   */
  function draw(ctx, x0, z0, x1, z1, X, Y, s, mpp, fileLevel = 0, covered = null) {
    // An inset is its own city pyramid inside a larger quadtree. The
    // files, first detail level and zoom threshold belong to that sheet.
    const onlyLevel = fileLevel && fileLevel + (insetLevel || -(root?.fileL || 0));
    // The two full-map passes share one cache age. The minimap has a single pass.
    if (onlyLevel || compact) frame++;
    if (!available()) return false;
    if (!onlyLevel && mpp > 15 * (root.size / (131072 * 2 ** insetLevel))) { evict(); return false; }
    const R = root.size, RX = root.x0, RZ = root.z0;
    if (onlyLevel) {
      const whole=cache.get(overviewKey);
      if (whole?.state==='ready') {
        whole.used=frame;
        ctx.drawImage(whole.canvas, X(whole.x0), Y(whole.z0), whole.size*s, whole.size*s);
      }
    }
    const offset = Math.max(0, Math.round(Math.log2(R / 131072)));
    const detail = Math.max(4 + insetLevel, Math.min(8 + offset, Math.ceil(Math.log2(R / (512 * 1.25 * mpp)))));
    // The same tile may also appear on top as a parent behind translucent
    // detail. Preserve that fallback (and its shoreline pixels) at mid zoom.
    if (covered && mpp <= 15 * (R / 131072) && detail <= onlyLevel + 2) covered = null;
    const Lwant = onlyLevel || detail;
    want.length = 0;
    // coarser loaded levels first (no holes while the wanted level streams), then the wanted level
    for (let L = onlyLevel || Math.max(4 + insetLevel, Lwant - 2); L <= Lwant; L++) {
      const size = R / (1 << L);
      const i0 = Math.floor((x0 - RX) / size), i1 = Math.floor((x1 - RX) / size);
      const j0 = Math.floor((z0 - RZ) / size), j1 = Math.floor((z1 - RZ) / size);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        // JPEG charts are opaque. Skip a coarse tile only when the complete
        // visible portion including its sampling fringe is under the chart.
        if (covered && Math.max(x0, RX + i * size) >= covered.minX + mpp &&
            Math.min(x1, RX + (i + 1) * size) <= covered.maxX - mpp &&
            Math.max(z0, RZ + j * size) >= covered.minZ + mpp &&
            Math.min(z1, RZ + (j + 1) * size) <= covered.maxZ - mpp) continue;
        const key = KEY(L, i, j);
        const e = cache.get(key);
        if (e && e.state === 'ready') {
          e.used = frame;
          const px = X(e.x0), py = Y(e.z0), w = e.size * s;
          ctx.drawImage(e.canvas, px, py, w + 0.5, w + 0.5);
        } else if (!e && L === Lwant) {
          const n = nodes.get(key);
          if (n && n.img) want.push(key, Math.hypot(RX + (i + 0.5) * size - (x0 + x1) / 2, RZ + (j + 0.5) * size - (z0 + z1) / 2));
          else if (n || L > 4) {
            // no image at this level: its parent's (the terrain uses the nearest ancestor's image too)
            const p = nodes.get(KEY(L - 1, i >> 1, j >> 1));
            const pk = KEY(L - 1, i >> 1, j >> 1);
            if (p && p.img && !cache.has(pk)) want.push(pk, 1e9);
          }
        } else if (e) e.used = frame;
      }
    }
    // nearest first
    let loading = inflight > 0;
    while (inflight < parallel && want.length) {
      let best = -1, bd = Infinity;
      for (let k = 0; k < want.length; k += 2) if (want[k + 1] < bd && !cache.has(want[k])) { bd = want[k + 1]; best = k; }
      if (best < 0) break;
      const key = want[best];
      want.splice(best, 2);
      const n = nodes.get(key);
      if (n) { load(n); loading = true; }
    }
    if (compact || !onlyLevel) evict();
    return loading;
  }

  return { setWorld, draw, get available() { return available(); } };
}
