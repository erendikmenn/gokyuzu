// The tower camera (src/ui/camera.js) keeps the aircraft in the picture: in flight, paused (its velocity stays, it does not
// move; the pause screen draws 15 pictures a second) and when the flight goes on.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
globalThis.fetch = async () => ({ ok: false });
const { createCameraRig } = await import('../src/ui/camera.js');
const world = { getGroundHeight: () => 0, runways: { airports: [{ icao: 'KSFO', center: { x: 0, z: 0 } }] }, towers: [{ icao: 'KSFO', name: 'T', x: 0, y: 60, z: 0 }] };
for (const [name, length, v] of [['fighter 250 m/s', 15, 250], ['airliner 75 m/s', 37, 75]]) {
  const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 1e5), rig = createCameraRig(cam, null, world);
  rig.setAircraft({ object: null, bounds: { length, span: length * 0.7, height: 4, radius: length / 2 } }, { id: 'x', spec: { category: 'fighter' } });
  const f = { position: new Vector3(-3000, 400, -1500), quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2), velocity: new Vector3(v, 0, 0), onGround: false, agl: 400 };
  rig.setMode('tower');
  const off = () => { cam.updateMatrixWorld(); return Math.abs(f.position.clone().project(cam).x); };
  const run = (n, dt, move, from = 0) => { let most = 0; for (let i = 0; i < n; i++) { if (move) f.position.addScaledVector(f.velocity, dt); rig.update(dt, f); if (i >= from) most = Math.max(most, off()); } return most; };
  const flying = run(300, 1 / 60, true, 60), paused = run(60, 1 / 15, false), again = run(120, 1 / 60, true), slow = run(90, 1 / 30, true);
  assert.ok(Math.max(flying, paused, again, slow) < 0.02, `${name}: off the middle by ${[flying, paused, again, slow].map((n) => n.toFixed(3)).join(', ')} of half the screen (flying, paused, going on, 30 fps)`);
}
console.log('PASS the tower camera stays on a paused aircraft');
process.exit(0);
