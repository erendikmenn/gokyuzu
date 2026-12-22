// tools/assets/graft-geometry.mjs on small made-up GLBs: only the picked parts change, everything else is copied as is.
// Run: node tests/graft-geometry.test.mjs
import assert from 'node:assert/strict';
import { readGlb, writeGlb, imageBytes } from '../tools/assets/lib/glb.mjs';
import { graft, nameFilter } from '../tools/assets/graft-geometry.mjs';

const DRACO = 'KHR_draco_mesh_compression';
/** nodes: { name, translation?, prims: { material: [triangles, payload] } } */
function glb(nodes, images = []) {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], images: [], buffers: [{ byteLength: 0 }] };
  const parts = []; let off = 0;
  const view = (text) => {
    const b = Buffer.from(text); json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length });
    parts.push(b); off += b.length; return json.bufferViews.length - 1;
  };
  for (const [name, text] of images) json.images.push({ name, mimeType: 'image/ktx2', bufferView: view(text) });
  for (const n of nodes) {
    const primitives = Object.entries(n.prims).map(([m, [tri, text]]) => {
      let material = json.materials.findIndex((x) => x.name === m);
      if (material < 0) material = json.materials.push({ name: m }) - 1;
      const POSITION = json.accessors.push({ componentType: 5126, count: tri + 2, type: 'VEC3' }) - 1;
      const indices = json.accessors.push({ componentType: 5123, count: tri * 3, type: 'SCALAR' }) - 1;
      return { attributes: { POSITION }, indices, material, extensions: { [DRACO]: { bufferView: view(text), attributes: { POSITION: 0 } } } };
    });
    json.meshes.push({ name: n.name, primitives });
    json.nodes.push({ name: n.name, mesh: json.meshes.length - 1, ...(n.translation ? { translation: n.translation } : {}) });
  }
  return readGlb(writeGlb(json, Buffer.concat(parts)));
}
const payload = (g, node, material) => {
  const p = g.json.meshes[g.json.nodes.find((n) => n.name === node).mesh].primitives.find((q) => g.json.materials[q.material].name === material);
  if (!p) return null;
  const v = g.json.bufferViews[p.extensions[DRACO].bufferView];
  return { text: g.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength).toString(), tri: g.json.accessors[p.indices].count / 3, v: g.json.accessors[p.attributes.POSITION].count };
};

const ship = glb([
  { name: 'body', prims: { paint: [10, 'body-paint'], well: [4, 'old-well'] } },
  { name: 'wheel_L', translation: [1, 0, 0], prims: { tire: [6, 'old-tyre-L'], dark: [2, 'old-brake'] } },
  { name: 'wheel_R', translation: [2, 0, 0], prims: { tire: [6, 'old-tyre-R'] } },
], [['livery', 'texture bytes']]);
const fresh = glb([
  { name: 'body', prims: { paint: [11, 'other-paint'], well: [5, 'new-well'] } },
  { name: 'wheel_L', translation: [1, 2, 3], prims: { tire: [8, 'new-tyre-left'] } },
  { name: 'wheel_R', prims: { tire: [8, 'new-tyre-right'], hub: [3, 'new-hub'] } },
]);
const frozen = JSON.stringify(ship.json);

let r = graft(ship, fresh, { nodes: ['wheel_*'] });
r = { ...r, ...readGlb(writeGlb(r.json, r.bin)) };
assert.deepEqual(payload(r, 'wheel_L', 'tire'), { text: 'new-tyre-left', tri: 8, v: 10 });
assert.equal(payload(r, 'wheel_L', 'dark'), null, 'a primitive the fresh build no longer has goes away');
assert.equal(payload(r, 'wheel_R', 'hub').text, 'new-hub', 'a new untextured material comes along');
assert.deepEqual(r.json.nodes[1].translation, [1, 2, 3]);
assert.equal(r.json.nodes[2].translation, undefined);
assert.deepEqual(payload(r, 'body', 'paint'), { text: 'body-paint', tri: 10, v: 12 });
assert.equal(imageBytes(r.json, r.bin, 0).toString(), 'texture bytes');
assert.equal(r.json.accessors.length, 2 * 5, 'no unused accessors');
assert.equal(r.json.bufferViews.length, 1 + 5, 'no unused buffer views');
assert.equal(JSON.stringify(ship.json), frozen, 'the input is left alone');
console.log('PASS whole nodes: geometry, transform, materials by name, untouched neighbours');

r = graft(ship, fresh, { nodes: ['body'], materials: ['well'] });
assert.equal(payload(r, 'body', 'well').text, 'new-well');
assert.equal(payload(r, 'body', 'paint').text, 'body-paint');
assert.deepEqual(r.changes, [{ node: 'body', material: 'well', from: 4, to: 5 }]);
console.log('PASS one material of a node');

assert.throws(() => graft(ship, fresh, { nodes: ['nothing'] }), /no node matches/);
assert.throws(() => graft(ship, fresh, { nodes: ['body', 'nothing'] }), /no node matches nothing/);
assert.throws(() => graft(ship, fresh, { nodes: ['body'], materials: ['well', 'wel'] }), /material wel/);
assert.ok(nameFilter(['a*', 'b'])('ab') && !nameFilter(['a*', 'b'])('ba'));
console.log('PASS unknown names are refused');
