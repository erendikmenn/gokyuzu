// Wheel wells for the airshow aircraft. A convex outline (x, z) is cut out of the
// finished skin. The piece that comes out becomes the outside of the door, so its
// curve, paint and panel lines run on when it is shut. All positions are absolute.
import * as THREE from 'three';

const linear = c => new THREE.Color(c).toArray();
const lerp = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => ({ p: a.p.map((v, i) => lerp(v, b.p[i], t)), n: a.n.map((v, i) => lerp(v, b.n[i], t)),
  c: a.c.map((v, i) => lerp(v, b.c[i], t)), uv: a.uv.map((v, i) => lerp(v, b.uv[i], t)) });
// Positive outside an outline edge, whichever way round the outline is given.
const edges = outline => {
  const area = outline.reduce((sum, [x, z], i) => { const [X, Z] = outline[(i + 1) % outline.length]; return sum + x * Z - X * z; }, 0);
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length], s = Math.sign(area) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return ([x, , z]) => s * ((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0]));
  });
};

function split(polygon, side) {
  const out = [], within = [];
  polygon.forEach((v, i) => {
    const w = polygon[(i + 1) % polygon.length], d = side(v.p), e = side(w.p);
    if (d >= 0) out.push(v);
    if (d <= 0) within.push(v);
    if (d * e < 0) { const x = blend(v, w, d / (d - e)); out.push(x); within.push(x); }
  });
  return [out, within];
}

function put(node, mat, triangles) {
  if (!node.groups.has(mat)) node.groups.set(mat, { p: [], n: [], c: [], uv: [], i: [] });
  const g = node.groups.get(mat), seen = new Map();
  for (const triangle of triangles) for (const v of triangle) {
    const key = [v.p, v.n, v.c, v.uv].flat().map(x => x.toFixed(5)).join();
    if (!seen.has(key)) {
      seen.set(key, g.p.length / 3);
      g.p.push(...v.p.map((x, i) => x - node.pivot[i]));
      g.n.push(...v.n); g.c.push(...v.c); g.uv.push(...v.uv);
    }
    g.i.push(seen.get(key));
  }
}

// Removes everything of this material inside the outline and below `top`. The parts
// below `sheet` are the visible skin and are returned, the rest was hidden behind it.
export function cut(node, mat, outline, { top, sheet = top }) {
  const g = node.groups.get(mat), sides = edges(outline), index = [], added = [], taken = [];
  const vertex = i => ({ p: [0, 1, 2].map(k => g.p[i * 3 + k] + node.pivot[k]), n: g.n.slice(i * 3, i * 3 + 3),
    c: g.c.slice(i * 3, i * 3 + 3), uv: g.uv.slice(i * 2, i * 2 + 2) });
  const fan = polygon => polygon.slice(2).map((v, i) => [polygon[0], polygon[i + 1], v]);
  for (let i = 0; i < g.i.length; i += 3) {
    const ids = g.i.slice(i, i + 3), triangle = ids.map(vertex);
    if (triangle.every(v => v.p[1] > top) || sides.some(d => triangle.every(v => d(v.p) > -1e-6))) { index.push(...ids); continue; }
    let rest = triangle;
    const kept = [];
    for (const side of sides) {
      const [out, within] = split(rest, side);
      if (out.length > 2) kept.push(...fan(out));
      rest = within;
      if (rest.length < 3) break;
    }
    if (rest.length < 3) { index.push(...ids); continue; }
    added.push(...kept);
    if (triangle.reduce((y, v) => y + v.p[1] / 3, 0) < sheet) taken.push(...fan(rest));
  }
  // Drop the vertices nothing uses any more, then add the trimmed border.
  const used = new Map(), next = { p: [], n: [], c: [], uv: [], i: [] };
  for (const i of index) {
    if (!used.has(i)) {
      used.set(i, used.size);
      for (const [k, w] of [['p', 3], ['n', 3], ['c', 3], ['uv', 2]]) next[k].push(...g[k].slice(i * w, i * w + w));
    }
    next.i.push(used.get(i));
  }
  node.groups.set(mat, next);
  put(node, mat, added);
  return taken;
}

// Height of the removed skin, also just outside it.
export function level(pieces) {
  return (x, z) => {
    let best = Infinity, y = 0;
    for (const [a, b, c] of pieces) {
      const [ax, ay, az] = a.p, [bx, by, bz] = b.p, [cx, cy, cz] = c.p;
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-10) continue;
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
      const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      const miss = Math.max(0, -u, -v, u + v - 1);
      if (miss < best) { best = miss; y = ay + u * (by - ay) + v * (cy - ay); }
      if (!miss) break;
    }
    return y;
  };
}

