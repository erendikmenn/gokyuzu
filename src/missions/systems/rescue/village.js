// The snowed-in village (mission "Yolu kapanan köy"): a lane along the slope with the houses on both sides of it, trodden paths from the
// doors, power poles, bare poplars, a small mosque. layVillage() decides where everything stands and knows nothing of pictures;
// createVillage() draws it. The road beyond the last houses lies under the snow: only its poles show where it goes.
import * as THREE from 'three';
import { workshop } from './shape.js';
import { createWisps } from './fx.js';
import { houseGeometry, stackGeometry, stackOf, SNOW } from './props.js';

const STEP = 6, HALF = 25;                                                 // the lane: steps (m), and how many each way
export const LANE = 2.1;                                                   // half its width between the banks of snow

/**
 * Where the village stands round its landing place (0, 0). h(x, z) = ground there, blocked(x, z) = something of the map stands there,
 * r = random, from = heading (rad) the aircraft comes in on: no poles under it.
 */
export function layVillage({ h, blocked = () => false, r, n = 34, from = null, keep = 62 }) {
  // the lane follows the slope at one height as well as it can and bends round the landing place
  const walk = (x, z, a, k) => {
    const L = []; let cost = 0;
    for (let i = 0; i < k; i++) {
      let best = 1e9, at = null;
      for (let j = -3; j <= 3; j++) {
        const b = a + j * 0.045, X = x + Math.cos(b) * STEP, Z = z + Math.sin(b) * STEP, d = Math.hypot(X, Z), c = Math.abs(h(X, Z) - h(x, z)) * 3 + Math.abs(j) * 0.05 + Math.max(0, keep + 14 - d) * 0.8 + Math.max(0, d - 150) * 0.02 + (blocked(X, Z) ? 50 : 0);
        if (c < best) { best = c; at = [X, Z, b]; }
      }
      [x, z, a] = at; cost += best; L.push({ x, z });
    }
    return { L, cost };
  };
  let lane = null, low = 1e9;
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * 6.2832, d = keep + 22, x = Math.cos(a) * d, z = Math.sin(a) * d, f = walk(x, z, a + Math.PI / 2, HALF), b = walk(x, z, a - Math.PI / 2, HALF);
    const L = [...b.L.reverse(), { x, z }, ...f.L]; let c = f.cost + b.cost;
    for (const p of L) { const out = Math.hypot(p.x, p.z), ux = p.x / out, uz = p.z / out; c += Math.max(0, Math.abs(h(p.x + ux * 14, p.z + uz * 14) - h(p.x - ux * 14, p.z - uz * 14)) - 3) * 0.5; if (from !== null && -(Math.sin(from) * ux - Math.cos(from) * uz) > 0.86 && out < 170) c += 4; }
    if (c < low) { low = c; lane = L; }
  }
  const dir = (i) => { const a = lane[Math.max(0, i - 1)], b = lane[Math.min(lane.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
  const steep = (x, z) => Math.max(Math.abs(h(x + 6, z) - h(x - 6, z)), Math.abs(h(x, z + 6) - h(x, z - 6))) / 12;
  const taken = [], free = (x, z, q) => Math.hypot(x, z) > keep && !blocked(x, z) && !taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.q + q) ** 2);
  const clear = (x, z, q) => lane.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > q * q);
  const face = (dx, dz) => Math.atan2(-dx, -dz);
  /** Beside the lane at its i-th point: side ±1, off metres from its middle. */
  const beside = (i, side, off, along = 0) => { const p = lane[i], [dx, dz] = dir(i); return { x: p.x - dz * side * off + dx * along, z: p.z + dx * side * off + dz * along, dx: dz * side, dz: -dx * side, i }; };
  const mid = HALF, houses = [], paths = [], stacks = [];
  let mosque = null;
  for (let k = 0; k < 40 && !mosque; k++) {
    const i = mid + (k % 2 ? 1 : -1) * (k >> 1) % 9, far = Math.hypot(beside(i, 1, 17.5).x, beside(i, 1, 17.5).z) > Math.hypot(lane[i].x, lane[i].z) ? 1 : -1, p = beside(i, k < 18 ? far : -far, 17.5);   // (away from where the aircraft comes down)
    if (steep(p.x, p.z) > 0.26 || !free(p.x, p.z, 12) || !clear(p.x, p.z, 14)) continue;
    mosque = { x: p.x, z: p.z, a: face(p.dx, p.dz) }; taken.push({ x: p.x, z: p.z, q: 11 }); paths.push([[p.x + p.dx * 6, p.z + p.dz * 6], [lane[p.i].x, lane[p.i].z]]);
  }
  const house = (i, side, off, along) => {
    const p = beside(i, side, off, along); if (houses.length >= n || steep(p.x, p.z) > 0.25 || !free(p.x, p.z, 7.5) || !clear(p.x, p.z, 10)) return false;
    const a = face(p.dx, p.dz) + (r() - 0.5) * 0.34, k = Math.floor(r() * 3), D = [-Math.sin(a), -Math.cos(a)], S = [Math.cos(a), -Math.sin(a)], door = [p.x + D[0] * 4.1 + S[0] * 0.5, p.z + D[1] * 4.1 + S[1] * 0.5];
    houses.push({ x: p.x, z: p.z, a, k, t: 0.82 + 0.34 * r() }); taken.push({ x: p.x, z: p.z, q: 7.5 });
    const to = lane[Math.min(lane.length - 1, Math.max(0, i + Math.round((r() - 0.5) * 2)))], m = [(door[0] + to.x) / 2 + (r() - 0.5) * 3, (door[1] + to.z) / 2 + (r() - 0.5) * 3]; paths.push([door, m, [to.x, to.z]]);
    if (r() < 0.4) { const q = [p.x - D[0] * 3 + S[0] * 11, p.z - D[1] * 3 + S[1] * 11]; if (free(q[0], q[1], 2.5) && clear(q[0], q[1], 6)) { stacks.push({ x: q[0], z: q[1], a }); taken.push({ x: q[0], z: q[1], q: 2.5 }); } }
    return true;
  };
  for (const [off, step, some] of [[12.5, 3, 0.94], [33, 4, 0.62]]) for (let i = 3; i < lane.length - 3; i += step) for (const side of [1, -1]) if (r() < some) house(i, side, off + r() * 3, (r() - 0.5) * 5);
  // the line of poles on one side of the lane, from the last house but one out along the buried road; wires sag between them, a few go into the houses
  const poles = []; for (let i = 0; i < lane.length; i += 7) { const p = beside(i, 1, 4.0); poles.push({ x: p.x, z: p.z, a: Math.atan2(-dir(i)[1], dir(i)[0]) }); }
  const drops = []; for (let i = 0; i < houses.length && drops.length < 9; i += 2) { const H = houses[i]; let j = 0, b = 1e9; poles.forEach((p, q) => { const d = (p.x - H.x) ** 2 + (p.z - H.z) ** 2; if (d < b) { b = d; j = q; } }); if (b < 34 * 34) drops.push([j, i]); }
  // bare poplars: a row behind the lane's upper end, a few by the mosque
  const trees = [], tree = (x, z) => { if (trees.length < 14 && Math.hypot(x, z) > keep + 12 && free(x, z, 1.6) && clear(x, z, 5)) { trees.push({ x, z, a: r() * 6.283, s: 0.82 + 0.36 * r() }); taken.push({ x, z, q: 1.4 }); } };
  if (mosque) for (let j = 0; j < 4; j++) tree(mosque.x + Math.sin(mosque.a) * 10 + Math.cos(mosque.a) * (j * 4.2 - 6), mosque.z + Math.cos(mosque.a) * 10 - Math.sin(mosque.a) * (j * 4.2 - 6));
  for (const [i0, side] of [[6, -1], [lane.length - 16, -1], [6, 1], [lane.length - 16, 1]]) for (let j = 0; j < 8; j++) { const p = beside(i0 + j, side, 25 + (r() - 0.5) * 1.6); tree(p.x, p.z); }
  return { lane, houses, paths, poles, drops, trees, mosque, stacks };
}

