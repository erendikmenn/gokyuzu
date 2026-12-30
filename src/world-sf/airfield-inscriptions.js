// The small mandatory inscriptions in the regional packs were cut with
// offsets in metres from an 18.3 m runway font. At 2.59 m the diagonal
// of 2 doubles back, the stem of 4 lies outside its box and 6 closes up.
// Short, dimensionless outlines, baseline at zero. Additional rings are
// counters. Both colours share the exact edges, with no overlapping ink.
import { ShapeUtils, Vector2 } from 'three';

const figures = {
  0: [[0,2, 2,0, 6,0, 8,2, 8,18, 6,20, 2,20, 0,18],
      [2,3, 3,2, 5,2, 6,3, 6,17, 5,18, 3,18, 2,17]],
  1: [[0,15, 2.4,17, 2.4,0, 4.4,0, 4.4,20, 2.4,20, 0,18]],
  2: [[0,0, 8,0, 8,2, 2,2, 2,4, 8,13, 8,18, 6,20, 2,20, 0,18, 0,15, 2,15, 2,17, 3,18, 5,18, 6,17, 6,13.6, 0,4.6]],
  3: [[0,0, 6,0, 8,2, 8,8.5, 6.5,10, 8,11.5, 8,18, 6,20, 0,20, 0,18, 5,18, 6,17, 6,12, 5,11, 2,11, 2,9, 5,9, 6,8, 6,3, 5,2, 0,2]],
  4: [[0,5, 5,5, 5,0, 7,0, 7,5, 8,5, 8,7, 7,7, 7,20, 5,20, 0,7],
      [2.1,7.15, 5,7.15, 5,14.6]],
  5: [[0,0, 6,0, 8,2, 8,10, 6,12, 2,12, 2,18, 8,18, 8,20, 0,20, 0,10, 5,10, 6,9, 6,3, 5,2, 0,2]],
  6: [[0,2, 2,0, 6,0, 8,2, 8,9, 6,11, 2,11, 2,16, 4,18, 7,18, 7,20, 3,20, 0,17],
      [2,3, 3,2, 5,2, 6,3, 6,8, 5,9, 2,9]],
  7: [[1,0, 3.2,0, 8,17, 8,20, 0,20, 0,18, 6,18]],
  8: [[0,2, 2,0, 6,0, 8,2, 8,8.5, 6.5,10, 8,11.5, 8,18, 6,20, 2,20, 0,18, 0,11.5, 1.5,10, 0,8.5],
      [2,3, 3,2, 5,2, 6,3, 6,8, 5.25,9, 2.75,9, 2,8], [2,12, 2.75,11, 5.25,11, 6,12, 6,17, 5,18, 3,18, 2,17]],
  L: [[0,0, 8,0, 8,2, 2,2, 2,20, 0,20]],
  R: [[0,0, 2,0, 2,8, 3.2,8, 6,0, 8.2,0, 5.4,8, 6,8, 8,10, 8,18, 6,20, 0,20],
      [2,10, 5,10, 6,11, 6,17, 5,18, 2,18]],
  C: [[0,2, 2,0, 8,0, 8,2, 3,2, 2,3, 2,17, 3,18, 8,18, 8,20, 2,20, 0,18]],
  '-': [[0,9, 4.4,9, 4.4,11, 0,11]],
};
figures[9] = figures[6].map(path => path.map((v, i) => (i % 2 ? 20 : 8) - v));

function polygon(mesh, outer, holes = []) {
  const base = mesh.vertices.length;
  mesh.vertices.push(...outer);
  for (const hole of holes) mesh.vertices.push(...hole);
  for (const [a, b, c] of ShapeUtils.triangulateShape(outer, holes)) mesh.indices.push(base+a, base+b, base+c);
}

// Width and 3.6 m red rectangle from airports_build.py:_painted_sign.
// The asphalt, wear, depth, shadows and light response come from apt-paint.
const cache = new Map();
function inscription(text) {
  if (cache.has(text)) return cache.get(text);
  const widths = [...text].map(c => c === '1' || c === '-' ? 4.4 : 8);
  const units = widths.reduce((a, b) => a + b, 0);
  const half = .8 + .054 * units + .15 * (text.length - 1);
  const scale = (2*half - 1 - .28*(text.length-1)) / units;
  const red = { vertices: [], indices: [] }, white = { vertices: [], indices: [] };
  let pen = .5 - half;
  let left = -half;
  for (let i = 0; i < text.length; i++) {
    const [outside, ...holes] = figures[text[i]].map(path => {
      const points = [];
      for (let j = 0; j < path.length; j += 2) points.push(new Vector2(pen + path[j]*scale, (path[j+1]-10)*.13));
      return points;
    });
    polygon(white, outside, holes);
    for (const hole of holes) polygon(red, hole);
    pen += widths[i]*scale + .28;
    // Short spans follow the terrain even where the slab is cambered.
    const right = i === text.length-1 ? half : pen-.14;
    polygon(red, [new Vector2(left,-1.8), new Vector2(right,-1.8), new Vector2(right,1.8), new Vector2(left,1.8)], [outside]);
    left = right;
  }
  const label = { red, white, half };
  cache.set(text, label);
  return label;
}

