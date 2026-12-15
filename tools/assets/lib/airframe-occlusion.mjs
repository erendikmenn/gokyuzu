// Bake contact shadows into the existing linear vertex colours. Voxelise only
// the opaque shells, then gather a cosine-weighted hemisphere per vertex.
// This is offline work. No lightmaps, shaders or additional draws at runtime.
const rays = [];
for (let i = 0; i < 64; i++) {
  const z = (i + .5) / 32 - 1;
  const r = Math.sqrt(1 - z * z), angle = Math.PI * (3 - Math.sqrt(5)) * i;
  rays.push(r * Math.cos(angle), r * Math.sin(angle), z);
}

export function bakeOcclusion(model, { cell, reach, strength = .8, casts = () => true } = {}) {
  if (!(cell > 0 && reach >= cell && strength >= 0 && strength <= 1)) throw new Error('Invalid occlusion settings');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const work = [];
  for (const node of model.nodes.values()) {
    if (node.name.startsWith('screen_')) continue;
    for (const [name, group] of node.groups) {
      const mat = model.materials.get(name);
      if (mat.opacity < 1 || mat.emissive) continue;
      const p = group.p;
      for (let i = 0; i < p.length; i++) {
        const k = i % 3, pos = p[i] + node.pivot[k];
        lo[k] = Math.min(lo[k], pos);
        hi[k] = Math.max(hi[k], pos);
      }
      work.push({ node, group, cast: casts(node.name, name) });
    }
  }
  if (!work.length) return;
  const steps = Math.ceil(reach / cell);
  // Pad enough for a ray to miss the model without any inner-loop bounds checks.
  const pad = steps + 4;
  const [nx, ny, nz] = hi.map((max, k) => Math.ceil((max - lo[k]) / cell) + 2 * pad);
  if (nx * ny * nz > 64 * 1024 * 1024) throw new Error('Occlusion grid is too fine');
  const slice = nx * ny, grid = new Uint8Array(slice * nz);
  const point = (x, y, z) => Math.floor(x) + nx * Math.floor(y) + slice * Math.floor(z);
  for (const item of work) {
    const { group: { p, i }, node } = item;
    const pos = item.pos = new Float32Array(p.length);
    for (let j = 0; j < p.length; ++j) pos[j] = (p[j] + node.pivot[j % 3] - lo[j % 3]) / cell + pad;
    if (!item.cast) continue;
    for (let j = 0; j < i.length; j += 3) {
      const a = i[j] * 3, b = i[j + 1] * 3, c = i[j + 2] * 3;
      const x = pos[a], y = pos[a + 1], z = pos[a + 2];
      const ux = pos[b] - x, uy = pos[b + 1] - y, uz = pos[b + 2] - z;
      const vx = pos[c] - x, vy = pos[c + 1] - y, vz = pos[c + 2] - z;
      const n = 1 + Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) * 1.4);
      for (let row = 0; row <= n; ++row) {
        const f = row / n;
        const rx = x + f * ux, ry = y + f * uy, rz = z + f * uz;
        for (let col = 0; col <= n - row; ++col) {
          const g = col / n;
          grid[point(rx + g * vx, ry + g * vy, rz + g * vz)] = 1;
        }
      }
    }
  }
  for (const { pos, group: { n, c } } of work) {
    for (let i = 0; i < pos.length; i += 3) {
      const ax = n[i], ay = n[i + 1], az = n[i + 2];
      const x = pos[i] + ax * 1.3, y = pos[i + 1] + ay * 1.3, z = pos[i + 2] + az * 1.3;
      let scale = 0, blocked = 0;
      for (let j = 0; j < rays.length; j += 3) {
        const dx = rays[j], dy = rays[j + 1], dz = rays[j + 2];
        const cos = dx * ax + dy * ay + dz * az;
        if (cos <= 0) continue;
        scale += cos;
        for (let d = 1; d <= steps; ++d) {
          if (!grid[point(x + d * dx, y + d * dy, z + d * dz)]) continue;
          blocked += cos * (1 - (d - 1) / steps);
          break;
        }
      }
      if (!scale) continue;
      const light = 1 - strength * Math.pow(blocked / scale, .72);
      c[i] *= light;
      c[i + 1] *= light;
      c[i + 2] *= light;
    }
  }
}
