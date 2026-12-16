// Offline apron tessellation in the same world X/Z frame as terrain-sampler.js.
// The runtime drapes the points it reads to ground + 5 cm. A coarse chord can
// run through a hill, and a chord over a hollow can bury paint and wheels.
const CLEARANCE = .05;
const key = (i, j) => Math.min(i, j) * 65536 + Math.max(i, j);

function area(a, b, c) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

// Incremental Delaunay triangulation, confined to ONE old face. Its outline is
// convex and every insertion lies on or inside it. All faces are clockwise in
// X/Z, so a negative circumcircle determinant puts p inside the circle.
function insert(faces, points, id) {
  const p = points[id], next = [], boundary = new Map();
  for (const face of faces) {
    const [a, b, c] = face.map(i => points[i]);
    const u = a.x - p.x, v = a.z - p.z, l = b.x - p.x, m = b.z - p.z, r = c.x - p.x, s = c.z - p.z;
    const det = (u*u + v*v) * (l*s - r*m) - (l*l + m*m) * (u*s - r*v) + (r*r + s*s) * (u*m - l*v);
    if (det >= -1e-10) {
      next.push(face);
      continue;
    }
    // Only the perimeter of the cavity survives. Interior edges occur twice.
    for (let k = 0; k < 3; k++) {
      const i = face[k], j = face[(k + 1) % 3], edge = key(i, j);
      if (!boundary.delete(edge)) boundary.set(edge, [i, j]);
    }
  }
  if (!boundary.size) throw new Error('Unresolved apron sample');
  for (const [i, j] of boundary.values()) {
    const d = area(points[i], points[j], p);
    if (Math.abs(d) < 1e-8) continue; // inserting p on a boundary segment
    if (d > 0) throw new Error('Inverted apron face');
    next.push([i, j, id]);
  }
  return next;
}

// On every overlap of a terrain triangle and a pavement triangle their height
// difference is affine. Extrema occur at overlap vertices: terrain corners in
// the pavement face, or crossings of a face edge with a terrain edge.
function edgeHit(a, b, sample, step, both) {
  const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y;
  let above = 0, below = 0, hit;
  function crossings(u, v) {
    if (u === v) return;
    for (let k = Math.ceil(Math.min(u, v) / step) * step; k < Math.max(u, v); k += step) {
      const t = (k - u) / (v - u);
      if (t <= 0 || t >= 1) continue;
      const x = a.x + t * dx, z = a.z + t * dz;
      const diff = sample(x, z) - (a.y + t * dy);
      if ((both ? Math.abs(diff) : diff) > Math.max(above, below)) hit = { x, z };
      above = Math.max(above, diff);
      if (both) below = Math.max(below, -diff);
    }
  }
  crossings(a.x, b.x);
  crossings(a.z, b.z);
  crossings(a.x - a.z, b.x - b.z); // terrain cell diagonal
  // Bound the whole error swing on a shared edge before inserting interior
  // samples. Checking each sign separately can produce thin alternating cuts.
  if (above + below > CLEARANCE) return { ...hit, error: above + below };
}

function interiorHit(a, b, c, sample, step, both) {
  const d = area(a, b, c);
  const minX = Math.ceil(Math.min(a.x, b.x, c.x) / step) * step, maxX = Math.max(a.x, b.x, c.x);
  const minZ = Math.ceil(Math.min(a.z, b.z, c.z) / step) * step, maxZ = Math.max(a.z, b.z, c.z);
  let hit, error = CLEARANCE;
  for (let x = minX; x < maxX; x += step) for (let z = minZ; z < maxZ; z += step) {
    const p = { x, z };
    const u = area(a, p, c) / d, v = area(a, b, p) / d;
    if (u <= 1e-8 || v <= 1e-8 || u + v >= 1 - 1e-8) continue;
    const diff = sample(x, z) - (a.y + u * (b.y - a.y) + v * (c.y - a.y));
    const miss = both ? Math.abs(diff) : diff;
    if (miss > error) {
      error = miss;
      hit = { x, z, error };
    }
  }
  return hit;
}

export function refineApron({ positions, indices, origin: [ox, oz], sample, step }) {
  if (!(step > 0) || !Number.isFinite(step + ox + oz) || positions.length % 2 || indices.length % 3)
    throw new Error('Invalid apron input');
  const points = [], ids = new Map(), faces = [], contacts = new Set(), borders = new Set();
  const memo = [new Map(), new Map()];
  const rounded = ({ x, z }) => ({ x: Math.fround(x - ox), z: Math.fround(z - oz) });

  function vertex({ x, z }) {
    const local = rounded({ x, z }), address = local.x + ',' + local.z;
    if (ids.has(address)) return ids.get(address);
    const y = sample(x, z), id = points.length;
    if (!Number.isFinite(x + y + z) || id >= 65535) throw new Error('Invalid apron vertex');
    points.push({ x, y, z });
    ids.set(address, id);
    return id;
  }
  for (let i = 0; i < positions.length; i += 2) {
    const id = vertex({ x: positions[i] + ox, z: positions[i + 1] + oz });
    if (id !== i / 2) throw new Error('Duplicate apron input vertex');
  }
  for (let i = 0; i < indices.length; i += 3) {
    const t = [indices[i], indices[i + 1], indices[i + 2]];
    if (!t.every(k => points[k])) throw new Error('Invalid apron index');
    faces.push(t);
  }

  function edge(i, j, both) {
    const cache = memo[Number(both)], id = key(i, j);
    if (!cache.has(id)) cache.set(id, edgeHit(points[Math.min(i, j)], points[Math.max(i, j)], sample, step, both));
    return cache.get(id);
  }
  function worst([i, j, k], both) {
    let hit;
    for (const item of [edge(i, j, both), edge(j, k, both), edge(k, i, both),
      interiorHit(points[i], points[j], points[k], sample, step, both)]) {
      if (item && (!hit || item.error > hit.error)) hit = item;
    }
    return hit;
  }
  // Select only old faces where terrain penetrates the 5 cm apron offset.
  // Their immediate neighbours share the same cuts along the join.
  for (const face of faces) {
    if (!worst(face, false)) continue;
    contacts.add(face);
    for (let j = 0; j < 3; j++) borders.add(key(face[j], face[(j + 1) % 3]));
  }

  const output = [];
  let transitions = 0;
  for (const face of faces) {
    const both = contacts.has(face);
    let local = [face], cuts = 0;
    function add(hit) {
      if (++cuts > 128) throw new Error('Apron refinement did not converge');
      const id = vertex(hit);
      local = insert(local, points, id);
      return id;
    }
    function join(i, j) {
      const hit = edge(i, j, true);
      if (!hit) return;
      const mid = add(hit);
      join(i, mid);
      join(mid, j);
    }
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3];
      if (borders.has(key(a, b))) join(a, b);
    }
    if (!both && !cuts) {
      output.push(...face);
      continue;
    }
    if (!both) transitions++;
    for (;;) {
      let hit;
      for (const t of local) {
        const next = worst(t, both);
        if (next && (!hit || next.error > hit.error)) hit = next;
      }
      if (!hit) break;
      add(hit);
    }
    for (const [i, j, k] of local) {
      if (area(rounded(points[i]), rounded(points[j]), rounded(points[k])) >= 0)
        throw new Error('Degenerate apron face after packing');
      output.push(i, j, k);
    }
  }
  const packed = new Float32Array(points.length * 2);
  points.forEach(({ x, z }, i) => { packed[i * 2] = x - ox; packed[i * 2 + 1] = z - oz; });
  return { positions: packed, indices: new Uint16Array(output), contacts: contacts.size, transitions };
}
