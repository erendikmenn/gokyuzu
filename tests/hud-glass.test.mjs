// The head-up display's symbols lie over what they mark: the scale is measured on the glass as the pilot sees it (src/avionics/hud.js calibrateHud),
// and is the same whichever way the aircraft points when its cockpit is put in. It was measured in the world's axes: 1.17 wide for its height with
// the nose to the north, 1.60 to the east, and with the wings banked the pitch ladder was half as large.   node tests/hud-glass.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { calibrateHud } from '../src/avionics/hud.js';

const DEG = Math.PI / 180, eye = new THREE.Vector3(0, 1, -3), root = new THREE.Group();
let n = 0;
for (const [w, h, tilt] of [[0.3, 0.26, 20], [0.36, 0.36, 35], [0.24, 0.28, 0]]) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); root.clear(); root.add(mesh);
  mesh.position.set(0, 0.97, -4); mesh.rotation.x = -tilt * DEG;
  root.rotation.set(0, 0, 0); root.position.set(0, 0, 0); const first = calibrateHud(THREE, mesh, eye, root); assert.ok(first, `${w} x ${h}: the glass is not found`);
  // what it says is so: a ray 6° down and one 4° aside meet the glass where the scale puts them
  const at = (elev, az) => { const d = new THREE.Vector3(Math.sin(az * DEG) * Math.cos(elev * DEG), Math.sin(elev * DEG), -Math.cos(az * DEG) * Math.cos(elev * DEG)); const p = new THREE.Raycaster(eye, d).intersectObject(mesh)[0].uv; return { x: p.x, y: 1 - p.y }; };
  assert.ok(Math.abs(at(-6, 0).y - (first.boresight + 6 / first.fovDeg)) < 0.02, `${w} x ${h}, down: ${JSON.stringify([first, at(-6, 0)])}`); assert.ok(Math.abs(at(0, 4).x - (0.5 + 4 / (first.fovDeg * first.aspect))) < 0.02, `${w} x ${h}: ${JSON.stringify([first, at(-6, 0), at(0, 4)])}`);
  for (let k = 0; k < 40; k++) {
    root.rotation.set(Math.sin(k * 2.1) * 80 * DEG, k * 47 * DEG, Math.sin(k * 1.3) * 170 * DEG, 'YXZ'); root.position.set(k * 300 - 6000, 40 * k, 9000 - k * 411);
    const c = calibrateHud(THREE, mesh, eye, root); n++;
    for (const f of ['fovDeg', 'boresight', 'aspect']) assert.ok(c && Math.abs(c[f] - first[f]) < 1e-3, `${w} x ${h}, heading ${(k * 47) % 360}°: ${f} ${c?.[f]?.toFixed(3)}, to the north ${first[f].toFixed(3)}`);
  }
}
console.log(`PASS the head-up display has the same scale however the aircraft stands when its cockpit is put in (${n} attitudes)`);