/** A small village mosque: stone walls, a low tin roof under snow, one minaret with its loudspeakers. The door looks along -z. */
export function mosqueGeometry() {
  const w = workshop(), wall = '#cfc6b4', tin = '#8b969b', h = 4.4, X = 5.0, Z = 4.4;
  w.box(0, h / 2 - 1.2, 0, X * 2, h + 2.4, Z * 2, wall); w.box(0, h + 0.06, 0, X * 2 + 0.7, 0.16, Z * 2 + 0.7, tin);
  const E = [[-X - 0.3, h + 0.14, -Z - 0.3], [X + 0.3, h + 0.14, -Z - 0.3], [X + 0.3, h + 0.14, Z + 0.3], [-X - 0.3, h + 0.14, Z + 0.3]], a = [-1.0, h + 2.1, 0], b = [1.0, h + 2.1, 0];
  w.poly([E[1], E[0], a, b], SNOW).poly([E[3], E[2], b, a], SNOW).poly([E[0], E[3], a], SNOW).poly([E[2], E[1], b], tin);
  for (const s of [-1, 1]) for (const q of [-3.2, 0, 3.2]) { if (s < 0 && !q) continue; w.box(q, 2.0, s * (Z + 0.012), 0.8, 1.7, 0.05, '#2a333a'); w.box(q, 2.95, s * (Z + 0.012), 0.5, 0.25, 0.05, '#2a333a'); w.box(q, 1.1, s * (Z + 0.06), 1.0, 0.1, 0.16, SNOW); }
  w.box(0, 1.1, -(Z + 0.02), 1.4, 2.3, 0.07, '#4d3422'); w.box(0, 2.6, -(Z + 0.85), 2.6, 0.12, 1.7, tin); w.box(0, 2.72, -(Z + 0.85), 2.5, 0.16, 1.6, SNOW); for (const s of [-1, 1]) w.box(s * 1.15, 1.2, -(Z + 1.55), 0.12, 2.8, 0.12, '#6a5138');
  // the minaret
  const mx = X + 1.3, mz = -Z + 1.2, R = (y, q, c) => ({ at: [mx, y, mz], r: [q, q], c });
  w.box(mx, 0.9, mz, 2.0, 4.4, 2.0, wall); w.tube([R(3.0, 0.98, wall), R(3.8, 0.72, wall), R(11.4, 0.62, '#d8d0c0'), R(11.8, 1.10, '#c4bba8'), R(12.0, 1.10, '#c4bba8')], { seg: 12 });
  w.tube([R(12.0, 1.12, '#c4bba8'), R(12.9, 1.12, '#c4bba8')], { seg: 12 }); w.tube([R(12.0, 0.52, '#d8d0c0'), R(14.4, 0.52, '#d8d0c0')], { seg: 12 }); w.tube([R(14.4, 0.66, tin), R(17.4, 0.05, tin)], { seg: 12 }); w.tube([R(17.4, 0.05, '#c9a13a'), R(18.0, 0.02, '#c9a13a')], { seg: 5 });
  for (let i = 0; i < 4; i++) { const q = i / 4 * 6.2832 + 0.6; w.box(mx + Math.cos(q) * 0.95, 13.25, mz + Math.sin(q) * 0.95, 0.42, 0.36, 0.42, '#7d8488'); }
  return w.build();
}
/** A wooden power pole (its foot below the snow), the cross arm along x. */
export function poleGeometry() {
  const w = workshop(), c = '#5b4a3a'; w.tube([{ at: [0, -1, 0], r: [0.15, 0.15], c }, { at: [0, 8.2, 0], r: [0.10, 0.10], c }], { seg: 6 }); w.box(0, 7.7, 0, 1.7, 0.12, 0.10, c);
  for (const x of [-0.75, 0.75]) w.box(x, 7.85, 0, 0.07, 0.18, 0.07, '#dfe4e4'); w.box(0, 8.25, 0, 0.24, 0.10, 0.24, SNOW); return w.build();
}
/** A bare poplar, fifteen metres: the branches go up close to the trunk. */
export function poplarGeometry(r) {
  const w = workshop(), bark = '#6d6357', twig = '#5a5048', T = (y) => 0.24 * (1 - y / 15.6) + 0.015; w.tube([0, 5, 10, 15].map((y) => ({ at: [0, y ? y : -0.6, 0], r: [T(y), T(y)], c: bark })), { seg: 5 });
  for (let i = 0; i < 30; i++) {
    const y = 2.4 + 10.6 * (i / 30), a = i * 2.4 + r() * 0.5, l = (3.6 - 2.0 * (i / 30)) * (0.8 + 0.4 * r()), out = 0.24 * l, b = 0.05 * (1.2 - i / 30), dx = Math.cos(a), dz = Math.sin(a);
    const p = [dx * 0.05, y, dz * 0.05], q = [dx * out, y + l * 0.55, dz * out], e = [dx * out * 1.35, y + l, dz * out * 1.35];
    for (const [ux, uz] of [[-dz, dx], [dx * 0.4, dz * 0.4]]) w.poly([[p[0] - ux * b, p[1], p[2] - uz * b], [p[0] + ux * b, p[1], p[2] + uz * b], [q[0] + ux * b * 0.6, q[1], q[2] + uz * b * 0.6], [e[0], e[1], e[2]], [q[0] - ux * b * 0.6, q[1], q[2] - uz * b * 0.6]], twig);
    for (const s of [-1, 1]) { const f = [q[0] - dz * s * 0.35 * l * 0.4 + dx * 0.1, q[1] + l * 0.42, q[2] + dx * s * 0.35 * l * 0.4 + dz * 0.1]; w.poly([[q[0] - dz * 0.02, q[1] - 0.2, q[2] + dx * 0.02], [q[0] + dz * 0.02, q[1] - 0.2, q[2] - dx * 0.02], f], twig); }
  }
  return w.build();
}

