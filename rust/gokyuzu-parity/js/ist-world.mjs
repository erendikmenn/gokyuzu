// Test-only Istanbul world for wasm-live: real terrain heights + city building obstacles from a generated asset folder
// (assets/ist, built by tools/geo; not in git). Height decoding uses src/world-sf/terrain-heights.js; the quadtree
// sampler and the obstacle raster below are copies of feature/sim-worker's three-free src/world-sf/terrain-sampler.js
// and obstacle-raster.js (same arithmetic, so the JS model sees the surface the game would) — replace them with imports
// once that branch is merged. Only the tiles present in the folder are loaded (the sampler answers from the deepest
// loaded node, as in the game).
//   const w = loadIstWorld('/path/to/assets/ist');   // null when the folder is missing
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { inflateSync, inflateRawSync, gunzipSync } from 'node:zlib';
import { parseHeightFile, decodeTile, NS, WB } from '../../../src/world-sf/terrain-heights.js';

const Q = 64;

// ---- terrain (terrain-sampler.js) -----------------------------------------------------------------------------------
function sampleNode(n, x, z) {
  const d = n.size / Q;
  let fx = (x - n.x0) / d, fz = (z - n.z0) / d;
  fx = Math.min(Math.max(fx, 0), Q); fz = Math.min(Math.max(fz, 0), Q);
  const i = Math.min(Math.floor(fx), Q - 1), j = Math.min(Math.floor(fz), Q - 1);
  const u = fx - i, v = fz - j;
  const h = n.heights, s = (j + 1) * NS + (i + 1), b = n.hBase, k = n.hScale;
  const h00 = b + h[s] * k, h10 = b + h[s + 1] * k, h01 = b + h[s + NS] * k, h11 = b + h[s + NS + 1] * k;
  return v >= u ? h00 + v * (h01 - h00) + u * (h11 - h01) : h00 + u * (h10 - h00) + v * (h11 - h10);
}

function createTree(RX, RZ, ROOT) {
  const mk = (L, i, j) => { const size = ROOT / (1 << L); return { L, i, j, size, x0: RX + i * size, z0: RZ + j * size, children: null, heights: null, hBase: 0, hScale: 0, wbits: null }; };
  const root = mk(0, 0, 0);
  function node(L, i, j) {
    let n = root;
    for (let l = 1; l <= L; l++) {
      const ci = (i >> (L - l)) - 2 * n.i, cj = (j >> (L - l)) - 2 * n.j;
      if (!n.children) n.children = [mk(l, 2 * n.i, 2 * n.j), mk(l, 2 * n.i + 1, 2 * n.j), mk(l, 2 * n.i, 2 * n.j + 1), mk(l, 2 * n.i + 1, 2 * n.j + 1)];
      n = n.children[cj * 2 + ci];
    }
    return n;
  }
  let lastNode = null;
  function nodeAt(x, z) {
    if (!root.heights) return null;
    const lx = (x - RX) / ROOT, lz = (z - RZ) / ROOT;
    if (lx < 0 || lz < 0 || lx >= 1 || lz >= 1) return null;
    let n = lastNode;
    if (!n || !n.heights || Math.floor(lx * (1 << n.L)) !== n.i || Math.floor(lz * (1 << n.L)) !== n.j) n = root;
    while (n.children) {
      const s = 1 << (n.L + 1);
      const ci = Math.floor(lx * s) - 2 * n.i, cj = Math.floor(lz * s) - 2 * n.j;
      const c = n.children[cj * 2 + ci];
      if (!c || !c.heights) break;
      n = c;
    }
    lastNode = n;
    return n;
  }
  const getHeight = (x, z) => { const n = nodeAt(x, z); return n ? sampleNode(n, x, z) : 0; };
  function isWater(x, z) {
    const n = nodeAt(x, z);
    if (!n) return true;
    const d = n.size / Q;
    const i = Math.min(Math.max(Math.round((x - n.x0) / d), 0), Q), j = Math.min(Math.max(Math.round((z - n.z0) / d), 0), Q);
    const b = (j + 1) * NS + (i + 1);
    return (n.wbits[b >> 3] >> (7 - (b & 7)) & 1) === 1;
  }
  return { node, nodeAt, getHeight, isWater };
}

function inflateAny(buf) {
  try { return inflateSync(buf); } catch { return inflateRawSync(buf); }
}

