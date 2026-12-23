import assert from 'node:assert/strict';
import { Group } from 'three';
import { createRig as airbus } from '../src/aircraft/a320neo/model.js';
import { createRig as boeing } from '../src/aircraft/b737/model.js';

// Just enough of the document for the unmounted lights' canvas textures.
const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

function node(parent, name, x = 0, y = 0, z = 0) {
  const n = new Group();
  n.name = name;
  n.position.set(x, y, z);
  parent.add(n);
  return n;
}

for (const plane of [airbus, boeing]) {
  const root = new Group();
  const leg = node(root, 'gear_main_L', -2);
  const stay = node(root, 'gear_main_L_stay_up', -0.7);
  node(stay, 'gear_main_L_stay_lo', -1, -0.2);
  node(leg, 'gear_main_L_stay_end', 0, -0.85);
  const flap = node(root, 'ctl_flap_L_1', -4);
  const rig = plane(root);
  const neutral = flap.position.clone();
  const step = (gear, flaps, count) => {
    for (let i = 0; i < count; i++) rig.update(1/60, { gear, flaps });
  };
  step(1, 0, 2);
  const rest = leg.quaternion.clone();
  let solves = 0, writes = 0;
  const solve = leg.updateMatrixWorld;
  leg.updateMatrixWorld = function (force) { solves++; return solve.call(this, force); };
  const copy = flap.quaternion.copy;
  flap.quaternion.copy = function (v) { writes++; return copy.call(this, v); };
  step(0, 0, 60);
  assert.ok(leg.quaternion.angleTo(rest) > 1, 'retraction');
  if (plane === airbus) assert.ok(solves > 0, 'moving linkage follows leg');
  const raised = leg.quaternion.clone();
  solves = 0;
  step(0, 0, 120);
  assert.equal(solves, 0, 'no repeated solves while leg is at its stop');
  assert.equal(writes, 0, 'no repeated flap rotation while up');
  assert.ok(leg.quaternion.angleTo(raised) < 1e-6);
  step(1, 1, 120);
  assert.ok(flap.position.distanceTo(neutral) > 0.1);
  assert.ok(leg.quaternion.angleTo(rest) < 1e-6, 'extension');
  if (plane === airbus) assert.ok(solves > 0, 'restarted on extension');
  step(1, 0, 480);
  assert.ok(flap.position.distanceTo(neutral) < 1e-5, 'full travel back to rest');
}
console.log('PASS passenger gear travel and unchanged hinge work');
