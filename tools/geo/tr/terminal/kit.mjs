// Plan coordinates are in the original airport frame, in metres. A hall uses
// its own long axis (u) and depth (v), with the source GLB's exact terrain anchor.
import { Part } from '../../airport-detail.mjs';

export const mix = (a, b, t) => a+(b-a)*t;
export const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const lerp = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
export const distance = ([x, z], [u, v]) => Math.hypot(x-u, z-v);

export function hall({ meta, gltf, add }, id, degrees, anchor = 'terminal_'+id) {
  const b = meta.buildings.find(r => r.id === id);
  const node = gltf.nodes.find(n => n.name === anchor);
  if (!b || !node || node.rotation || node.scale) throw new Error('Unexpected terminal anchor '+anchor);
  const [x, , z] = node.translation;
  const a = degrees*Math.PI/180, cs = Math.cos(a), sn = Math.sin(a);
  const local = ([u, v]) => [(u-x)*cs+(v-z)*sn, (v-z)*cs-(u-x)*sn];
  const ring = b.poly.map(local);
  const part = new Part(id);
  return { part, ring, local, mount() { add(anchor, part, { yaw: -a }); } };
}

// North and south roof limits on a vertical section through a curved or stepped plan.
export function section(ring, u) {
  const hits = [];
  let a = ring.at(-1);
  for (const b of ring) {
    if ((a[0] <= u) !== (b[0] <= u)) hits.push(mix(a[1], b[1], (u-a[0])/(b[0]-a[0])));
    a = b;
  }
  if (!hits.length) throw new Error('Roof section outside terminal at '+u);
  return [Math.min(...hits), Math.max(...hits)];
}

export function edges(ring, minLength, fn) {
  const at = k => ring[(k+1)%ring.length];
  const side = Math.sign(ring.reduce((s, [x, v], i) => s+at(i)[0]*v-x*at(i)[1], 0));
  ring.forEach((a, i) => {
    const b = at(i), length = distance(a, b);
    if (length >= minLength) fn(a, b, side, length, i);
  });
}

// Varying cross sections can share the same roof helpers. Orient their lit
// face up, even when the surveyed perimeter runs in the opposite direction.
export function roof(part, material, a, b, c, d) {
  if ((b[2]-a[2])*(c[0]-a[0]) < (b[0]-a[0])*(c[2]-a[2])) [b, d] = [d, b];
  const uv = material.startsWith('roof_') ? [a, b, c, d].map(([x, , z]) => [x/18, z/18]) : undefined;
  part.quad(material, a, b, c, d, uv);
}

// Roof glazing uses the lower part of the existing curtain wall, near the
// sill. The narrow mullions and the night interior stay in its mip chain.
export function sky(part, a, b, c, d, dark = false) {
  const t = dark ? .47 : .31;
  part.quad('fac_terminal', a, d, c, b, [[0, t+.08], [0, t], [1, t], [1, t+.08]]);
}

// A panel basis following an arbitrary surveyed edge, positive offset out of the wall.
export function frontage(part, [x, z], [u, v], side) {
  const length = Math.hypot(u-x, v-z);
  const dx = (u-x)/length, dz = (v-z)/length;
  const yaw = -Math.atan2(dz, dx);
  const point = (s, h, t = 0) => [x+dx*s-dz*t*side, h, z+dz*s+dx*t*side];
  const plane = (mat, x0, x1, y0, y1, t, uv) => {
    const l = side < 0 ? x1 : x0, r = side < 0 ? x0 : x1;
    part.quad(mat, point(l, y0, t), point(r, y0, t), point(r, y1, t), point(l, y1, t), uv);
  };
  const block = (mat, s, h, t, w, height, depth, faces) =>
    part.box(mat, point(s, h, t), [w, height, depth], yaw, faces);
  return { part, length, side, point, plane, block };
}

export function ribbon(w, bottom, thickness, out, finish = 'white', start = 0, end = w.length) {
  const { part, point, plane } = w;
  plane(finish, start, end, bottom, bottom+thickness, out);
  const y = bottom+thickness;
  roof(part, finish, point(start, y, -.09), point(start, y, out), point(end, y, out), point(end, y, -.09));
  roof(part, 'dark', point(start, bottom, -.09), point(start, bottom, out), point(end, bottom, out), point(end, bottom, -.09));
}

// Inset band, overhanging eave and cast fins. The background glazing stays
// on the original curtain wall. Ground-level openings remain unobstructed.
export function bays(w, { top = 20, sill = 7.8, spacing = 13, depth = 1.1, colour = 'white', slim = false } = {}) {
  const { length, plane, block } = w;
  const n = Math.max(1, Math.round(length/spacing)), pitch = length/n;
  ribbon(w, top-.48, .57, depth+.48, colour);
  plane('dark', 0, length, top-1.12, top-.48, .19);
  ribbon(w, sill-.61, .62, depth*.94, colour);
  plane('glass', 0, length, sill-1.03, sill-.63, .21);
  if (!slim) {
    plane('metal', 0, length, mix(sill, top, .6), mix(sill, top, .6)+.23, .23);
    plane('fac_terminal', 0, length, sill-3.51, sill-1.32, .13, [[0, .57], [n, .57], [n, .27], [0, .27]]);
    plane('metal', 0, length, sill-3.72, sill-3.52, .23);
  }
  for (let i = 0; i < n; ++i) {
    const s = (i+.5)*pitch;
    if (slim) plane(colour, s-.29, s+.29, sill, top-.48, .47);
    else {
      block(colour, s, (sill+top-.48)/2, depth*.39, .43, top-.48-sill, depth*.73, 'xXzZ');
      plane('dark', s-.38, s+.38, .21, sill-.68, .16);
    }
    if (i%3 === 0) plane('lamp', s-pitch*.37, s-.43, sill-.44, sill-.23, depth*.94+.08);
  }
}

export function canopy(w, start, end, height, depth, n) {
  const { part, plane, point, block } = w;
  const pitch = (end-start)/n;
  ribbon(w, height, .52, depth, 'ivory', start, end);
  plane('lamp', start+.3, end-.3, height-.18, height+.02, depth-.04);
  for (let i = 0; i < n; ++i) {
    const s = start+(i+.5)*pitch;
    block('metal', s, (height-2)/2, depth*.69, .48, height+2, .52, 'xXzZ');
    for (const j of [-1, 1])
      part.beam('white', point(s, height*.66, depth*.69), point(s+j*pitch*.21, height, depth*.88), .29, .39, 'yYzZ');
  }
}
