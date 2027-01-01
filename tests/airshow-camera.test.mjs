import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createCameraRig } from '../src/ui/camera.js';

function setup(id) {
  const cam = new PerspectiveCamera();
  const camera = createCameraRig(cam, null, null);
  const f = {
    position: new Vector3(0, 500, 0), velocity: new Vector3(0, -4, -74), quaternion: new Quaternion(),
    gear: 1, agl: 500, onGround: false, gForce: 1
  };
  camera.setAircraft({ eye: { pilot: new Vector3(0, 1, -4) } }, { id, category: 'fighter' });
  camera.setMode('cockpit');
  function frame(dt = 1 / 60) {
    camera.update(dt, f);
    return camera.cockpitEyeOffset.y;
  }
  return { cam, camera, f, frame };
}

for (const id of ['kaan', 'f35']) {
  test(id + ' keeps the normal view until final, including gear-down climb, and preserves free look', () => {
    const { cam, camera, f, frame } = setup(id);
    const snap = () => { camera.reset(); return frame(); };
    f.gear = 0;
    const base = snap(), fov = cam.fov;
    const seatedZ = camera.cockpitEyeOffset.z;
    f.gear = 1;
    f.agl = 1400;
    assert.equal(snap(), base);
    f.agl = 350;
    f.velocity.y = 4;
    assert.equal(snap(), base);
    f.velocity.y = 0;
    assert.equal(snap(), base);
    f.velocity.y = -4;
    const manual = snap();
    const approachZ = camera.cockpitEyeOffset.z;
    assert.ok(manual > base + 0.08 && manual < base + 0.16);
    // KAAN needs to lean over the nose. The F-35A still sits farther back.
    assert.ok(id === 'kaan' ? approachZ < seatedZ : approachZ > seatedZ);
    f.agl = 10;
    f.velocity.y = 0;
    for (let i = 0; i < 60; i++) assert.equal(frame(), manual);
    f.assist = { app: { stage: 'final' } };
    assert.equal(snap(), manual);
    assert.equal(camera.cockpitEyeOffset.z, approachZ);
    assert.equal(cam.fov, fov);
    camera.lookBack(true);
    const back = snap(), rotation = cam.quaternion.clone();
    const backZ = camera.cockpitEyeOffset.z;
    f.gear = 0;
    assert.ok(Math.abs(snap() - back) < 1e-9);
    assert.ok(Math.abs(camera.cockpitEyeOffset.z - backZ) < 1e-9);
    assert.ok(cam.quaternion.angleTo(rotation) < 1e-6);
    camera.lookBack(false);
    assert.ok(Math.abs(snap() - base) < 1e-9);
    assert.ok(Math.abs(camera.cockpitEyeOffset.z - seatedZ) < 1e-9);
  });

  test(id + ' approach pose blends in and out continuously at different frame rates', () => {
    const samples = [30, 60, 120].map(hz => {
      const { cam, f, frame } = setup(id);
      const step = () => frame(1 / hz);
      f.gear = 0;
      const base = step(), angle = cam.quaternion.clone();
      f.gear = 1;
      let y = base;
      for (let i = 0; i < hz; i++) {
        const next = step();
        assert.ok(next >= y && next - y < 0.015 && cam.quaternion.angleTo(angle) < 0.006);
        angle.copy(cam.quaternion);
        y = next;
      }
      const high = y;
      assert.ok(high > base + 0.075);
      f.gear = 0;
      for (let i = 0; i < hz * 4; i++) {
        const next = step();
        assert.ok(next <= y && y - next < 0.01 && cam.quaternion.angleTo(angle) < 0.006);
        angle.copy(cam.quaternion);
        y = next;
      }
      assert.ok(Math.abs(y - base) < 0.001);
      return high;
    });
    assert.ok(Math.max(...samples) - Math.min(...samples) < 1e-6);
  });
}

test('other cockpits keep their original approach view', () => {
  for (const id of ['nf5', 'f16', 'f22', 'uh60', 'b737', 'a320neo']) {
    const { f, cam, frame } = setup(id);
    f.gear = 0;
    const base = frame(), rotation = cam.quaternion.clone();
    f.gear = 1;
    f.assist = { app: { stage: 'final' } };
    for (let i = 0; i < 90; i++) assert.equal(frame(), base);
    assert.ok(cam.quaternion.angleTo(rotation) < 1e-6);
  }
});
