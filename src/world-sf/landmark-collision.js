// W3 landmarks: collision grid (moved from landmarks.js; no three.js, so the sim worker's world mirror can use it).

const CELL = 128;                     // collision grid cell (m)

// ---------------------------------------------------------------------------------------------- collision grid
// Each primitive stores its vertical extent at build time: `top` and `bot`. `bot` is -Infinity for grounded obstacles
// (towers, piers, buildings: their bottom is at/below the terrain) and the real underside for floating ones (bridge
// decks, portal struts, cables, crane booms) so that flying *under* them is not treated as an obstacle.
const FLOAT_CLEARANCE = 3.0;   // m: a primitive whose bottom is this far above the ground under it is "floating"

export function createCollision(groundAt = () => 0) {
  const cells = new Map();
  const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);
  const prims = [];
  let stamp = 0;
  const ground = (x, z) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : 0; };
  function insert(p, minX, minZ, maxX, maxZ) {
    p.stamp = 0;
    p.bb = [minX, minZ, maxX, maxZ];   // (the sim worker's mirror inserts the same primitive into the same cells)
    prims.push(p);
    for (let ix = Math.floor(minX / CELL); ix <= Math.floor(maxX / CELL); ix++) {
      for (let iz = Math.floor(minZ / CELL); iz <= Math.floor(maxZ / CELL); iz++) {
        const k = key(ix, iz);
        let a = cells.get(k);
        if (!a) cells.set(k, a = []);
        a.push(p);
      }
    }
  }
  // vertical extent [bot, top] of primitive p over the ground point (x, z), or null if p does not cover it
  function column(p, x, z, out) {
    if (p.t === 0) {
      const dx = x - p.cx, dz = z - p.cz;
      const lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
      if (Math.abs(lx) > p.hx || Math.abs(lz) > p.hz) return null;
      const rise = (p.grade || 0) * lz;
      out.top = p.cy + p.hy + rise;
      out.bot = p.bot + rise;
      return out;
    }
    // capsule: interval of the segment parameter t whose horizontal distance to (x, z) is <= r
    const ux = p.bx - p.ax, uz = p.bz - p.az, wx = x - p.ax, wz = z - p.az;
    const L2 = ux * ux + uz * uz, r2 = p.r * p.r, ww = wx * wx + wz * wz;
    let t0, t1;
    if (L2 < 1e-6) {                               // vertical capsule (mast, leg segment)
      if (ww > r2) return null;
      t0 = 0; t1 = 1;
    } else {
      const wu = wx * ux + wz * uz;
      const disc = wu * wu - L2 * (ww - r2);
      if (disc < 0) return null;
      const sq = Math.sqrt(disc);
      t0 = Math.max(0, (wu - sq) / L2); t1 = Math.min(1, (wu + sq) / L2);
      if (t0 > t1) {                               // only the end spheres can cover the point
        const e = Math.min((x - p.ax) ** 2 + (z - p.az) ** 2, (x - p.bx) ** 2 + (z - p.bz) ** 2);
        if (e > r2) return null;
        t0 = t1 = (x - p.ax) ** 2 + (z - p.az) ** 2 < (x - p.bx) ** 2 + (z - p.bz) ** 2 ? 0 : 1;
      }
    }
    const y0 = p.ay + (p.by - p.ay) * t0, y1 = p.ay + (p.by - p.ay) * t1;
    out.top = Math.max(y0, y1) + p.r;
    out.bot = p.grounded ? -Infinity : Math.min(y0, y1) - p.r;
    return out;
  }
  /** Underside of a box whose centre is at cy, -Infinity when it stands on the ground: compares the terrain at the centre
   *  and the corners to the underside at each station. */
  function boxBottom(p, cy) {
    let g = ground(p.cx, p.cz);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = sx * p.hx, lz = sz * p.hz;
      g = Math.max(g, ground(p.cx + lx * p.c + lz * p.s, p.cz - lx * p.s + lz * p.c) - p.grade * lz);
    }
    const bottom = cy - p.hy;
    return bottom > g + FLOAT_CLEARANCE ? bottom : -Infinity;
  }
  function onGround(p, ay, by, solid) {
    const g = Math.max(ground(p.ax, p.az), ground(p.bx, p.bz), ground((p.ax + p.bx) / 2, (p.az + p.bz) / 2));
    return solid || Math.min(ay, by) - p.r <= g + FLOAT_CLEARANCE;
  }
  const tmp = { top: 0, bot: 0 };
  return {
    prims,
    /** A primitive exported by exportPrims (its extents were resolved against the page's terrain at build time). */
    insertRaw(p) { insert(p, p.bb[0], p.bb[1], p.bb[2], p.bb[3]); },
    addBox(cx, cy, cz, hx, hy, hz, yaw, name, grade = 0) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const ex = Math.abs(hx * c) + Math.abs(hz * s), ez = Math.abs(hx * s) + Math.abs(hz * c);
      const p = { t: 0, cx, cy, cz, hx, hy, hz, c, s, name, grade, bot: 0 };
      p.bot = boxBottom(p, cy);
      insert(p, cx - ex, cz - ez, cx + ex, cz + ez);
    },
    addCapsule(ax, ay, az, bx, by, bz, r, name, solid = false) {
      const p = { t: 1, ax, ay, az, bx, by, bz, r, name, grounded: false };
      p.grounded = onGround(p, ay, by, solid);
      insert(p, Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r);
    },
    /** The same box / capsule at another height, measured against the terrain as it is now: a landmark whose ground got
     *  finer moves only up or down, so the primitive keeps its cells. False when nothing changed. */
    setBoxY(p, cy) {
      const bot = boxBottom(p, cy);
      if (cy === p.cy && bot === p.bot) return false;
      p.cy = cy; p.bot = bot;
      return true;
    },
    setCapsuleY(p, ay, by, solid = false) {
      const grounded = onGround(p, ay, by, solid);
      if (ay === p.ay && by === p.by && grounded === p.grounded) return false;
      p.ay = ay; p.by = by; p.grounded = grounded;
      return true;
    },
    /** Top of the tallest primitive (box or capsule: towers, masts, cables, decks) covering (x, z), or -Infinity. */
    heightAt(x, z) {
      const a = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      let h = -Infinity;
      if (!a) return h;
      for (const p of a) {
        if (column(p, x, z, tmp) && tmp.top > h) h = tmp.top;
      }
      return h;
    },
    /** Vertical span of the obstacles covering (x, z): { bottom, top }. bottom = -Infinity when a grounded obstacle
     * covers the point; for bridge decks/cables/struts it is the underside of the lowest floating part. Nothing
     * there: { bottom: -Infinity, top: -Infinity }. Writes into `out` when given (no allocation). */
    spanAt(x, z, out = { bottom: -Infinity, top: -Infinity }) {
      out.bottom = Infinity; out.top = -Infinity;
      const a = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (a) {
        for (const p of a) {
          if (!column(p, x, z, tmp)) continue;
          if (tmp.top > out.top) out.top = tmp.top;
          if (tmp.bot < out.bottom) out.bottom = tmp.bot;
        }
      }
      if (out.top === -Infinity) out.bottom = -Infinity;
      return out;
    },
    hitTest(x, y, z, r) {
      stamp++;
      const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
      const k0 = Math.floor((z - r) / CELL), k1 = Math.floor((z + r) / CELL);
      for (let ix = i0; ix <= i1; ix++) for (let iz = k0; iz <= k1; iz++) {
        const a = cells.get(key(ix, iz));
        if (!a) continue;
        for (const p of a) {
          if (p.stamp === stamp) continue;
          p.stamp = stamp;
          if (p.t === 0) {
            const dx = x - p.cx, dz = z - p.cz, dy = y - p.cy;
            const lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
            const qx = lx - Math.max(-p.hx, Math.min(p.hx, lx));
            let station = Math.max(-p.hz, Math.min(p.hz, lz));
            const height = dy - (p.grade || 0) * station;
            let qy = height - Math.max(-p.hy, Math.min(p.hy, height));
            if (qy && p.grade) {
              // Closest point on the sloped roof or soffit, clipped to its two ends.
              const face = Math.sign(qy) * p.hy;
              station = Math.max(-p.hz, Math.min(p.hz, (lz + p.grade * (dy - face)) / (1 + p.grade*p.grade)));
              qy = dy - p.grade * station - face;
            }
            const qz = lz - station;
            if (qx * qx + qy * qy + qz * qz <= r * r) return p.name;
          } else {
            const ux = p.bx - p.ax, uy = p.by - p.ay, uz = p.bz - p.az;
            const wx = x - p.ax, wy = y - p.ay, wz = z - p.az;
            const L2 = ux * ux + uy * uy + uz * uz;
            const t = L2 > 0 ? Math.max(0, Math.min(1, (wx * ux + wy * uy + wz * uz) / L2)) : 0;
            const qx = wx - ux * t, qy = wy - uy * t, qz = wz - uz * t;
            const rr = r + p.r;
            if (qx * qx + qy * qy + qz * qz <= rr * rr) return p.name;
          }
        }
      }
      return null;
    },
  };
}

/** The grid's primitives as a message (copies, without the hit-test stamps): the sim worker's mirror inserts them. */
export function exportPrims(collision) {
  return { t: 'lm', prims: collision.prims.map((p) => { const { stamp, ...q } = p; return q; }) };
}

/** Heights of some primitives (setBoxY / setCapsuleY moved them) as a message: 3 numbers each, by their place in prims. */
export function exportHeights(collision, indices) {
  const i = Int32Array.from(indices), y = new Float64Array(i.length * 3);
  i.forEach((k, n) => { const p = collision.prims[k]; y.set(p.t === 0 ? [p.cy, p.bot, 0] : [p.ay, p.by, p.grounded ? 1 : 0], n * 3); });
  return { t: 'ly', i, y };
}
export function applyHeights(collision, m) {
  m.i.forEach((k, n) => {
    const p = collision.prims[k], a = m.y[n * 3], b = m.y[n * 3 + 1];
    if (p.t === 0) { p.cy = a; p.bot = b; } else { p.ay = a; p.by = b; p.grounded = m.y[n * 3 + 2] === 1; }
  });
}
