import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { bindDoors } from '../src/aircraft/a350/doors.js';
import layout from '../src/aircraft/a350/layout.json' with { type: 'json' };

const near = (a, b) => assert.ok(Math.abs(a - b) < .00001, a + ' vs ' + b);
const root = new Group(), rest = new Map();
function panel(key, side, z, y) {
  const node = new Group();
  node.name = 'door_' + key;
  node.position.set(side * 2.6, y - layout.datum, z - layout.cg);
  root.add(node);
  rest.set(node, node.position.clone());
  return node;
}
const plugs = layout.passenger.flatMap(([z, y], i) =>
  [panel(i + 1 + 'L', -1, z, y), panel(i + 1 + 'R', 1, z, y)]);
const holds = layout.cargo.map((args) => panel(...args));
const step = bindDoors(root, [...plugs, ...holds]);
const arms = () => root.getObjectByName('a350_swing_arms');
step(1, { doors: 1 }, false);
step(1, { doors: { FWD: 1 } }, true);
assert.ok(holds[0].rotation.z > 0 && !arms());
step(4, {}, true);

const matrix = new Matrix4(), p = new Vector3();
function check(moving) {
  assert.equal(arms().count, moving.length * 2);
  assert.equal(arms().visible, !!moving.length);
  let i = 0;
  for (const node of moving) {
    const base = rest.get(node);
    assert.ok(node.visible && node.quaternion.w === 1);
    assert.ok(node.position.y >= base.y && node.position.y <= base.y + .078);
    assert.ok(Math.abs(node.position.x) >= Math.abs(base.x));
    for (const dy of [-.09, .11]) {
      arms().getMatrixAt(i++, matrix);
      near(matrix.determinant(), 1);
      p.set(0, 0, 0).applyMatrix4(matrix);
      near(p.x, base.x);
      near(p.y, base.y + dy);
      near(p.z, base.z);
      p.set(0, 0, .77).applyMatrix4(matrix);
      near(p.x, node.position.x);
      near(p.z, node.position.z + .77);
      assert.ok(p.y > node.position.y - .2 && p.y < node.position.y + .2);
    }
  }
}

for (const hz of [20, 60, 120]) {
  for (let frame = 1; frame <= 3 * hz; frame++) {
    step(1 / hz, { doors: 1 }, true);
    check(plugs);
  }
  for (const node of plugs) {
    near(node.position.y - rest.get(node).y, .078);
    assert.ok(node.position.z < rest.get(node).z - 1.14);
  }
  step(1, { doors: 1 }, true);
  const version = arms().instanceMatrix.version;
  step(1, { doors: 1 }, true);
  assert.equal(arms().instanceMatrix.version, version);
  step(4, { doors: { '2R': .4, '4L': .7, BULK: 1 } }, true);
  check([plugs[3], plugs[6]]);
  assert.ok(holds[2].rotation.z < -2.5);
  for (let i = 0; i < hz; i++) {
    step(1 / hz, { doors: 1 }, false);
    check([plugs[3], plugs[6]]);
  }
  step(4, { doors: 1 }, false);
  check([]);
  for (const [node, origin] of rest) {
    assert.ok(node.position.equals(origin));
    near(node.rotation.z, 0);
  }
}
const parked = new Group();
const ready = bindDoors(parked, plugs, { prewarm: true });
const prepared = parked.getObjectByName('a350_swing_arms');
assert.ok(prepared.isInstancedMesh && !prepared.visible && prepared.count === 0);
ready(1, { doors: 1 }, false);
assert.equal(prepared.count, 0);
ready(1, { doors: { '1L': 1 } }, true);
assert.equal(parked.getObjectByName('a350_swing_arms'), prepared);
assert.ok(prepared.visible && prepared.count === 2);
ready(4, {}, true);
assert.ok(!prepared.visible && prepared.count === 0);
console.log('PASS A350 paired door arms, independent travel, parking interlock and exact stow at 20/60/120 Hz');
