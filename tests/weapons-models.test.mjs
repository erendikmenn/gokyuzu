// The models of what hangs under the aircraft (src/weapons/models/stores.glb) against the catalog: every one is there with its
// copy for afar, as large as the catalog says, within the budget, and all alike so that hang.js can merge them.
import { readFileSync } from 'node:fs';
import { STORES, CARRIERS } from '../src/weapons/catalog.js';

let fail = 0;
const check = (name, ok, note = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };

const file = readFileSync(new URL('../src/weapons/models/stores.glb', import.meta.url));
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
const ref = JSON.parse(readFileSync(new URL('../blender/weapons/ref.json', import.meta.url)));
const NEAR = 2500, FAR = 350;

const model = (name) => {
  const node = gltf.nodes.find((n) => n.name === name);
  if (!node) return null;
  const parts = gltf.meshes[node.mesh].primitives, p = parts[0], at = gltf.accessors[p.attributes.POSITION];
  return { node, parts: parts.length, kinds: Object.keys(p.attributes).sort().join(), min: at.min, max: at.max, float: at.componentType === 5126, triangles: gltf.accessors[p.indices].count / 3 };
};

check('file at most 3 MB', file.length <= 3 * 1024 * 1024, `${(file.length / 1048576).toFixed(2)} MB`);
check('one material with one texture', gltf.materials.length === 1 && gltf.images.length === 1 && !!gltf.materials[0].pbrMetallicRoughness.baseColorTexture);
check('no extensions the loader would need help with', !(gltf.extensionsRequired || []).length, (gltf.extensionsRequired || []).join());

const kinds = new Set();
for (const s of [...STORES, ...CARRIERS]) {
  const near = model(s.id), far = model(`${s.id}_lod`);
  check(`${s.id}: model and copy for afar`, !!near && !!far);
  if (!near || !far) continue;
  for (const m of [near, far]) kinds.add(m.kinds);
  const plain = [near, far].every((m) => m.parts === 1 && m.float && !m.node.translation && !m.node.rotation && !m.node.scale);
  check(`${s.id}: one part each, in its own frame`, plain);
  check(`${s.id}: triangles`, near.triangles <= NEAR && far.triangles <= FAR, `${near.triangles} / ${far.triangles}`);
  if (!s.length) continue;
  const size = near.max.map((v, i) => v - near.min[i]), want = [s.width, s.height, s.length];
  check(`${s.id}: box within 2 % of the catalog`, size.every((v, i) => Math.abs(v - want[i]) <= want[i] * 0.02), size.map((v) => v.toFixed(3)).join(' × '));
  check(`${s.id}: nose where the catalog says`, Math.abs(near.min[2] - s.noseZ) < 0.01, near.min[2].toFixed(3));
  check(`${s.id}: reaches up to its hooks`, near.max[1] >= s.hookY - 0.002);
  check(`${s.id}: the copy fills the same length`, Math.abs(far.max[2] - near.max[2]) < 0.05 && Math.abs(far.min[2] - near.min[2]) < 0.02);
  check(`${s.id}: its numbers have a source`, !!ref[s.source]);
}
check('all parts carry the same data', kinds.size === 1, [...kinds].join(' | '));

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
