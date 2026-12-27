import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';
import { model } from '../src/aircraft/a350/model.js';
import { pages } from '../src/aircraft/a350/displays.js';

const names = ['ois_capt', 'efis_capt', 'ecam', 'efis_fo', 'ois_fo', 'mfd', 'isis', 'fcu'].map((s) => 'screen_' + s);
assert.deepEqual(Object.keys(model.displays).sort(), names.toSorted());
assert.deepEqual(Object.values(model.displays).sort(), Object.keys(pages).sort());

if (existsSync(new URL(model.cockpitUrl))) {
  const glb = glbJson(readFileSync(new URL(model.cockpitUrl)));
  assert.ok(!glb.images);
  const nodes = new Map(glb.nodes.map((n) => [n.name, n]));
  const pos = nodePositions(glb, /./);
  const overhead = glb.meshes[nodes.get('overhead').mesh].primitives[0];
  assert.ok(overhead.attributes.COLOR_0 != null);
  const roof = glb.accessors[overhead.attributes.POSITION];
  assert.ok(roof.min[1] > 1.6 && roof.max[2] - roof.min[2] > 1);
  assert.deepEqual([...nodes.keys()].filter((s) => s.startsWith('screen_')).sort(), names.toSorted());
  for (const key of ['throttle_L', 'throttle_R', 'stick_L', 'stick_R', 'lever_L', 'lever_R', 'gear_handle', 'park_brake']) {
    assert.ok(nodes.has(key) && pos[key].every(Number.isFinite), key);
  }
  assert.ok(pos.lever_L[2] > pos.throttle_L[2] && pos.lever_R[2] > pos.throttle_R[2]);
  assert.ok(Math.abs(pos.park_brake[0]) < .001);
  const bounds = names.map((name) => {
    const p = glb.meshes[nodes.get(name).mesh].primitives[0];
    const { min, max, count } = glb.accessors[p.attributes.POSITION];
    assert.equal(count, 4);
    assert.equal(glb.accessors[p.attributes.TEXCOORD_0].count, 4);
    const [x, y, z] = min.map((v, i) => pos[name][i] + (v + max[i]) / 2);
    const [w, h, depth] = max.map((v, i) => v - min[i]);
    return { x, y, z, w, h, depth };
  });
  const main = bounds.slice(0, 5), mfd = bounds[5];
  for (const [i, b] of main.entries()) {
    assert.ok(b.w > .34 && b.h > .2 && b.depth > .05);
    if (i) assert.ok(b.x > main[i - 1].x + .36);
    assert.ok(b.y > mfd.y + .2 && b.z < mfd.z && b.depth < mfd.depth);
  }
  for (const i of [1, 2, 3, 5]) {
    const { w, h, depth } = bounds[i];
    assert.ok(Math.abs(w / Math.hypot(h, depth) - 1.6) < .001);
  }
  console.log('PASS generated A350 five wide upper DUs, raked lower MFD, UVs and moving controls');
}
