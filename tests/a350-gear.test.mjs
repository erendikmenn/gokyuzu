// Generated exterior only. Exercise the actual parent chains, even behind closed doors.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Box3, Group, Vector3 } from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { bindGear } from '../src/aircraft/a350/gear.js';
import { model } from '../src/aircraft/a350/model.js';

const file = new URL(model.url);
if (!existsSync(file)) {
  console.log('SKIP A350 clearance sweep (build the exterior first)');
} else {
  const glb = glbJson(readFileSync(file));
  const scene = new Group();
  const parts = glb.nodes.map((node) => {
    const part = new Group();
    part.name = node.name;
    if (node.translation) part.position.fromArray(node.translation);
    if (node.mesh != null) {
      const mesh = glb.meshes[node.mesh];
      const bounds = glb.accessors[mesh.primitives[0].attributes.POSITION];
      part.bounds = new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max));
    }
    return part;
  });
  glb.nodes.forEach((node, i) => node.children?.forEach((j) => parts[i].add(parts[j])));
  for (const i of glb.scenes[glb.scene].nodes) scene.add(parts[i]);
  const find = (name) => scene.getObjectByName(name);
  const update = bindGear(find);
  const box = (part) => part.bounds.clone().applyMatrix4(part.matrixWorld);
  const sides = ['L', 'R'].map((side) => ({
    door: find('gear_door_main_' + side),
    wheels: ['F', 'A'].map((end) => find('wheel_main_' + side + '_' + end)),
  }));
  const braces = ['nose', 'main_L', 'main_R'].map((key) => {
    const upper = find('brace_' + key + '_upper'), lower = find('brace_' + key + '_lower');
    const leg = find('gear_' + key), pin = find('brace_' + key + '_pin');
    const first = lower.position.clone().sub(upper.position);
    const second = pin.position.clone().add(leg.position).sub(lower.position);
    return () => {
      const knee = upper.localToWorld(first.clone());
      const end = lower.localToWorld(second.clone());
      assert.ok(knee.distanceTo(lower.position) < 1e-5, key + ' knee');
      assert.ok(end.distanceTo(pin.getWorldPosition(new Vector3())) < 1e-5, key + ' lug');
      // The knee stays on the inboard (forward for nose) side of the strut.
      assert.ok(leg.worldToLocal(knee).dot(pin.position.clone().setY(0).normalize()) > .49, key + ' fold');
    };
  });
  let clearance = Infinity;
  for (let i = 0; i <= 400; i++) {
    const gear = Math.abs(200 - i) / 200;
    update(0, { gear });
    scene.updateMatrixWorld();
    for (const check of braces) check();
    if (gear < .16 || gear > .87) continue;
    for (const { door, wheels } of sides) {
      const panel = box(door);
      for (const axle of wheels) {
        const tyre = box(axle);
        // Near the bay lip the sloping axle clears the door diagonally.
        const local = door.bounds.clone().applyMatrix4(axle.matrixWorld.clone().invert().multiply(door.matrixWorld));
        const gap = Math.max(tyre.min.x - panel.max.x, panel.min.x - tyre.max.x, tyre.min.y - panel.max.y,
          local.min.y - axle.bounds.max.y, axle.bounds.min.y - local.max.y);
        assert.ok(gap > .03, axle.name + ' / ' + door.name + ' gear=' + gear + ' gap=' + gap);
        clearance = Math.min(clearance, gap);
      }
    }
  }
  console.log('PASS A350 main wheels clear open doors by at least', clearance.toFixed(3), 'm');
}