/** Ribbons over the snow in one mesh: [{ line: [[x, z] …], row: [[off, up, colour, alpha] …], fade }]. settle(k) puts k corners on the ground again. */
export function ribbons(list, groundAt) {
  const pos = [], col = [], idx = [], up = [], c = new THREE.Color();
  for (const { line, row, fade = 0 } of list) {
    const base = pos.length / 3, W = row.length;
    line.forEach(([x, z], i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, end = fade ? Math.min(1, i / fade, (line.length - 1 - i) / fade) : 1, wob = 1 + 0.14 * Math.sin(x * 0.61 + z * 0.37);
      row.forEach(([off, y, hue, al], j) => { pos.push(x + nx * off * wob, 0, z + nz * off * wob); up.push(y * (0.75 + 0.5 * Math.abs(Math.sin(x * 0.23 + z * 0.31 + (off > 0 ? 2 : 0))))); Array.isArray(hue) ? c.setRGB(...hue) : c.set(hue); col.push(c.r, c.g, c.b, al * end); if (i && j) { const q = base + i * W + j; idx.push(q, q - 1, q - W - 1, q, q - W - 1, q - W); } });
    });
  }
  const g = new THREE.BufferGeometry(), P = new THREE.Float32BufferAttribute(pos, 3); g.setAttribute('position', P); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
  let at = 0, moved = true;
  return { geometry: g, settle(k) { for (let i = 0; i < k; i++) { const y = groundAt(P.getX(at), P.getZ(at)) + up[at]; if (Math.abs(y - P.getY(at)) > 0.06) { P.setY(at, y); moved = true; } if (++at === P.count) { at = 0; if (moved) { moved = false; g.computeVertexNormals(); P.needsUpdate = true; g.attributes.normal.needsUpdate = true; } } } }, all() { at = 0; moved = true; this.settle(P.count); } };
}
/** What lies on the snow is drawn a little toward the eye: the ground under it is drawn a little differently. */
export function trodden() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  mvPosition.xyz *= 0.994; gl_Position = projectionMatrix * mvPosition;'); };
  m.customProgramCacheKey = () => 'rescue-trodden'; return m;
}

