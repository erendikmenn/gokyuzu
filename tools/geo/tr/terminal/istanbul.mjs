// İstanbul Airport. Retain the 257 existing skylights, the service court
// and all four terrain anchors of the hall and its three boarding piers.
import { bays, edges, frontage, hall, ribbon, roof } from './kit.mjs';
import { letters } from './letters.mjs';

const angle = -1.918123;
function roofGrid(part, ring) {
  // Match the 32 × 30 m dome grid of airports_ist_models.ltfm_terminal.
  // The last row only has three complete cells under the angled canopy.
  const centre = (ring[0][0]+ring[7][0])/2;
  const edge = Math.max(...ring.map(p => p[1]));
  for (let j = 0; j < 14; ++j) {
    const v = edge+(j-11.5)*30;
    const first = j < 5 ? -11 : -9, end = j < 5 ? 11 : j < 13 ? 9 : -6;
    for (let i = first; i < end; ++i) {
      const x = centre+(i+.5)*32;
      for (const sign of [-1, 1]) {
        roof(part, 'white', [x-4.21, 44.62, v-sign*3.98-.21], [x+4.21, 44.62, v+sign*3.98-.21],
          [x+4.21, 44.62, v+sign*3.98+.21], [x-4.21, 44.62, v-sign*3.98+.21]);
      }
      // The seam follows the actual fall of the metal skin to the valley.
      roof(part, 'metal', [x-4.22, 44.6, v-4.02], [x-3.85, 44.6, v-4.02],
        [x-15.53, 39.15, v-15], [x-16., 39.15, v-15]);
    }
  }
}

function arches(w, count, { top = 39, rise = 6.8, depth = 3.3, simple = false } = {}) {
  const { part, length, plane, point, block } = w;
  const pitch = length/count;
  ribbon(w, top-.09, .92, depth, 'ivory');
  plane('glass', 0, length, 4.3, 5.37, .29);
  plane('metal', 0, length, 5.37, 5.84, .53);
  const cuts = simple ? 4 : 8;
  const shape = f => top-1.14-rise*(2*f-1)**2;
  for (let i = 0; i < count; ++i) {
    const start = i*pitch;
    const arch = (j, t, dy = 0) => point(start+pitch*j/cuts, shape(j/cuts)+dy, t);
    if (simple) plane('white', start, start+.73, .08, top, .78);
    else {
      // Keep the room-scale subdivisions visible on the very long hall faces.
      plane('fac_glass', start+.64, start+pitch-.64, 5.87, 17, .21, [[0, 2], [6, 2], [6, 0], [0, 0]]);
      block('white', start, top/2-1, .65, 1.26, top+2, 1.36, 'xXzZ');
      block('grey', start, 1.48, .69, 1.72, 4., 1.58, 'xXzZY');
      for (const y of [10.8, 17.02, 23.24, 29.46]) plane('dark', start, start+pitch, y, y+.22, .38);
    }
    for (let k = 0; k < cuts; ++k) {
      const a = arch(k, .73), b = arch(k+1, .73);
      part.quad('white', a, b, [b[0], top, b[2]], [a[0], top, a[2]]);
      part.quad('glass', arch(k, .76, -.38), arch(k+1, .76, -.38), arch(k+1, .76), arch(k, .76));
      if (!simple) {
        if (k && k%2 === 0) {
          const s = start+pitch*k/cuts;
          plane('grey', s-.16, s+.16, 5.87, shape(k/cuts), .41);
        }
        part.quad('ivory', a, arch(k, depth-.14), arch(k+1, depth-.14), b);
      }
    }
    if (!simple || i%3 === 1) {
      plane('lamp', start+pitch*.17, start+pitch*.83, 4.86, 5.09, .68);
      plane('navy', start+pitch*.33, start+pitch*.66, .1, 4.32, .53);
    }
    if (!simple && i%2) {
      const mid = start+pitch/2;
      block('ivory', mid, 10.49, 2.48, 13.8, 12.23, 5.16);
      plane('fac_terminal', mid-6.19, mid+6.19, 5.28, 15.82, 5.17, [[0, .58], [1.5, .58], [1.5, .12], [0, .12]]);
      block('metal', mid, 4.48, 2.75, 14.5, .59, 5.71);
      for (const dx of [-5.87, 5.87]) block('white', mid+dx, 1.31, 4.16, .84, 5.72, .79, 'xXzZ');
    }
  }
}

