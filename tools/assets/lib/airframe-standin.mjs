// The light copy a cold start shows until the full model has arrived. It is cut
// from the finished exterior, so both share their outline, markings and baked
// shade. Parts the rig moves or hides early on keep their node names: the
// landing gear, its doors, the canopy, the pilot and the cabin.
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Airframe } from './airframe.mjs';

const kept = /^(gear_door_.+|canopy|pilot|interior_lite)$/;
const target = name => kept.test(name) ? name : name.replace(/^(?:gear|wheel)_(nose|main_[LR]).*$/, 'gear_$1');
const isGear = name => /^gear_(nose|main_[LR])$/.test(name);

// `shell` and `detail` are the largest surface deviations in metres: the skin
// and glass make the outline, the rest are fittings that lose their small loose parts.
// `own` = { material: deviation } for one that lies between the two.
export async function standIn(full, name, { shell = .003, detail = .015, mapSize = 1024, own: deviations = {} } = {}) {
  await MeshoptSimplifier.ready;
  const a = new Airframe(name), parts = new Map();
  for (const node of full.nodes.values()) {
    const key = target(node.name);
    const own = kept.test(key) || isGear(key);
    // The pivot is that of the full model's node of the same name.
    if (own && !a.nodes.has(key)) a.node(key, full.nodes.get(key).pivot);
    const dest = own ? a.nodes.get(key) : a.root;
    for (const [mat, group] of node.groups) {
      const id = mat === 'visor' ? 'solid' : mat;
      if (!parts.has(dest)) parts.set(dest, new Map());
      const groups = parts.get(dest);
      if (!groups.has(id)) groups.set(id, { p: [], n: [], c: [], uv: [], i: [] });
      const out = groups.get(id), start = out.p.length / 3;
      for (let k = 0; k < group.p.length; k++) out.p.push(group.p[k] + node.pivot[k % 3] - dest.pivot[k % 3]);
      for (const k of ['n', 'c', 'uv']) for (const v of group[k]) out[k].push(v);
      for (const v of group.i) out.i.push(start + v);
    }
  }
  for (const [mat, opts] of full.materials) {
    const { texture, normal, surface, ...rest } = opts;
    a.paint(mat, texture ? { ...rest, texture: await sharp(texture).resize(mapSize, mapSize, { fit: 'fill' }).png().toBuffer() } : opts);
  }
  for (const [node, groups] of parts) {
    for (const [mat, group] of groups) node.groups.set(mat, reduce(group, deviations[mat] ?? (mat === 'skin' || mat === 'canopy_glass' ? shell : detail)));
  }
  return a;
}

function reduce(group, error) {
  const { p, n, c, uv } = group, count = p.length / 3;
  // Join equal vertices first, or every facet would hold its neighbours in place.
  const seen = new Map(), remap = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = [p, n, c].map(a => [0, 1, 2].map(k => Math.round(a[i * 3 + k] * 1e5)).join()).join() +
      (uv.length ? ',' + Math.round(uv[i * 2] * 1e5) + ',' + Math.round(uv[i * 2 + 1] * 1e5) : '');
    if (!seen.has(key)) seen.set(key, i);
    remap[i] = seen.get(key);
  }
  const look = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    look.set([n[i * 3], n[i * 3 + 1], n[i * 3 + 2], c[i * 3], c[i * 3 + 1], c[i * 3 + 2]], i * 6);
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(group.i, v => remap[v]), new Float32Array(p), 3,
    look, 6, [.02, .02, .02, .1, .1, .1], null, 0, error, ['ErrorAbsolute', 'Prune']);
  const [index, used] = MeshoptSimplifier.compactMesh(indices);
  const out = { p: [], n: [], c: [], uv: [], i: [...indices] };
  for (let i = 0; i < count; i++) {
    const to = index[i];
    if (!(to < used)) continue;
    for (const [k, w] of [['p', 3], ['n', 3], ['c', 3], ['uv', 2]]) {
      if (group[k].length) for (let j = 0; j < w; j++) out[k][to * w + j] = group[k][i * w + j];
    }
  }
  return out;
}
