// Fewer triangles for the parts the F-16's builders make (gear.mjs, exterior.mjs): whatever moves the surface by less than `error`
// metres goes, creases and colour edges stay (normals and colours count in the error). Parts smaller than that go altogether.
import { MeshoptSimplifier } from 'meshoptimizer';

/** Largest change of the surface: at the closest view of the outside a millimetre is less than a pixel; phones get their own file. */
export const ERROR = { full: .0008, phone: .0022 };

/** `more`: how much coarser a part may be, by its node's name, for what is only seen from farther away. */
export async function lighten(airframe, error, more = {}) {
  await MeshoptSimplifier.ready;
  let before = 0, after = 0;
  for (const node of airframe.nodes.values()) for (const [mat, group] of node.groups) {
    const most = error * (more[node.name] || 1);
    const g = group.full || group;                         // (the same airframe can be made lighter again, from the start)
    const count = g.p.length / 3, look = new Float32Array(count * 6);
    for (let k = 0; k < count; k++) for (let j = 0; j < 3; j++) { look[6 * k + j] = g.n[3 * k + j]; look[6 * k + 3 + j] = g.c[3 * k + j] ?? 0; }
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.i), new Float32Array(g.p), 3, look, 6, [.002, .002, .002, .012, .012, .012].map((w) => w * most / .0008), null, 0, most, ['ErrorAbsolute', 'Prune', 'Permissive']);
    before += g.i.length / 3; after += kept.length / 3;
    const map = new Map(), out = { p: [], n: [], c: [], uv: [], i: [] };
    for (const v of kept) {
      if (!map.has(v)) {
        map.set(v, map.size);
        for (const key of ['p', 'n', 'c']) if (g[key].length) out[key].push(...g[key].slice(3 * v, 3 * v + 3));
        if (g.uv.length) out.uv.push(...g.uv.slice(2 * v, 2 * v + 2));
      }
      out.i.push(map.get(v));
    }
    node.groups.set(mat, { ...out, full: g });
  }
  return { before, after };
}