// Only remesh a whole red rectangle immediately followed by its white
// characters, uniquely paired with a surveyed sign seven metres forward.
// Preserve clipped patches, other red paint and future unrecognised packs.
function match(signs, p, c, idx, start, split, end) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  let r = Infinity, w = Infinity, last = 0, area = 0;
  for (let j = start; j < end; j += 3) {
    const i = idx[j], k = idx[j+1], l = idx[j+2];
    if (c[i] !== c[k] || c[i] !== c[l]) return;
    if (j < split) r = Math.min(r, i, k, l);
    else { w = Math.min(w, i, k, l); last = Math.max(last, i, k, l); }
    const x = p[2*i], z = p[2*i+1];
    area += (p[2*k+1]-z)*(p[2*l]-x) - (p[2*k]-x)*(p[2*l+1]-z);
    for (let a = j; a < j+3; a++) {
      const t = idx[a]*2;
      x0 = Math.min(x0,p[t]); x1 = Math.max(x1,p[t]);
      z0 = Math.min(z0,p[t+1]); z1 = Math.max(z1,p[t+1]);
    }
  }
  const x = (x0+x1)/2, z = (z0+z1)/2;
  let found;
  for (const { sign, cos, sin } of signs) {
    const dx = x-sign.x, dz = z-sign.z, side = dx*cos+dz*sin;
    if (side > -6 || side < -65 || Math.abs(dx*sin-dz*cos-7) > .1) continue;
    const { red, white, half } = inscription(sign.t);
    if (Math.abs(area*.5 - 7.2*half) > .12 || red.indices.length + white.indices.length > end-start) continue;
    if (red.vertices.length > w-r || white.vertices.length > last-w+1) continue;
    // Adjacent holds can be almost parallel. Require the actual four
    // corners at this bearing, within the pack's centimetre rounding.
    let corners = 0;
    for (let j = r; j < w; j++) {
      const u = p[2*j]-x, v = p[2*j+1]-z;
      const a = u*cos+v*sin, b = u*sin-v*cos;
      if (Math.abs(Math.abs(a)-half) < .02 && Math.abs(Math.abs(b)-1.8) < .02)
        corners |= 1 << ((a>0 ? 2 : 0) + (b>0 ? 1 : 0));
    }
    if (corners !== 15) continue;
    if (found) return;
    found = { red, white, r, w, x, z, cos, sin };
  }
  if (!found) return;
  // Never move a yellow line or borrow vertices from a different patch.
  for (let j = r; j <= last; j++) if (c[j] !== (j < w ? 3 : 0)) return;
  return found;
}

export function holdInscriptions(signs, source, c, idx) {
  const panels = [];
  for (const sign of signs || []) {
    if (sign.s !== 'mand' || !/^\d{1,2}[LRC]?-\d{1,2}[LRC]?$/.test(sign.t)) continue;
    const h = sign.h * Math.PI / 180;
    panels.push({ sign, cos: Math.cos(h), sin: Math.sin(h) });
  }
  let p = source, from = 0, to = 0;
  if (panels.length) for (let i = 0; i < idx.length;) {
    if (c[idx[i]] !== 3) { i += 3; continue; }
    const first = i;
    while (c[idx[i]] === 3) i += 3;
    const split = i;
    while (c[idx[i]] === 0) i += 3;
    if (i === split) continue;
    const panel = match(panels, source, c, idx, first, split, i);
    if (!panel) continue;
    if (p === source) p = source.slice();
    const { red, white, r, w, x, z, cos, sin } = panel;
    idx.copyWithin(to, from, first);
    to += first-from;
    from = i;
    for (const [mesh, base] of [[red,r],[white,w]]) {
      let at = 2*base;
      for (const v of mesh.vertices) {
        p[at++] = x - v.x*cos - v.y*sin;
        p[at++] = z - v.x*sin + v.y*cos;
      }
      for (const j of mesh.indices) idx[to++] = base+j;
    }
  }
  if (!from) return { p, idx };
  idx.copyWithin(to, from);
  return { p, idx: idx.subarray(0, to + idx.length - from) };
}
