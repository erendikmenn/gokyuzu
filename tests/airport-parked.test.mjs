import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { noseContact } from '../src/world-sf/airports_props.js';

// A parked aircraft stands with its nose wheel on the stop point. The airliners' models are exported without contact nodes;
// their centre stood there instead, 11 and 14 m too far forward (into the terminal at a gate, off the apron elsewhere).
const model = (nodes) => {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(4, 6, 30));
  g.add(body);
  for (const [name, x, y, z] of nodes) { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); g.add(o); }
  return g;
};
const spec = { contacts: [{ kind: 'nose', position: { x: 0, y: -2.6, z: -14.3 } }, { kind: 'main', position: { x: 2, y: -2.6, z: 1 } }] };
assert.deepEqual(noseContact(model([]), spec).toArray(), [0, -3, -14.3]);
assert.deepEqual(noseContact(model([['contact_nose', 0, -2, -5], ['contact_main_L', -2, -2, 1]]), spec).toArray(), [0, -2, -5]);
assert.deepEqual(noseContact(model([['contact_nose_', 0, -2, -3.5]]), spec).toArray(), [0, -2, -3.5]);
assert.deepEqual(noseContact(model([['contact_main_L', -2, -1.5, 1]]), { gear: {} }).toArray(), [0, -1.5, 0]);

for (const id of ['a320neo', 'b737', 'f16', 'f22']) {
  const { default: own } = await import(`../src/aircraft/${id}/spec.js`), nose = own.contacts.find((c) => c.kind === 'nose'), file = `assets/aircraft/${id}/${id}_lod.glb`;
  assert.ok(nose && nose.position.z < -3, id);
  if (!existsSync(file)) continue;
  const b = readFileSync(file), n = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()).nodes.find((o) => /^contact_nose_?$/.test(o.name || ''));
  if (n) assert.ok(Math.abs(n.translation[2] - nose.position.z) < .3, `${id}: the model's nose wheel is where the flight data has it`);
}
console.log('PASS airport-parked: the nose wheel of every parked model stands on the stop point');
