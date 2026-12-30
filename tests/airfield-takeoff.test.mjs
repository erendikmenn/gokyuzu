// Fly the actual FDM through rotation and gear stowage. Instrument the same
// WebGL material uniforms used by the field without running a renderer.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { groundField, groundPage, models } from './ground-game.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { fieldReceiver, updateFieldView } from '../src/world-sf/airfield-night.js';

globalThis.irtifaStageGame = true;
groundPage();
const { world, ends } = groundField('LTFJ');
// The narrow-body fan discs allocate a canvas gradient during binding.
const ink = new Proxy({}, { get: (_, k) => /Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {} });
globalThis.document = { createElement: () => ({ style: {}, getContext: () => ink }) };
assert.deepEqual(ends.map(e => e.ident).sort(), ['06L', '06R', '24L', '24R']);
const camera = new THREE.PerspectiveCamera();
const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
fieldReceiver(new THREE.MeshStandardMaterial()).onBeforeCompile(shader);
const u = shader.uniforms;
for (const id of ['a350', 'a320neo', 'b737']) {
  const { createRig, model } = await import('../src/aircraft/' + id + '/model.js');
  const { default: spec } = await import('../src/aircraft/' + id + '/spec.js');
  const file = new URL(model.url);
  if (!existsSync(file)) { console.log('SKIP missing', id); continue; }
  const rig = createRig(await parseSkeleton(glbJson(readFileSync(file)), { preload() {} }));
  const scene = new THREE.Scene();
  scene.userData.nightK = 1;
  scene.add(rig.object);
  rig.__lights = [];
  rig.object.traverse(o => { if (o.isSpotLight) rig.__lights.push(o); });
  assert.equal(rig.__lights.length, 1);
  const [lamp] = rig.__lights;
  for (const [index, make] of models.entries()) {
    const host = createInThreadHost({ world });
    const view = host.attach(make(spec, { contacts: rig.contacts, failureSeed: 1 }));
    for (const rw of ends) {
      const x = rw.px + rw.dx*100, z = rw.pz + rw.dz*100;
      view.reset({ x, z, heading: rw.course }, world, { parkingBrake: false, flapIndex: spec.takeoffFlapIndex });
      const input = { throttle: 1, pitch: 0, roll: 0, yaw: 0, brake: 0 };
      let both = false, airborne = false, fading = false, roll, edge = Infinity;
      const wheel = new THREE.Vector3();
      for (let i = 0; i < 1800; ++i) {
        input.pitch = view.ias >= view.vSpeeds.vr && view.pitch < 11 ? .65 : 0;
        if (view.agl > 12 && view.gearHandleDown) view.command('gear');
        host.step(1/30, input);
        const state = host.frame();
        rig.object.position.copy(view.position);
        rig.object.quaternion.copy(view.quaternion);
        rig.update(1/30, state);
        updateFieldView(rig, spec, camera, state.gear);
        assert.ok(!view.crashed && !view.tailStrike, id + ' ' + rw.name + ' pitch ' + view.pitch + ' ' + view.crashReason);
        assert.equal(u.uFieldOptics.value, 1);
        const taxi = u.uFieldNose.value.w > 0, land = u.uFieldWing.value.w > 0;
        if (view.onGround) {
          for (const contact of rig.contacts) {
            wheel.copy(contact.position).applyMatrix4(rig.object.matrixWorld);
            const side = (wheel.z-z)*rw.dx - (wheel.x-x)*rw.dz;
            edge = Math.min(edge, rw.width/2 - Math.abs(side));
            assert.ok(world.isOnRunway(wheel.x, wheel.z), id + ' ' + rw.name);
          }
          if (view.groundSpeed > 25) {
            assert.ok(taxi && land && lamp.intensity > 0);
            both = true;
          }
        } else if (view.agl > 2) {
          roll ??= (view.position.x-x)*rw.dx + (view.position.z-z)*rw.dz;
          assert.ok(!taxi);
          if (state.gear > .99) { assert.ok(land); airborne = true; }
          if (state.gear < .5) assert.ok(!land && !lamp.intensity);
          if (u.uFieldWheels.value > 0 && u.uFieldWheels.value < 1) fading = true;
        }
      }
      assert.ok(both && airborne && fading && edge > 0 && roll > 0 && roll + 100 < rw.length);
      assert.ok(!view.onGround && view.agl > 100 && view.gear === 0);
      assert.equal(u.uFieldWheels.value, 0);
      console.log('PASS', index ? 'WASM' : 'JS', id, rw.name, 'to 2 m AGL', roll.toFixed(1),
        'm, wheel centre to edge ≥', edge.toFixed(2), 'm, lights and gear');
    }
  }
}
