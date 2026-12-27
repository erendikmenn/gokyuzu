// Daytime arterial corridors for the Türkiye experiment. The night ring's G plane contains
// only OSM motorway / trunk / primary roads and links (tools/geo/tr/lights.py). The R plane
// includes building glow, so it cannot tell us where a street is. Never extend across a gap.
import * as THREE from 'three';
import { assetData, loadDeflated } from '../core/assets.js';
import { tileSet } from './night_rings.js';
import { fieldBoxes } from './terrain-address.js';

const SIDE = 32, LIMIT = 80;   // 768 m squares, ≤25 live, ≤80 spans per square
const edges = [-5.6, -4.6, -0.16, 0.16, 4.6, 5.6], stations = [-0.02, 1 / 3, 2 / 3, 1.02];
const colours = [0xb5aa97, 0x706f6b, 0xc8b995, 0x706f6b, 0xb5aa97].map(c => new THREE.Color(c));

// Follow the centre of the bright band along its longer axis. Integrate the squared light
// (the bake stores square roots). Keep the sub-cell offset even on a two-pixel plateau.
export function roadSpans(sample, u, v, emit) {
  let count = 0;
  for (const across of [false, true]) {
    const read = across ? (a, b) => sample(b, a) : sample;
    const peak = (a, b) => {
      const c = read(a, b);
      if (c < 10) return null;
      const l = read(a, b - 1), r = read(a, b + 1);
      if (c <= l || c < r) return null;
      const ll = read(a, b - 2), rr = read(a, b + 2);
      if (ll && rr) return null;
      const sum = ll * ll + l * l + c * c + r * r + rr * rr;
      return b + (2 * (rr * rr - ll * ll) + r * r - l * l) / sum;
    };
    const near = (a, b) => peak(a, b) ?? peak(a, b - 1) ?? peak(a, b + 1);
    for (let j = v; j < v + SIDE; j++) for (let i = u; i < u + SIDE; i++) {
      const a = across ? j : i, b = across ? i : j;
      const mid = peak(a, b);
      if (mid == null) continue;
      const next = near(a + 1, b), prev = near(a - 1, b);
      if (next == null || prev == null || Math.abs(next - mid) > 1.25) continue;
      const slope = Math.abs(next - prev) / 2;
      if (across ? slope >= 1 : slope > 1) continue;
      const after = near(a + 2, Math.round(next)) ?? next;
      const p = (prev + 2 * mid + next) / 4, q = (mid + 2 * next + after) / 4;
      if (across) emit(p, a, q, a + 1);
      else emit(a, p, a + 1, q);
      if (++count === LIMIT) return;
    }
  }
}

