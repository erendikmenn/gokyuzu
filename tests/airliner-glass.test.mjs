import assert from 'node:assert/strict';
import { DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { createRig } from '../src/aircraft/a320neo/model.js';

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const root = new Group();
const windowPane = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: 'cockpit_glass' }));
windowPane.name = 'cockpit_glass';
root.add(windowPane);
const rig = createRig(root);
rig.update(0, {});
const m = windowPane.material;
const glass = () => [m.side, m.opacity, m.roughness];
assert.deepEqual(glass(), [FrontSide, .62, .05]);

const pending = Promise.resolve();
const compile = () => {
  assert.deepEqual(glass(), [DoubleSide, .62, .05]);
  return pending;
};
assert.equal(rig.compileBothGlassSides(compile), pending);
assert.deepEqual(glass(), [FrontSide, .62, .05], 'restore before the asynchronous compile finishes');
assert.throws(() => rig.compileBothGlassSides(() => { throw new Error('lost'); }), /lost/);
assert.equal(m.side, FrontSide);
rig.setView('cockpit');
assert.deepEqual(glass(), [DoubleSide, .10, .02]);
assert.deepEqual(rig.compileBothGlassSides(glass), glass());
assert.equal(m.side, DoubleSide);
rig.setView('exterior');
assert.deepEqual(glass(), [FrontSide, .62, .05]);
assert.equal(createRig(new Group()).compileBothGlassSides(() => 7), 7, 'stand-in without the pane');
console.log('PASS both A320 glass programs, original material restored before drawing');
