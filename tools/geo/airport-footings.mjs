#!/usr/bin/env node
// A concrete footing under every airport building that would stand in the air: a building is dropped to the ground at one
// anchor and its walls reach 3 m below that, so on a slope the low side hung up to 11 m above the ground (Istanbul
// Airport's service buildings beside the cuttings, the east side of its terminal, Atatürk's offices, Esenboğa's terminal;
// the hangars have foundations of their own, tr/hangars).
// The strip follows the wall on the outside and ends 30 cm in the ground of the published terrain. It is one named layer
// (airport-detail.mjs): everything else in the file stays byte for byte.
//   node tools/geo/airport-footings.mjs ltfm ltfj ltba ltac [--dry]     after the building file or the terrain was rebuilt
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { addAirportDetail, Part } from './airport-detail.mjs';

export const STEP = 2, OUT = 0.06, LAP = 0.4, DEEP = 0.3;   // m: along the wall, proud of it, over its lower edge, into the ground

/** The ring moved outwards by d (corners mitred, at most three times d). */
export function widen(ring, d) {
  const area = ring.reduce((s, [x, z], i) => { const [u, w] = ring[(i+1)%ring.length]; return s+x*w-u*z; }, 0), side = area > 0 ? 1 : -1;
  return ring.map((p, i) => {
    const a = ring[(i+ring.length-1)%ring.length], b = ring[(i+1)%ring.length];
    const n = [[a, p], [p, b]].map(([s, t]) => { const l = Math.hypot(t[0]-s[0], t[1]-s[1]) || 1; return [(t[1]-s[1])/l*side, -(t[0]-s[0])/l*side]; });
    const m = [n[0][0]+n[1][0], n[0][1]+n[1][1]], l = Math.hypot(...m) || 1, k = d/Math.max(l/2, 1/3);
    return [p[0]+m[0]/l*k, p[1]+m[1]/l*k];
  });
}

/** Faces of one building's footing: ground(x, z) = metres above its anchor, skirt = how far its walls reach below that (both in
 *  the building's own coordinates); null = none needed. */
export function footing(name, rings, ground, skirt = 3, material = 'concrete') {
  const part = new Part(name);
  rings.forEach((ring, k) => {
    const r = ring.filter(([x, z], i) => { const [u, w] = ring[(i+1)%ring.length]; return Math.hypot(x-u, z-w) > .01; });
    if (r.length < 3) return;
    const wall = widen(r, k ? -OUT : OUT);   // (a courtyard's wall is seen from inside)
    wall.forEach((a, i) => {
      const b = wall[(i+1)%wall.length], n = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1])/STEP));
      const at = t => [a[0]+(b[0]-a[0])*t/n, a[1]+(b[1]-a[1])*t/n];
      const low = Array.from({ length: n+1 }, (_, j) => Math.min(...[-.75, -.5, -.25, 0, .25, .5, .75].map(o => ground(...at(Math.min(n, Math.max(0, j+o)))))));
      for (let j = 0; j < n; j++) {
        if (Math.min(low[j], low[j+1]) > -skirt+.05) continue;
        const [p, q] = [at(j), at(j+1)], y = [low[j], low[j+1]].map(h => Math.min(h, -skirt)-DEEP), top = LAP-skirt;
        part.quad(material, [p[0], y[0], p[1]], [q[0], y[1], q[1]], [q[0], top, q[1]], [p[0], top, p[1]]);
      }
    });
  });
  return part.faces.length ? part : null;
}

/** How far a building reaches below its anchor: its walls 3 m, the hangars' own foundations (tr/hangars) 16 m. */
function skirtOf(gltf, node) {
  const low = [node, ...(node.children || []).map(i => gltf.nodes[i]).filter(n => !/^footings_/.test(n.name))].flatMap(n => (gltf.meshes[n.mesh]?.primitives ?? [])
    .map(p => gltf.accessors[p.attributes.POSITION].min[1]*(n.scale?.[1] ?? 1)+(n === node ? 0 : n.translation?.[1] ?? 0)));
  return Math.max(0, -Math.min(0, ...low));
}

export async function addFootings(root, icao, dryRun = false) {
  const id = icao.toLowerCase(), tr = !['ltfm', 'ltfj', 'ltba'].includes(id);
  const ground = tr ? (await import('../../tests/tr-data.mjs')).loadRegionalTerrain().fly
    : (await import('./airport_refine.mjs')).terrainSurface(resolve(root, 'assets/ist/terrain'));
  const done = [];
  const stats = await addAirportDetail({ root, icao, layer: 'footings', dryRun }, ({ meta, gltf, add }) => {
    const [ox, oz] = meta.origin, roots = new Map(gltf.scenes[gltf.scene ?? 0].nodes.map(i => [(gltf.nodes[i].name || ''), gltf.nodes[i]]));
    for (const b of meta.buildings) {
      if (b.minh > 0) continue;   // (stands on columns)
      const name = [...roots.keys()].find(k => k.endsWith('_'+b.id) && !k.startsWith('sign_')), node = roots.get(name);
      if (!node || node.rotation || node.scale || node.matrix) continue;
      const [x, , z] = node.translation || [0, 0, 0], g0 = ground(x+ox, z+oz);
      const part = footing(b.id, [b.poly, ...(b.holes || [])].map(r => r.map(p => [p[0]-x, p[1]-z])), (u, w) => ground(u+x+ox, w+z+oz)-g0, skirtOf(gltf, node));
      if (!part) continue;
      add(name, part);
      done.push([b.id, b.kind, part.faces.length, Math.min(...part.faces.map(f => f.points[0][1]))]);
    }
  });
  return { ...stats, done };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  for (const icao of process.argv.slice(2).filter(a => !a.startsWith('--'))) {
    const s = await addFootings(root, icao, process.argv.includes('--dry'));
    console.log(icao, `${s.done.length} buildings, ${s.triangles} triangles, ${s.before} -> ${s.after} bytes${s.changed ? '' : ' (was there)'}`);
    for (const d of s.done.sort((a, b) => a[3]-b[3]).slice(0, 6)) console.log('  ', d[0], d[1], d[2], 'faces, down to', d[3].toFixed(1), 'm');
  }
}