/** Many different things that never move, in one mesh: one draw, and one for each shadow. parts: [geometry, places][]; set() lifts each to its y. */
export function oneMesh(parts, material) {
  const L = parts.flatMap(([, P]) => P), size = (k) => parts.reduce((n, [g, P]) => n + (k ? g.index ? g.index.count : g.attributes.position.count : g.attributes.position.count) * P.length, 0), N = size(0), pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), idx = new Uint32Array(size(1)), from = [];
  let v = 0, i = 0;
  for (const [g, P] of parts) for (const e of P) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, C = Math.cos(e.a), S = Math.sin(e.a), k = e.s || 1, t = e.t || 1; from.push([v, p.count, 0]);
    for (let j = 0; j < (g.index ? g.index.count : p.count); j++) idx[i++] = v + (g.index ? g.index.getX(j) : j);
    for (let j = 0; j < p.count; j++, v++) {
      pos.set([e.x + (C * p.getX(j) + S * p.getZ(j)) * k, p.getY(j) * k, e.z + (C * p.getZ(j) - S * p.getX(j)) * k], v * 3); nor.set([C * n.getX(j) + S * n.getZ(j), n.getY(j), C * n.getZ(j) - S * n.getX(j)], v * 3); col.set([c.getX(j) * t, c.getY(j) * t, c.getZ(j) * t], v * 3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, L, set() { L.forEach((e, q) => { const f = from[q], d = e.y - f[2]; if (!d) return; f[2] = e.y; for (let j = f[0]; j < f[0] + f[1]; j++) pos[j * 3 + 1] += d; }); g.attributes.position.needsUpdate = true; } };
}