// Flared capitals and ribbed soffit span the existing curbside canopy.
// Keep the illuminated arch visible from below as well as from the air.
function publicHall(p, ring) {
  const w = frontage(p, ring[3], ring[4], 1);
  arches(w, 12, { depth: 3.7 });
  const apron = frontage(p, [-290, 263.77], [290, 259.96], 1);
  ribbon(apron, 37, 2.21, 1.49, 'ivory');
  const pitch = apron.length/12;
  for (let i = 0; i < 12; i++) {
    const curve = (j, z) => apron.point((i+j/8)*pitch, 30.28+6.31*Math.sin(Math.PI*j/8), -z);
    for (let j = 0; j < 8; ++j) {
      const a = curve(j, .1), b = curve(j+1, .1);
      const back = curve(j, 52), back2 = curve(j+1, 52);
      p.quad('ivory', a, b, [b[0], 37.2, b[2]], [a[0], 37.2, a[2]]);
      p.quad('grey', a, back, back2, b);
      p.beam('white', a, back, .37, .45, 'yzZ');
      p.beam('lamp', a, b, .33, .39, 'yzZ');
    }
    for (const d of [5.9, 47.6]) {
      const s = i*pitch;
      if (d > 40 || i === 0) apron.block('white', s, 15, -d, 1.36, 32, 1.36, 'xXzZ');
      const base = apron.point(s, 26.4, -d);
      for (const dx of [-3.1, 3.1]) p.beam('white', base, apron.point(s+dx, 33, -d), .86, .98, 'yYzZ');
    }
  }
  // External glazed entrances projecting into the covered service lane.
  for (const i of [1, 3, 5, 6, 8, 10]) {
    const s = (i+.5)*pitch;
    w.block('grey', s, 10.8, 6.7, 14, 23.6, 13.4);
    w.plane('fac_glass', s-6, s+6, 1.1, 21.64, 13.54, [[0, 4], [2, 4], [2, 0], [0, 0]]);
    w.block('metal', s, 12.53, 15.68, 15.7, .67, 5.61);
    w.plane('lamp', s-6.5, s+6.5, 12.38, 12.67, 18.56);
  }
  letters(apron, 'İSTANBUL HAVALİMANI', 32.43, 4.89, { out: 1.83 });
}

function gates(ctx, ring, local) {
  const byEdge = new Map();
  for (const j of ctx.meta.jetbridges) {
    const [x, z] = local(j.c[0]);
    let nearest = null;
    edges(ring, 5, ([a, b], [u, v], side, length, i) => {
      const dx = (u-a)/length, dz = (v-b)/length;
      const s = Math.min(length, Math.max(0, (x-a)*dx+(z-b)*dz));
      const distance = Math.hypot(a+s*dx-x, b+s*dz-z);
      if (distance < 6 && (!nearest || distance < nearest.distance)) nearest = { i, s, distance };
    });
    if (!nearest) continue;
    if (!byEdge.has(nearest.i)) byEdge.set(nearest.i, []);
    byEdge.get(nearest.i).push(nearest.s);
  }
  return byEdge;
}

function pier(ctx, index) {
  const id = 'w128253712'+(index+6);
  const { part, ring, local, mount } = hall(ctx, id, angle, 'terminal_ist_pier'+index);
  const at = gates(ctx, ring, local);
  edges(ring, 5, (a, b, side, length, i) => {
    if (i === [34, 40, 25][index]) return; // wall against the headhouse
    const w = frontage(part, a, b, side);
    const n = Math.ceil(length/33);
    if (length >= 13) arches(w, n, { top: 20.12, rise: 3.29, depth: 1.32, simple: true });
    // Follow the actual bridge roots. Short return walls have narrower gates.
    for (const root of at.get(i) || []) {
      const width = Math.min(length-.21, 11.6), half = width/2;
      const s = Math.min(length-half, Math.max(half, root));
      w.block('white', s, 9.92, 1.8, width, 9.48, 4.05);
      w.plane('fac_glass', s-half+.49, s+half-.49, 6.1, 14., 3.94, [[0, 2], [1.5, 2], [1.5, 0], [0, 0]]);
      w.block('grey', s, 5.1, 2.04, width+.69, .54, 4.62);
      w.plane('red', s-1.32, s+1.32, 6.34, 6.92, 4.01);
      w.block('metal', s, 1.74, 2.19, 1.79, 6.25, 1.13, 'xXzZ');
    }
  });
  mount();
}

export function istanbul(ctx) {
  const { part, ring, mount } = hall(ctx, 'w1282537125', angle, 'terminal_ist_hall');
  roofGrid(part, ring);
  const front = frontage(part, ring[0], ring[7], -1);
  arches(front, 16, { depth: 4.26 });
  for (const x of [184, 582]) letters(front, 'İSTANBUL', 21.4, 6.52, { out: 2.07, x });
  publicHall(part, ring);
  for (const i of [0, 2, 4, 6]) {
    const w = frontage(part, ring[i], ring[i+1], 1);
    arches(w, 4);
  }
  for (const i of [1, 5]) {
    const w = frontage(part, ring[i], ring[i+1], 1);
    bays(w, { top: 38, sill: 8.9, spacing: 13.8 });
  }
  mount();
  for (let i = 0; i < 3; ++i) pier(ctx, i);
}