function loadTerrain(dir) {
  const idx = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'));
  const tree = createTree(idx.rootMinX, idx.rootMinZ, idx.rootSize);
  const hf = idx.heightFiles, g = hf.group;
  const levels = readdirSync(`${dir}/${hf.dir}`).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  let tiles = 0;
  for (const L of levels) {
    for (const f of readdirSync(`${dir}/${hf.dir}/${L}`)) {
      const m = /^(-?\d+)_(-?\d+)\.bin$/.exec(f);
      if (!m) continue;
      const gi = +m[1], gj = +m[2];
      const raw = inflateAny(readFileSync(`${dir}/${hf.dir}/${L}/${f}`));
      const src = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      for (const [key, off] of parseHeightFile(ab)) {
        const rec = decodeTile(src, off);
        const n = tree.node(L, (gi << g) + (key & 0xff), (gj << g) + (key >> 8));
        const dv = new DataView(rec);
        n.hBase = dv.getFloat32(0, true); n.hScale = dv.getFloat32(4, true);
        n.heights = new Uint16Array(rec, 8, NS * NS);
        n.wbits = new Uint8Array(rec, 8 + NS * NS * 2, WB);
        tiles++;
      }
    }
  }
  return { ...tree, tiles };
}

// ---- city obstacles (city_obstacles.js loading + obstacle-raster.js queries) ----------------------------------------
const HEADER = 4 + 4 + 4 + 4 + 4 + 2 + 2;

function loadObstacles(dir, getH) {
  const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')).obstacles;
  const size = index.size, cell = index.cell;
  const tiles = new Map();
  const odir = `${dir}/${index.dir}`;
  if (existsSync(odir)) for (const f of readdirSync(odir)) {
    const m = /^(-?\d+)_(-?\d+)\.bin\.gz$/.exec(f);
    if (!m) continue;
    const i = +m[1], j = +m[2];
    const z = gunzipSync(readFileSync(`${odir}/${f}`));
    const buf = z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength);
    const dv = new DataView(buf);
    const n = dv.getUint32(12, true), w = dv.getUint16(20, true), h = dv.getUint16(22, true);
    const solids = new Float32Array(buf, HEADER, n * 3);
    const raster = new Uint16Array(buf.slice(HEADER + n * 12, HEADER + n * 12 + w * h * 2));
    tiles.set(`${i}_${j}`, { solids, raster, n, w, x0: i * size, z0: j * size, ground: new Float32Array(n).fill(NaN) });
  }
  function solidTop(t, s) {
    let g = t.ground[s];
    if (Number.isNaN(g)) g = t.ground[s] = getH(t.solids[s * 3], t.solids[s * 3 + 1]);
    return g + t.solids[s * 3 + 2];
  }
  function heightAt(x, z) {
    const t = tiles.get(`${Math.floor(x / size)}_${Math.floor(z / size)}`);
    if (!t) return -Infinity;
    const c = Math.floor((x - t.x0) / cell), r = Math.floor((z - t.z0) / cell);
    if (c < 0 || r < 0 || c >= t.w || r >= t.w) return -Infinity;
    const v = t.raster[r * t.w + c];
    return v ? solidTop(t, v - 1) : -Infinity;
  }
  function hitTest(x, y, z, r) {
    const rr = Math.max(r, 0.5);
    const n = Math.ceil(rr / cell);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      if ((a * cell) ** 2 + (b * cell) ** 2 > (rr + cell) ** 2) continue;
      if (heightAt(x + a * cell, z + b * cell) > y - rr) return 'bina';
    }
    return null;
  }
  return { tiles, heightAt, hitTest };
}

/** Istanbul world from an assets/ist folder (terrain/, city/), with data/ist/runways.json; null if the folder is missing. */
export function loadIstWorld(assetDir, runwaysJson) {
  if (!assetDir || !existsSync(`${assetDir}/terrain/index.json`)) return null;
  const terrain = loadTerrain(`${assetDir}/terrain`);
  const city = existsSync(`${assetDir}/city/index.json`) ? loadObstacles(`${assetDir}/city`, terrain.getHeight) : null;
  const runways = runwaysJson;
  const rects = [];
  for (const apt of runways.airports) for (const r of apt.runways) {
    const [a, b] = r.ends;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    rects.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
  }
  const oh = city ? city.heightAt : () => -Infinity;
  return {
    runways,
    terrainTiles: terrain.tiles, obstacleTiles: city ? city.tiles.size : 0,
    getGroundHeight: terrain.getHeight,
    isWater: terrain.isWater,
    isOnRunway(x, z) {
      for (const r of rects) {
        const px = x - r.ax, pz = z - r.az, along = px * r.ux + pz * r.uz;
        if (along >= 0 && along <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half) return true;
      }
      return false;
    },
    getObstacleHeight: oh,
    // buildings only (no bridge / airport / landmark layers here): solid spans, as world-sf/index.js reports them
    getObstacleSpan(x, z, out = { bottom: -Infinity, top: -Infinity }) { out.bottom = -Infinity; out.top = oh(x, z); return out; },
    hitTest: (x, y, z, r) => (city ? city.hitTest(x, y, z, r) : null),
  };
}
