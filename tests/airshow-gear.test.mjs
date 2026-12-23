// The airshow jets fold their landing gear into real wells. Run the shipped
// skeletons through the cycle and keep every tyre behind the doors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Group, Vector3 } from 'three';
import { createAirshowRig } from '../src/aircraft/airshow-rig.js';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';

for (const id of ['kaan', 'f35']) {
  const { model, createRig } = await loadAircraftDefinition(id);
  const file = fileURLToPath(model.url);
  if (!fs.existsSync(file)) continue;
  const glb = glbJson(fs.readFileSync(file));
  const shuts = glb.nodes.some(n => n.name === 'gear_slots');
  const at = nodePositions(glb, /^(contact_|eye_pilot|gear_|wheel_)/);
  const scene = new Group(), nodes = {};
  for (const [name, p] of Object.entries(at)) {
    const parent = nodes[name.replace(/^wheel_/, 'gear_').replace(/_steer$/, '')];
    const node = nodes[name] = new Group();
    node.name = name;
    node.position.set(...p);
    if (parent) node.position.sub(parent.position);
    (parent || scene).add(node);
  }
  const rig = createRig(scene);
  // Lowest point of a closed door: its outer skin is the belly there.
  const belly = name => {
    const primitives = glb.meshes[glb.nodes.find(n => n.name === name).mesh].primitives;
    assert.equal(primitives.length, 1, name + ' takes one draw');
    return at[name][1] + Math.min(...primitives.map(p => glb.accessors[p.attributes.POSITION].min[1]));
  };
  const wheels = [['nose', 'nose_R'], ['main_L', 'main_L'], ['main_R', 'main_R']].map(([leg, door]) => ({
    leg: nodes['gear_' + leg], wheel: nodes['wheel_' + leg], door: nodes['gear_door_' + door],
    radius: at['wheel_' + leg][1] - at['contact_' + leg][1], floor: belly('gear_door_' + door),
  }));
  for (let step = 100; step >= 0; step--) {
    const gear = step / 100;
    rig.update(1 / 60, { gear, gearCompression: [0, 0, 0] });
    rig.object.updateMatrixWorld(true);
    for (const { leg, wheel, door, radius, floor } of wheels) {
      assert.equal(leg.visible, gear > 0, 'gear stays in sight until the doors are shut');
      const bottom = wheel.getWorldPosition(new Vector3()).y - radius;
      const closed = door.quaternion.w > .9999;
      // KAAN's doors shut again once the legs are down and locked.
      if (closed && !(shuts && gear > .98)) assert.ok(!gear || bottom > floor + .06, `${id} ${leg.name} pokes out of the closed well`);
      if (shuts && gear === 1) assert.ok(closed, `${id} ${leg.name} has its door shut behind it`);
      if (shuts && gear > .15 && gear < .86) assert.ok(door.quaternion.w < .7, `${id} ${leg.name} swings between open doors`);
      if (gear <= .15) assert.ok(bottom > floor + .06, `${id} ${leg.name} is not stowed before the doors move`);
      if (gear === 1) assert.ok(Math.abs(bottom - at[leg.name.replace('gear', 'contact')][1]) < .04);
    }
  }
}
// The covers of the leg slots are in place only with the gear up.
{
  const scene = new Group();
  for (const name of ['eye_pilot', 'contact_nose', 'contact_main_L', 'contact_main_R', 'gear_slots']) scene.add(Object.assign(new Group(), { name }));
  const slots = scene.getObjectByName('gear_slots');
  const rig = createAirshowRig(scene, { id: 'test', bounds: {}, gear: { nose: 1.5, main: 1.7, noseDoor: 1.7, mainDoor: 1.8, shut: true } });
  for (const [gear, visible, y] of [[1, false], [.5, false], [.07, true], [0, true, 0]]) {
    rig.update(1 / 60, { gear });
    assert.equal(slots.visible, visible);
    if (y !== undefined) assert.equal(slots.position.y, y);
  }
}
console.log('PASS airshow landing gear stows behind closed doors');
