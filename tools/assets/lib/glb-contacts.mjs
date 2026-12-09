// Gear contacts of an aircraft GLB against its spec (tools/deploy/build_dist.mjs, tests/glb-contacts.test.mjs).
// The game places the wheels where the GLB's contact_* empties are (src/aircraft/<id>/model.js reads them, the
// flight model takes them over spec.contacts), while spec.structure.tail and the tests are written against
// spec.contacts: a GLB from before a gear change (NF-5A: mains moved 0.65 m aft) would put the tail point somewhere
// the nozzle is not. Only the GLB's JSON chunk is read (node names and transforms; Draco / KTX2 payloads untouched).
import fs from 'node:fs';

/** The JSON chunk of a binary glTF. */
export function glbJson(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('GLB: first chunk is not JSON');
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

// column-major 4x4 (glTF)
function trs(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1];
}
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

/** World positions (scene root frame) of the nodes whose names match `re`: { name: [x, y, z] }. */
export function nodePositions(json, re = /^contact_/) {
  const parent = {};
  (json.nodes || []).forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const out = {};
  (json.nodes || []).forEach((n, i) => {
    if (!re.test(n.name || '')) return;
    let m = trs(n);
    for (let p = parent[i]; p != null; p = parent[p]) m = mul(trs(json.nodes[p]), m);
    out[n.name] = [m[12], m[13], m[14]];
  });
  return out;
}

/**
 * Problems (strings; [] = fine) of the GLBs `files` (path list) against spec.contacts: every spec contact present as a
 * node of the same name within `tol` metres. A GLB without any contact_* node is reported too (the model would fall
 * back to its built-in contacts, not the spec's).
 */
export function checkContacts(spec, files, tol = 0.02) {
  const bad = [];
  for (const file of files) {
    let pos;
    try { pos = nodePositions(glbJson(fs.readFileSync(file))); } catch (e) { bad.push(`${file}: ${e.message}`); continue; }
    if (!Object.keys(pos).length) { bad.push(`${file}: no contact_* nodes`); continue; }
    for (const c of spec.contacts || []) {
      const p = pos[c.name], q = c.position || c;
      if (!p) { bad.push(`${file}: ${c.name} missing`); continue; }
      const d = Math.hypot(p[0] - q.x, p[1] - q.y, p[2] - q.z);
      if (d > tol) bad.push(`${file}: ${c.name} at (${p.map((v) => v.toFixed(3)).join(', ')}), spec (${q.x}, ${q.y}, ${q.z}): ${d.toFixed(3)} m off`);
    }
  }
  return bad;
}
