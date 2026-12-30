// Every camera (src/ui/camera.js) in random flights of all nine aircraft, at 20 to 165 pictures a second, over hills and between buildings: the place
// and the lens are numbers a picture can be drawn with, the camera is never under the ground, the aircraft stays in the picture where the camera is
// there to show it, and the view turns without a jump unless the camera is set up anew. Wheel, drag, look back, pause and new starts come in between.
// Run: node tests/camera-flights.test.mjs [aircraft]
import * as THREE from 'three';
import { setupPage } from './small-dom.mjs';

let clock = 1e6; performance.now = () => clock;
setupPage();
globalThis.fetch = async () => new Response('', { status: 404 });
const { createCameraRig } = await import('../src/ui/camera.js');
const { CAMERA_ORDER } = await import('../src/ui/camera-modes.js');
const { shared } = await import('../src/ui/shared.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { rng } = await import('../src/missions/util.js');

const SIZE = { a320neo: [37.6, 35.8, 11.8], b737: [39.5, 35.9, 12.5], f16: [15, 10, 4.9], f22: [18.9, 13.6, 5.1], f35: [15.7, 10.7, 4.4], kaan: [21, 14, 6], nf5: [14.4, 7.9, 4], f4: [19.2, 11.7, 5], uh60: [19.8, 16.4, 5.1] };
const hills = (x, z) => Math.max(0, 260 * Math.sin(x / 2300) + 240 * Math.cos(z / 1900) + 60 * Math.sin((x + z) / 310) + 40);
const flat = (x, z) => 3;
const house = (x, z) => { const cx = Math.round(x / 400) * 400, cz = Math.round(z / 400) * 400, n = Math.abs(Math.round(Math.sin(cx * 12.9 + cz * 78.2) * 1e4)); return n % 3 === 0 && Math.abs(x - cx) < 30 && Math.abs(z - cz) < 30 ? 30 + (n % 170) : 0; };
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `  ${detail}` : ''}`); };
const only = process.argv[2], n = { pictures: 0 };

for (const A of AIRCRAFT.filter((a) => !only || a.id === only)) {
  const spec = (await import(`../src/aircraft/${A.id}/spec.js`)).default, heli = spec.category === 'helicopter', [length, span, height] = SIZE[A.id], wrong = new Map();
  const note = (k, where) => { const w = wrong.get(k); if (w) w[1]++; else wrong.set(k, [where, 1]); };
  for (let seed = 1; seed <= 6; seed++) for (const mode of CAMERA_ORDER) {
    const r = rng(seed * 977 + CAMERA_ORDER.indexOf(mode) * 31 + A.id.length), pick = (a) => a[Math.floor(r() * a.length)], ground = seed % 2 ? hills : flat;
    const world = { getGroundHeight: ground, isWater: () => false, isOnRunway: () => ground === flat, getObstacleHeight: () => -Infinity, runways: { airports: [{ icao: 'KSFO', center: { x: 0, z: 0 }, runways: [] }, { icao: 'KOAK', center: { x: 15000, z: -9000 }, runways: [] }] }, hitTest: (x, y, z, m = 0) => y - m < ground(x, z) + house(x, z) && house(x, z) > 0 };
    const hear = {}, dom = { clientWidth: 1600, clientHeight: 900, parentElement: document.createElement('div'), addEventListener(t, f) { hear[t] = f; }, setPointerCapture() {}, releasePointerCapture() {} };
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 2e5), f = (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: seed });
    shared.runways = null; const cam = createCameraRig(camera, dom, world);
    const place = () => { const s = { x: (r() - 0.5) * 4e4, z: (r() - 0.5) * 4e4, heading: r() * 6.28 }; if (r() < 0.75) { s.altitude = ground(s.x, s.z) + 60 + r() * r() * (heli ? 1500 : 6000); s.speed = (heli ? 50 : spec.spawnSpeed) * (0.6 + r() * 0.6); } return s; };
    f.reset(place(), world); cam.setAircraft({ object: f, bounds: { length, span, height, radius: Math.max(length, span) / 2 }, eye: { pilot: new THREE.Vector3(0, height * 0.2, -length * 0.35) } }, { id: A.id, spec }); cam.setMode(mode);
    const hands = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.7, brake: 0 }, hz = pick([20, 30, 60, 60, 144, 165]), dt = 1 / hz, before = new THREE.Quaternion(), q = new THREE.Vector3(), was = new THREE.Vector3();
    let wasSteep = false, back = 0, since = 0;
    for (let i = 0; i < 25 * hz; i++) {
      if (r() < 0.6 * dt) hands.pitch = r() < 0.4 ? 0 : (r() * 2 - 1) * 0.8; if (r() < 0.6 * dt) hands.roll = r() < 0.4 ? 0 : r() * 2 - 1; if (r() < 0.2 * dt) hands.throttle = pick([0, 0.5, 1]);
      let cut = i < 2;
      if (r() < 0.03 * dt) { f.reset(place(), world); cam.reset(); cut = true; }
      if (r() < 0.2 * dt) { hear.wheel({ deltaMode: pick([0, 1]), deltaY: (r() - 0.5) * 300, preventDefault() {} }); }
      if (mode !== 'tower' && mode !== 'flyby' && r() < 0.06 * dt) { hear.pointerdown({ button: 0, pointerId: 1, clientX: 800, clientY: 450 }); for (let k = 0; k < 4; k++) hear.pointermove({ pointerId: 1, clientX: 800 + (r() - 0.5) * 900, clientY: 450 + (r() - 0.5) * 500 }); hear.pointerup({ pointerId: 1 }); since = 0; }
      if (r() < 0.05 * dt) { cam.lookBack(true); back = 1; } else if (back && r() < dt) { cam.lookBack(false); back = 0; since = 0; }
      const paused = r() < 0.02;
      if (!paused) { f.step(dt, hands, world); if (f.crashed) { f.reset(place(), world); cam.reset(); cut = true; } }
      clock += dt * 1000; since += dt; cam.update(dt, f); camera.updateMatrixWorld(); n.pictures++;
      const c = camera.position, at = () => `seed ${seed}, ${hz} Hz, ${(i * dt).toFixed(1)} s, ${Math.round(f.ias)} m/s, ${Math.round(f.agl)} m over the ground`;
      if (![c.x, c.y, c.z, camera.fov, camera.near, ...camera.quaternion.toArray(), ...camera.projectionMatrix.elements].every(Number.isFinite)) { note(`${mode}: a place that is no number`, at()); break; }
      if (!(camera.fov >= 0.29 && camera.fov <= 101)) note(`${mode}: a lens of ${camera.fov.toFixed(1)}°`, at());
      if (mode !== 'cockpit' && c.y < ground(c.x, c.z) + 1.4) note(`${mode}: under the ground`, `${(c.y - ground(c.x, c.z)).toFixed(1)} m, ${at()}`);
      if (mode !== 'cockpit' && mode !== 'wing' && !back && since > 6) {
        q.copy(f.position).project(camera); const edge = mode === 'birdseye' ? 1.01 : 0.95;
        if (q.z > 1 || Math.abs(q.x) > edge || Math.abs(q.y) > edge) note(`${mode}: the aircraft is not in the picture`, `${q.toArray().map((v) => v.toFixed(2))}, ${at()}`);
      }
      // a turn of the view faster than 200° a second beyond the aircraft's own, with the camera where it was (not while it looks straight up or down
      // after a passing aircraft: whoever keeps the horizon level spins there)
      const steep = Math.abs(q.set(0, 0, 1).applyQuaternion(camera.quaternion).y) > 0.94 && (mode === 'flyby' || mode === 'tower' || mode === 'orbit');
      const own = 57.3 * (f.angularVelocity ? f.angularVelocity.length() : 0), jumped = mode === 'flyby' || mode === 'tower' ? c.distanceTo(was) > 30 + (f.velocity.length() * dt) : false;
      if (!cut && !steep && !wasSteep && !jumped && !paused && !back && since > 2 && i > 5) { const turn = 57.3 * camera.quaternion.angleTo(before) / dt, near = Math.max(20, c.distanceTo(f.position)), pass = 57.3 * f.velocity.length() / near; if (turn > 200 + own * 1.5 + (mode === 'chase' || mode === 'wing' || mode === 'cockpit' || mode === 'birdseye' ? 0 : pass * 1.5)) note(`${mode}: the view jumps`, `${Math.round(turn)}°/s, own ${Math.round(own)}, ${Math.round(c.distanceTo(f.position))} m away, ${at()}`); }
      before.copy(camera.quaternion); was.copy(c); wasSteep = steep;
    }
  }
  check(`${A.id}: seven cameras, six flights each`, !wrong.size, [...wrong].map(([k, [w, times]]) => `\n      ${k}  (${times} pictures; first: ${w})`).join(''));
}
// the mouse takes the chase view round the aircraft and lets go: the camera takes the short way back behind it (after a whole turn it is there already)
if (!only) for (const turns of [0.25, 0.9, 1, 1.1, -2]) {
  const hear = {}, dom = { clientWidth: 1600, clientHeight: 900, parentElement: document.createElement('div'), addEventListener(t, f) { hear[t] = f; }, setPointerCapture() {}, releasePointerCapture() {} };
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 2e5), rig = createCameraRig(cam, dom, { getGroundHeight: () => 0, runways: { airports: [] } }), dt = 1 / 60;
  const f = { position: new THREE.Vector3(0, 1000, 0), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(0, 0, -100), onGround: false, agl: 1000 };
  rig.setAircraft({ object: f, bounds: { length: 15, span: 10, height: 5, radius: 8 }, eye: { pilot: new THREE.Vector3(0, 1, -5) } }, { id: 'f16', category: 'fighter' });
  let was = 0, turned = 0, x = 800;
  const step = () => { f.position.z -= 100 * dt; clock += 1000 * dt; rig.update(dt, f); const a = Math.atan2(cam.position.x - f.position.x, cam.position.z - f.position.z); turned += Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was))); was = a; };
  for (let i = 0; i < 60; i++) step();
  hear.pointerdown({ button: 0, pointerId: 1, clientX: x, clientY: 450 });
  for (let i = 0; i < 180; i++) { x += turns * 2 * Math.PI / (1.9 / 900 * 1.6) / 180; hear.pointermove({ pointerId: 1, clientX: x, clientY: 450 }); step(); }
  hear.pointerup({ pointerId: 1 }); for (let i = 0; i < 60; i++) step();
  turned = 0; for (let i = 0; i < 600; i++) step();
  const least = 360 * Math.abs(turns - Math.round(turns)), deg = turned * 57.2958;
  check(`${turns} turns round the aircraft: the way back is the short one`, Math.abs(was) < 0.03 && deg < least + 12, `${deg.toFixed(0)}° for ${least.toFixed(0)}°, ends ${(was * 57.2958).toFixed(1)}° from behind`);
}
console.log(`\n${count - failed}/${count} passed  (${n.pictures} pictures)`);
process.exit(failed ? 1 : 0);
