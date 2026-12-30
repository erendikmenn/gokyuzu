// W4 airports: collision items (moved from airports.js; no three.js, so the sim worker's world mirror can use them).

// ---------------------------------------------------------------- collisions
// Buildings (extruded footprints), jet bridges (capsules), towers (cylinders) and parked aircraft (oriented boxes)
// in a uniform 64 m grid. heightAt returns the tallest top covering (x, z); hitTest checks a sphere.
export class Colliders {
  constructor() {
    this.cell = 64; this.grid = new Map(); this.items = [];
    // the sim worker's world mirror (src/sim/world-query.js) replays the same add* calls in the same order
    this.query = { kind: 'colliders', sink: null, snapshot: () => this.items.map(exportItem) };
  }
  _key(i, j) { return i * 100003 + j; }
  add(item) {
    // item: { minX, maxX, minZ, maxZ, base, top, name, test(x,z,r) -> bool (2D inside/within r), ground?() }
    // with item.ground set, base/top are relative to the (current) terrain height at the item's anchor
    item.index = this.items.length;
    item.owner = this;
    this.items.push(item);
    if (this.query.sink) this.query.sink({ t: 'co', lazy: () => exportItem(item) });   // (lazy: addAirport sets the anchor next)
    const c = this.cell;
    for (let i = Math.floor(item.minX / c); i <= Math.floor(item.maxX / c); i++) {
      for (let j = Math.floor(item.minZ / c); j <= Math.floor(item.maxZ / c); j++) {
        const k = this._key(i, j);
        let l = this.grid.get(k);
        if (!l) this.grid.set(k, (l = []));
        l.push(item);
      }
    }
    return item;
  }
  addPolygon(pts, base, top, name) {
    // pts: [[x,z],...] world coordinates
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const flat = new Float64Array(pts.flat());
    return this.add({ minX, maxX, minZ, maxZ, base, top, name, test: (x, z, r) => polyDist(flat, x, z) <= r, desc: ['addPolygon', pts, base, top, name] });
  }
  addCapsule(ax, az, bx, bz, rad, base, top, name) {
    this.add({
      minX: Math.min(ax, bx) - rad, maxX: Math.max(ax, bx) + rad, minZ: Math.min(az, bz) - rad, maxZ: Math.max(az, bz) + rad, base, top, name,
      test: (x, z, r) => segDist(ax, az, bx, bz, x, z) <= rad + r, desc: ['addCapsule', ax, az, bx, bz, rad, base, top, name],
    });
  }
  addCircle(cx, cz, rad, base, top, name) {
    this.add({ minX: cx - rad, maxX: cx + rad, minZ: cz - rad, maxZ: cz + rad, base, top, name, test: (x, z, r) => Math.hypot(x - cx, z - cz) <= rad + r, desc: ['addCircle', cx, cz, rad, base, top, name] });
  }
  addBox(cx, cz, hdg, halfLen, halfWid, base, top, name) {
    const s = Math.sin(hdg), c = Math.cos(hdg);
    const R = Math.hypot(halfLen, halfWid);
    return this.add({
      minX: cx - R, maxX: cx + R, minZ: cz - R, maxZ: cz + R, base, top, name,
      test: (x, z, r) => {
        const dx = x - cx, dz = z - cz;
        const along = dx * s - dz * c, across = dx * c + dz * s;
        const ex = Math.max(Math.abs(along) - halfLen, 0), ey = Math.max(Math.abs(across) - halfWid, 0);
        return Math.hypot(ex, ey) <= r;
      },
      desc: ['addBox', cx, cz, hdg, halfLen, halfWid, base, top, name],
    });
  }
  addAirport(meta, ctx) {
    const [ox, oz] = meta.origin;
    const T = ctx.terrain;
    const rel = (item, ax, az) => { item.ground = () => T.getHeight(ax, az); item.anchor = [ax, az]; return item; };
    for (const b of meta.buildings || []) {
      const pts = b.poly.map(([x, z]) => [x + ox, z + oz]);
      const up = b.lift || 0;   // (as its node in the model: tools/geo/airport-footings.mjs; its footing is solid, so the box still begins at the ground)
      this.addPolygon(pts, b.minh ? b.minh + up : 0, b.h + up, b.name);
      rel(this.items[this.items.length - 1], b.anchor[0] + ox, b.anchor[1] + oz);
    }
    for (const j of meta.jetbridges || []) {
      const c = j.c;
      for (let k = 0; k + 1 < c.length; k++) {
        const ax = c[k][0] + ox, az = c[k][1] + oz, bx = c[k + 1][0] + ox, bz = c[k + 1][1] + oz;
        this.addCapsule(ax, az, bx, bz, 1.8, 2.5, 7.5, 'yolcu köprüsü');
        rel(this.items[this.items.length - 1], ax, az);
      }
    }
    for (const s of meta.structures || []) {
      if (s.collide) {
        const [x, z, r, h] = s.collide;
        this.addCircle(x + ox, z + oz, r, 0, h, s.name || 'kule');
        rel(this.items[this.items.length - 1], x + ox, z + oz);
      }
      const anc = s.collide;                                         // no axis cylinder: each ring on its own centre
      for (const [x, z, r, base, top] of s.collide_extra || []) {   // off-axis rings (LTFM tulip: flare, tray + cabs)
        this.addCircle(x + ox, z + oz, r, base, top, s.name || 'kule');
        rel(this.items[this.items.length - 1], (anc ? anc[0] : x) + ox, (anc ? anc[1] : z) + oz);    // on the tower's ground anchor, as its mesh
      }
    }
  }
  heightAt(x, z) {
    const l = this.grid.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!l) return -Infinity;
    let h = -Infinity;
    for (const it of l) {
      if (it.off || x < it.minX || x > it.maxX || z < it.minZ || z > it.maxZ) continue;
      const top = it.ground ? it.ground() + it.top : it.top;
      if (top <= h) continue;
      if (it.test(x, z, 0)) h = top;
    }
    return h;
  }
  hitTest(x, y, z, r) {
    const c = this.cell;
    const i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const l = this.grid.get(this._key(i, j));
        if (!l) continue;
        for (const it of l) {
          if (it.off || x + r < it.minX || x - r > it.maxX || z + r < it.minZ || z - r > it.maxZ) continue;
          const g = it.ground ? it.ground() : 0;
          if (y - r > g + it.top || y + r < g + it.base) continue;
          if (it.test(x, z, r)) return it.name;
        }
      }
    }
    return null;
  }
}