const inset = (outline, d) => {
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  return outline.map(([x, z]) => [x - Math.sign(x - cx) * Math.min(d, Math.abs(x - cx)), z - Math.sign(z - cz) * Math.min(d, Math.abs(z - cz))]);
};
// Where a line of constant z crosses the outline.
const crossing = (outline, z) => {
  const x = [];
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    if ((az - z) * (bz - z) < 0) x.push(lerp(ax, bx, (z - az) / (bz - az)));
  });
  return [Math.min(...x), Math.max(...x)];
};
function beam(a, node, mat, tint, p, q, height, width) {
  const d = new THREE.Vector3(...q).sub(new THREE.Vector3(...p));
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize());
  a.box(node, mat, tint, p.map((v, i) => (v + q[i]) / 2), [d.length(), height, width], { quaternion });
}

// The removed skin with a frame and stiffeners inside. `plain` is a flat spot of the
// skin texture, so a door still takes one draw.
export function door(a, node, mat, pieces, outline, { thick = .03, inside = '#dfe3df', rim = '#8b939c', plain, frames = 4 }) {
  const y = level(pieces), tint = linear(inside);
  put(node, mat, pieces);
  put(node, mat, pieces.map(t => [t[0], t[2], t[1]].map(v => ({ p: [v.p[0], v.p[1] + thick, v.p[2]], n: v.n.map(x => -x), c: tint, uv: plain }))));
  const g = node.groups.get(mat), start = g.uv.length / 2;
  const mid = outline.reduce((s, p) => [s[0] + p[0] / outline.length, s[1] + p[1] / outline.length], [0, 0]);
  outline.forEach((p, i) => wall(a, node, mat, rim, p, outline[(i + 1) % outline.length], mid, true, 1, y, (x, z) => y(x, z) + thick));
  const frame = inset(outline, .035), zs = frame.map(p => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let i = 0; i < frames; i++) {
    const z = lerp(z0, z1, (i + .5) / frames), [l, r] = crossing(frame, z);
    beam(a, node, mat, inside, [l, y(l, z) + thick + .008, z], [r, y(r, z) + thick + .008, z], .02, .035);
  }
  frame.forEach(([x, z], i) => {
    const [X, Z] = frame[(i + 1) % frame.length];
    if (Math.hypot(X - x, Z - z) > .05) beam(a, node, mat, inside, [x, y(x, z) + thick + .005, z], [X, y(X, Z) + thick + .005, Z], .014, .03);
  });
  for (let i = start; i < g.uv.length / 2; i++) { g.uv[i * 2] = plain[0]; g.uv[i * 2 + 1] = plain[1]; }
}

// One side of the outline from `low` to `high`, facing in (a well) or out (a door edge).
function wall(a, node, mat, tint, p, q, mid, outward, rows, low, high) {
  const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / .3));
  // The grid's own normal is du × dv with dv up: (-dz, 0, dx).
  const inward = -(q[1] - p[1]) * (mid[0] - p[0]) + (q[0] - p[0]) * (mid[1] - p[1]) > 0;
  a.grid(node, mat, tint, n, rows, (u, v) => {
    const x = lerp(p[0], q[0], u), z = lerp(p[1], q[1], u);
    return [x, lerp(low(x, z), high(x, z), v), z];
  }, { reverse: inward === outward });
}

// Box well with frames, roof beams and a few pipes, all in one existing material.
export function well(a, node, mat, outline, y, { roof, tint = '#c9cec8', frame = '#aab1ad', pipes = ['#30353c', '#8f979d'] }) {
  const mid = outline.reduce((s, p) => [s[0] + p[0] / outline.length, s[1] + p[1] / outline.length], [0, 0]);
  const top = () => roof, zs = outline.map(p => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs);
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    wall(a, node, mat, tint, p, q, mid, false, 3, y, top);
    if (length < .6) return;
    // Stiffeners stand on the long walls.
    const n = Math.round(length / .24), nudge = Math.sign(mid[0] - p[0]) * .012;
    for (let k = 1; k < n; k++) {
      const x = lerp(p[0], q[0], k / n) + nudge, z = lerp(p[1], q[1], k / n), low = y(x, z) + .02;
      a.box(node, mat, frame, [x, (low + roof) / 2, z], [.024, roof - low, .03]);
    }
    pipes.forEach((color, k) => {
      const h = roof - .12 - k * .1, r = .011 + k * .005, x = t => lerp(p[0], q[0], t) + nudge * (2.6 + k);
      a.rod(node, mat, color, [x(.04), h, lerp(p[1], q[1], .04)], [x(.96), h, lerp(p[1], q[1], .96)], r, { sides: 6 });
    });
  });
  const face = outline.map(([x, z]) => [x, roof, z]);
  const area = outline.reduce((sum, [x, z], i) => { const [X, Z] = outline[(i + 1) % outline.length]; return sum + x * Z - X * z; }, 0);
  a.face(node, mat, tint, face, { reverse: area < 0 });
  for (let k = 1; k < 5; k++) {
    const z = lerp(z0, z1, k / 5), [l, r] = crossing(outline, z);
    a.box(node, mat, frame, [(l + r) / 2, roof - .02, z], [r - l, .04, .045]);
  }
}
