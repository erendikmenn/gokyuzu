// No WebGL / assets needed. Exercise the same scene graph and matrices as
// the browser, including model sharing, culling and eventual async teardown.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { frame, FLAGS } from '../src/online/protocol.js';
import { createFleet, displayPaint } from '../src/online/remote.js';

assert.ok(displayPaint('f16', 'soloturk') && displayPaint('nf5', 'turkishstars'));
assert.ok(!displayPaint('f16', 'turkishstars') && !displayPaint('b737', '../../bad'));

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1.6, .01, 50000);
const local = new THREE.Vector3();
const glb = new THREE.Group();
const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
mesh.name = 'gear';
glb.add(mesh);
let disposed = 0;
mesh.geometry.addEventListener('dispose', () => disposed++);
const requests = [], loader = { loadGLTF: async (path) => { requests.push(path); return { scene: glb }; } };
const fleet = createFleet({ scene, camera, loader, phone: true });
const pilot = (id, plane = 'f16') => ({ id, plane, flying: true, connected: true, away: false });
const peers = [pilot(1), pilot(2), pilot(3), pilot(4)];
fleet.sync([pilot(0), ...peers, pilot(8), pilot(5, '../bad'), { ...pilot(6), away: true }], 0);
assert.equal(scene.children.length, 4);
const push = (i, mods) => fleet.push({ ...frame(), id: i, stamp: 1000, vz: -100, z: -500 - i,
  gear: i === 1 ? 1 : 0, display: true, ...mods }, 1000);
for (let i = 1; i <= 4; i++) push(i);
fleet.update(1000, local);
assert.deepEqual(requests, ['assets/online/f16-display.glb']);
await new Promise((resolve) => setImmediate(resolve));
fleet.update(1080, local);
assert.ok(fleet.moving);
const [, a, b, c, d] = fleet.seats;
assert.ok(a.sampled && a.group.visible && a.front && a.gear.visible && !b.gear.visible);
assert.ok(a.gear !== b.gear && a.gear.geometry === b.gear.geometry && a.gear.material === b.gear.material);
assert.ok(c.model.visible && !d.model && d.simple.visible);
assert.equal(a.distance, 501);
push(1, { flags: FLAGS.reset, stamp: 1100, z: 140, display: false });
fleet.update(1150, local);
assert.ok(!a.front && !a.group.visible && a.key === 'f16-display');
fleet.update(3050, local);
assert.ok(!a.group.visible && !b.group.visible && !b.sampled && !fleet.moving);
fleet.sync([pilot(1, 'kaan')], 0);
assert.equal(scene.children.length, 1);
push(1);
fleet.update(1000, local);
assert.equal(requests[1], 'assets/online/kaan.glb');
fleet.dispose();
assert.equal(scene.children.length, 0);
assert.equal(disposed, 1);
await new Promise((resolve) => setImmediate(resolve));
assert.equal(disposed, 2);

for (const plane of ['kaan', 'f35']) {
  requests.length = 0;
  const pair = createFleet({ scene, camera, loader, phone: true });
  pair.sync([pilot(1, plane)], 0);
  const seat = pair.seats[1];
  const move = async (z, time) => {
    pair.push({ ...frame(), id: 1, flags: FLAGS.reset, gear: 1, z, stamp: time }, time);
    pair.update(time, local);
    await new Promise((resolve) => setImmediate(resolve));
    pair.update(time + 10, local);
  };
  await move(1100, 20);
  assert.equal(requests.length, 0, 'nothing decoded behind the camera at long range');
  await move(-1600, 80);
  assert.deepEqual(requests, ['assets/aircraft/' + plane + '/' + plane + '_lod.glb']);
  assert.ok(seat.far.visible && !seat.model && !seat.simple.visible);
  await move(-260, 160);
  assert.equal(requests[1], 'assets/online/' + plane + '.glb');
  assert.ok(!seat.far.visible && seat.model.visible && seat.gear.visible);
  await move(-610, 240);
  assert.equal(seat.detailed, true, 'hysteresis while leaving formation');
  await move(-860, 320);
  assert.ok(seat.far.visible && !seat.model.visible && !seat.simple.visible);
  await move(-210, 400);
  assert.equal(requests.length, 2, 'both geometry sets reused');
  pair.dispose();
}
console.log('PASS online renderer culling, fixed paint, mobile limit, geometry sharing, disconnect and late disposal');