/** The parked aircraft of one field. Its first visit adds the boxes; after an unload a box of the same place and size gets
 *  its item back, so neither the list nor the sim worker's mirror of it grows with every visit. (Not by the order of the
 *  calls: a model that failed to load the first time adds its boxes on a later visit.) */
export function fieldColliders(owner, icao) {
  const fields = (owner.fields ||= new Map()), again = fields.has(icao);
  if (!again) fields.set(icao, new Map());
  const items = fields.get(icao);
  return {
    again,
    addBox(...a) {
      const key = [a[0].toFixed(1), a[1].toFixed(1), a[3], a[4]].join();
      if (!items.has(key)) items.set(key, owner.addBox(...a));
      return items.get(key);
    },
  };
}

function segDist(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz || 1e-9;
  let t = ((px - ax) * dx + (pz - az) * dz) / L2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

function polyDist(f, x, z) {
  // 0 inside, else distance to the boundary
  let inside = false, d = Infinity;
  const n = f.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = f[2 * i], zi = f[2 * i + 1], xj = f[2 * j], zj = f[2 * j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    d = Math.min(d, segDist(xi, zi, xj, zj, x, z));
  }
  return inside ? 0 : d;
}

// ---- the sim worker's world mirror (src/sim/world-query.js) --------------------------------------------------------
/** An item as a message: the add* call that made it, its terrain anchor (ground() at query time) and its off flag. */
export function exportItem(it) { return { t: 'co', desc: it.desc || null, anchor: it.anchor || null, off: !!it.off }; }
/** Replay an exported item on a mirror's Colliders (same order → same index, same hit order); terrain: the mirror's. */
export function applyItem(colliders, m, terrain) {
  if (m.t === 'coOff') { const it = colliders.items[m.i]; if (it) it.off = m.off; return; }
  if (!m.desc) { colliders.items.push({ off: true, index: colliders.items.length });  return; }   // (unknown kind: keeps the indices)
  colliders[m.desc[0]](...m.desc.slice(1));
  const it = colliders.items[colliders.items.length - 1];
  if (m.anchor) { const [ax, az] = m.anchor; it.ground = () => terrain.getHeight(ax, az); it.anchor = m.anchor; }
  it.off = m.off;
}
/** A parked aircraft hidden / shown by the quality settings (airports_props.js): stops / resumes colliding. */
export function setColliderOff(it, off) {
  const was = !!it.off;
  it.off = off;
  if (was !== !!off && it.owner && it.owner.query.sink) it.owner.query.sink({ t: 'coOff', i: it.index, off: !!off });
}