/** All of it, in the axes of the landing place. o: { ground(x, z), blocked, r, light, from, wind, home, body } → { group, far (cast shadows from afar), puffs, update() } */
export function createVillage({ ground, blocked, r, light, from, wind, home, body, cloth = body }) {
  const V = layVillage({ h: ground, blocked, r, n: light ? 20 : 34, from }), group = new THREE.Group(), far = []; group.name = 'village';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), sets = [];
  const many = (name, geo, L, shadow = true, mat = body) => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, L.length)); im.name = name; im.count = L.length; im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; group.add(im); if (shadow) far.push(im);
    const S = { im, L, set() { L.forEach((e, i) => im.setMatrixAt(i, m.compose(v.set(e.x, e.y, e.z), q.setFromAxisAngle(up, e.a), s.setScalar(e.s || 1)))); im.instanceMatrix.needsUpdate = true; } };
    if (L.some((e) => e.t)) L.forEach((e, i) => im.setColorAt(i, c.setScalar(e.t))); sets.push(S); return S;
  };
  const solid = oneMesh([...[0, 1, 2].map((k) => [houseGeometry(k), V.houses.filter((e) => e.k === k)]), [stackGeometry(), V.stacks], [poleGeometry(), V.poles], [mosqueGeometry(), V.mosque ? [V.mosque] : []]], body);
  solid.mesh.name = 'village_houses'; group.add(solid.mesh); far.push(solid.mesh); sets.push(solid);
  many('village_poplar', poplarGeometry(r), V.trees, !light, cloth);
  // the lane between its banks, the paths from the doors (trodden snow, bluish; both ends lost in the snow), and one down to where the stretcher waits
  const near = V.lane.reduce((a, p) => ((p.x - home.x) ** 2 + (p.z - home.z) ** 2 < (a.x - home.x) ** 2 + (a.z - home.z) ** 2 ? p : a)), cut = (A) => { const L = []; for (let i = 0; i + 1 < A.length; i++) { const [a, b] = [A[i], A[i + 1]], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let j = 0; j < k; j++) L.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); } L.push(A[A.length - 1]); return L; };
  const T = [0.60, 0.63, 0.68], P = [0.74, 0.81, 0.92], D = [0.42, 0.42, 0.43], S = [1.02, 1.10, 1.24];
  const road = ribbons([
    ...V.paths.concat([[[near.x, near.z], [(near.x + home.x) / 2 + 3, (near.z + home.z) / 2 - 2], [home.x, home.z]]]).map((p) => ({ line: cut(p), fade: 2.5, row: [[-1.1, 0.02, S, 0], [-0.62, 0.10, S, 0.6], [-0.30, 0.0, P, 0.9], [0.30, 0.0, P, 0.9], [0.62, 0.10, S, 0.6], [1.1, 0.02, S, 0]] })),
    { line: V.lane.map((p) => [p.x, p.z]), fade: 4, row: [[-4.4, 0.0, S, 0], [-3.1, 0.75, S, 1], [-LANE, 0.06, T, 1], [-1.15, 0.02, D, 1], [-0.7, 0.03, T, 1], [0.7, 0.03, T, 1], [1.15, 0.02, D, 1], [LANE, 0.06, T, 1], [3.1, 0.75, S, 1], [4.4, 0.0, S, 0]] },
  ], ground), ways = new THREE.Mesh(road.geometry, trodden()); ways.name = 'village_ways'; ways.receiveShadow = true; ways.frustumCulled = false; ways.renderOrder = 1; group.add(ways);
  // the wires: two between the poles, one into a house here and there
  const spans = []; for (let i = 0; i + 1 < V.poles.length; i++) for (const x of [-0.75, 0.75]) spans.push([V.poles[i], V.poles[i + 1], x, x, 7.95, 7.95, 0.8]); for (const [i, j] of V.drops) spans.push([V.poles[i], V.houses[j], 0.75, 0, 7.95, 3.4, 0.35]);
  const K = 6, W = new THREE.BufferGeometry(), wp = new THREE.Float32BufferAttribute(new Float32Array(spans.length * K * 6), 3); W.setAttribute('position', wp);
  const lines = new THREE.LineSegments(W, new THREE.LineBasicMaterial({ color: 0x2a2c30, transparent: true, opacity: 0.5 })); lines.name = 'village_wires'; lines.frustumCulled = false; group.add(lines);
  const string = () => { let o = 0; for (const [a, b, ax, bx, ya, yb, sag] of spans) { const p = [a.x + Math.cos(a.a) * ax, a.y + ya, a.z - Math.sin(a.a) * ax], e = [b.x + Math.cos(b.a) * bx, b.y + yb, b.z - Math.sin(b.a) * bx], at = (t) => [p[0] + (e[0] - p[0]) * t, p[1] + (e[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (e[2] - p[2]) * t]; for (let i = 0; i < K; i++) for (const t of [i / K, (i + 1) / K]) { const u = at(t); wp.setXYZ(o++, u[0], u[1], u[2]); } } wp.needsUpdate = true; };
  const all = sets.flatMap((q_) => q_.L); let n = 0, moved = false;
  const place = () => { for (const q_ of sets) q_.set(); string(); };
  for (const e of all) e.y = ground(e.x, e.z); place(); road.all();
  const roofs = V.houses.filter((_, i) => i % 4 === 0).slice(0, 5), puffs = createWisps({ n: 5, life: 16, rise: 20, s0: 0.28, s1: 3.6, dense: 0.8, wind, from: [0.50, 0.51, 0.53], to: [0.74, 0.76, 0.79] }, (i, w) => { const h = roofs[i], H = h ? stackOf(h.k) : null; if (h) w.set(h.x + Math.cos(h.a) * H[0] + Math.sin(h.a) * H[2], h.y + H[1], h.z - Math.sin(h.a) * H[0] + Math.cos(h.a) * H[2], (i * 0.618) % 1); else w.set(0, 0, 0, -1); });
  group.add(puffs.mesh);
  return {
    plan: V, group, far, puffs,
    /** Finer ground comes under it as one flies in: one thing a frame, the lane bit by bit. */
    update() { if (!all.length) return; const e = all[n], y = ground(e.x, e.z); if (Math.abs(y - e.y) > 0.15) { e.y = y; moved = true; } if (++n === all.length) { n = 0; if (moved) { moved = false; place(); } } road.settle(24); },
  };
}
