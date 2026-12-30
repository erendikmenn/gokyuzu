// The stock spot must remain usable on non-airport surfaces and in the
// cockpit. Its target uses aircraft axes, even at a rotated World arrival.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { parseSkeleton } from '../src/app/aircraft-lod.js';

globalThis.irtifaStageGame = true;
const ink = new Proxy({}, { get: (_, k) => /Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {} });
globalThis.document = { createElement: () => ({ style: {}, getContext: () => ink }) };
for (const id of ['a350', 'a320neo', 'b737']) {
  const { createRig, model } = await import('../src/aircraft/' + id + '/model.js');
  const file = new URL(model.url);
  if (!existsSync(file)) { console.log('SKIP missing', id); continue; }
  const body = await parseSkeleton(glbJson(readFileSync(file)), { preload() {} });
  const rig = createRig(body), scene = new THREE.Scene();
  scene.add(rig.object);
  const spots = [];
  rig.object.traverse(o => { if (o.isSpotLight) spots.push(o); });
  assert.equal(spots.length, 1);
  const [beam] = spots;
  const show = (lights, gear = 1, steer = 0) => {
    rig.update(1 / 60, { gear, steer, lights, onGround: !!lights.taxi });
    assert.ok(beam.visible && !beam.castShadow);
    return beam.intensity;
  };
  const taxi = { taxi: true }, landing = { landing: true };
  assert.equal(show(taxi), 0, 'day');
  assert.equal(show(landing), 380);
  scene.userData.nightK = 1;
  const power = show(taxi);
  assert.ok(power > 0);
  const cone = beam.angle;
  const nose = rig.contacts.find(c => c.kind === 'nose').position;
  const lamps = beam.userData.forwardLights;
  assert.ok(lamps.wing.x > 2 && lamps.wing.x < 5);
  assert.ok(lamps.nose.y - nose.y > 1 && lamps.nose.y - nose.y < 2);
  assert.ok(lamps.wing.y > lamps.nose.y && lamps.wing.z > lamps.nose.z);
  assert.ok(beam.position.y - nose.y > .8 && beam.position.y - nose.y < 2);
  assert.ok(Math.abs(beam.position.z - nose.z) < 1.2);
  assert.equal(beam.decay, 2);
  const at = beam.position.clone();
  for (const view of ['cockpit', 'exterior']) {
    rig.setView(view);
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      rig.object.rotation.y = -heading;
      rig.object.position.set(1234567, 83, -7654321);
      for (const steer of [-1, -.1, 0, .1, 1]) {
        assert.equal(show(taxi, 1, steer), power);
        assert.deepEqual(beam.position, at);
        const origin = beam.getWorldPosition(new THREE.Vector3());
        const d = beam.target.getWorldPosition(new THREE.Vector3()).sub(origin).normalize();
        const forward = Math.sin(heading) * d.x - Math.cos(heading) * d.z;
        const right = Math.cos(heading) * d.x + Math.sin(heading) * d.z;
        assert.ok(forward > .9 && d.y < -.02 && d.y > -.18);
        assert.ok(steer === 0 ? Math.abs(right) < 1e-7 : right * steer > 0, id + ' taxi aim');
      }
    }
  }
  const high = show({ ...landing, ...taxi }, 1, .8);
  assert.ok(lamps.landing && lamps.taxi && lamps.steer > 0);
  assert.ok(high > power && beam.angle < cone);
  assert.equal(beam.target.position.x, beam.position.x, 'landing axes stay fixed on the airframe');
  assert.equal(show(landing, 1), high);
  assert.equal(show(landing, 0), id === 'b737' ? high : 0);
  assert.equal(show(taxi, .4), 0);
  assert.equal(show({}), 0);
  scene.userData.nightK = 0;
  assert.equal(show(landing), 380);
  assert.equal(beam.decay, 1.6);
  assert.equal(show(taxi), 0);
  console.log('PASS', id, 'night taxi and landing spot, steering, views and reciprocal headings');
}