export function roadMesh(sample, u, v, ring, terrain, fields, material) {
  const step = ring.cells[0], x0 = ring.origin[0] + (u + 0.5) * step, z0 = ring.origin[1] + (v + 0.5) * step;
  const positions = [], coloursRGB = [], indices = [];
  roadSpans(sample, u, v, (a, b, c, d) => {
    const x = x0 + (a - u) * step, z = z0 + (b - v) * step;
    const dx = (c - a) * step, dz = (d - b) * step, length = Math.hypot(dx, dz);
    if (fields.some(f => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1)) return;
    const left = [], right = [];
    for (let k = 0; k <= 3; k++) {
      const t = stations[k];
      const px = x + t * dx, pz = z + t * dz, wx = -5.6 * dz / length, wz = 5.6 * dx / length;
      if (terrain.isWater(px, pz) || terrain.isWater(px + wx, pz + wz) || terrain.isWater(px - wx, pz - wz)) return;
      left[k] = terrain.getHeight(px - wx, pz - wz);
      right[k] = terrain.getHeight(px + wx, pz + wz);
      // At 32 m spacing the ground retains the hillside across a road cut. Drape on
      // moderate hillsides but reject cliffs and abrupt rises along the route.
      if (Math.abs(left[k] - right[k]) > 6.7 || (k && Math.max(Math.abs(left[k] - left[k - 1]), Math.abs(right[k] - right[k - 1])) > 2.8)) return;
    }
    for (let band = 0; band < colours.length; band++) {
      const { r, g, b } = colours[band];
      for (let k = 0; k <= 3; k++) {
        const t = stations[k];
        const n = positions.length / 3;
        for (const w of [edges[band], edges[band + 1]]) {
          const y = left[k] + (right[k] - left[k]) * (0.5 + w / 11.2);
          positions.push(x - x0 + t * dx - w * dz / length, y + 0.12, z - z0 + t * dz + w * dx / length);
          coloursRGB.push(r, g, b);
        }
        if (k) indices.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
  });
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(coloursRGB, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'city_arterial';
  mesh.position.set(x0, 0, z0);
  mesh.receiveShadow = true;
  return mesh;
}

export function createRoads(ctx, group) {
  const terrain = ctx.terrain, base = ctx.assets + 'terrain/', fields = fieldBoxes(ctx.runways, 650);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const cache = new Map(), chunks = new Map();
  let ring, has, pending = 0, timer = 1, todo = [], settled = false;
  const drop = c => { if (c.mesh) { c.mesh.removeFromParent(); c.mesh.geometry.dispose(); } };
  function clear() {
    for (const c of chunks.values()) drop(c);
    chunks.clear(); cache.clear(); todo = []; settled = false;
  }
  function plan(x, z) {
    settled = false;
    if (!ring) {
      if (ring === undefined) {
        ring = null;
        assetData(base + 'night_lights.json', 'json').then(meta => {
          const r = meta.rings;
          if (r?.cells[0] !== 24 || r.tile !== 512) return;
          has = tileSet(r.tiles[0]);
          ring = r;
        }).catch(() => {});   // optional, the existing city keeps streaming
      }
      return;
    }
    const s = ring.cells[0] * SIDE, a = Math.floor((x - ring.origin[0]) / s), b = Math.floor((z - ring.origin[1]) / s);
    // Two squares around the camera plus a few samples over the edges for the filter.
    const keep = new Set();
    for (let j = (b - 3) >> 4; j <= (b + 3) >> 4; j++) for (let i = (a - 3) >> 4; i <= (a + 3) >> 4; i++) {
      const key = i * 65536 + j;
      if (!has.has(key)) continue;
      keep.add(key);
      if (cache.has(key) || pending >= 2) continue;
      const entry = {};
      cache.set(key, entry);
      pending++;
      loadDeflated(base + ring.path + '0/' + i + '_' + j + '.bin').then(buf => {
        if (buf.byteLength === 2 * 512 * 512) entry.g = new Uint8Array(buf, 512 * 512);
      }).catch(() => {}).finally(() => { pending--; });
    }
    for (const k of cache.keys()) if (!keep.has(k)) cache.delete(k);
    for (const [k, c] of chunks) if (Math.abs(c.i - a) > 2 || Math.abs(c.j - b) > 2) { drop(c); chunks.delete(k); }
    todo = [];
    if (pending || cache.size !== keep.size) return;
    for (let j = b - 2; j <= b + 2; j++) for (let i = a - 2; i <= a + 2; i++) {
      const cx = ring.origin[0] + (i + 0.5) * s, cz = ring.origin[1] + (j + 0.5) * s;
      const key = i * 65536 + j, level = terrain.levelAt(cx, cz);
      // levelAt is relative to a 131072 m root. L5 = 64 m samples, L6 = 32 m (Ölüdeniz).
      if (level < 5 || chunks.get(key)?.level === level || ctx.map.assetsAt?.(cx, cz)) continue;
      todo.push({ i, j, key, level, distance: Math.hypot(cx - x, cz - z) });
    }
    todo.sort((a, b) => b.distance - a.distance);
    settled = !todo.length;
  }
  const sample = (i, j) => cache.get((i >> 9) * 65536 + (j >> 9))?.g?.[(j & 511) * 512 + (i & 511)] || 0;
  return {
    clear,
    get settled() { return settled; },
    update(dt, camera) {
      if ((timer += dt) >= 0.35) {
        timer = 0;
        const { x, y, z } = camera.position;
        if (y - terrain.getHeight(x, z) > 900 || ctx.map.assetsAt?.(x, z)) return clear();
        plan(x, z);
      }
      // At most one mesh per frame, built on the live heights. Check for finer ground at the next selection.
      const c = todo.pop();
      if (!c) return;
      const old = chunks.get(c.key);
      if (old) drop(old);
      c.mesh = roadMesh(sample, c.i * SIDE, c.j * SIDE, ring, terrain, fields, material);
      if (c.mesh) group.add(c.mesh);
      chunks.set(c.key, c);
    },
  };
}
