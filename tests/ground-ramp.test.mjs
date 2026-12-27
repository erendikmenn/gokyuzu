import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRamp, cabPosition } from '../src/ground/ramp.js';
import { atStand } from '../src/ground/stands.js';

const source = new THREE.Group(), scene = new THREE.Scene();
const geo = new THREE.BoxGeometry(), mat = new THREE.MeshStandardMaterial();
let disposed = false, loads = 0, samples = 0;
geo.addEventListener('dispose', () => { disposed = true; });
for (const name of ['tug', 'fuel_truck', 'stairs_truck', 'baggage_cart', 'baggage_tractor']) {
  const m = new THREE.Mesh(geo, mat);
  m.position.x = 321; m.name = name; source.add(m);
}
const options = { scene, world: { getGroundHeight: () => { samples++; return 4; } }, loader: { async loadGLTF() { loads++; return { scene: source }; } } };
const f = { spec: { id: 'a320neo', fuselageRadius: 2 } }, stop = { x: 10, z: 80, h: 0, cab: { x: 0, z: 80 } };
const cab = cabPosition({ origin: [0, 80], jetbridges: [{ c: [[-30, 0], [0, 0]] }] }, stop);
assert.ok(Math.abs(cab.x + 11.4) < 1e-6);
for (const bridge of [null, cab]) {
  const before = loads;
  const ramp = createRamp({ ...options, spec: f.spec }, stop, bridge);
  assert.equal(loads, before + 1);
  await ramp.ready;
  ramp.update(null, f);
  const tractor = scene.getObjectByName('baggage_tractor');
  const parked = tractor.position.clone();
  assert.ok(tractor.visible);
  assert.ok(scene.getObjectByName('tug').visible);
  const t = { phase: 'taxi', guide: { p: stop }, dock: 0, carts: 0, tanker: 0, tug: 0 };
  ramp.update(t, f);
  assert.equal(loads, before + 1);
  t.phase = 'docking';
  ramp.update(t, f);
  await Promise.resolve();
  t.dock = t.carts = 1;
  ramp.update(t, f);
  const count = samples;
  for (let i = 0; i < 100; i++) ramp.update(t, f);
  assert.equal(samples, count, 'no repeat terrain queries while docked');
  assert.equal(!!scene.getObjectByName('stairs_truck'), !bridge);
  assert.equal(scene.getObjectsByProperty('name', 'baggage_cart').length, 2);
  assert.equal(scene.getObjectByName('baggage_cart').position.y, 4);
  t.dock = t.carts = 0;
  t.tug = 1;
  t.guide.p = { ...stop, ...atStand(stop, -30) };
  ramp.update(t, f);
  assert.ok(Math.abs(scene.getObjectByName('tug').position.z - 104.6) < 0.001);
  assert.ok(tractor.visible && tractor.position.equals(parked));
  assert.equal(loads, before + 1);
  assert.ok(source.children.every((m) => m.position.x === 321 && !m.castShadow));
  ramp.dispose();
  assert.ok(!scene.children.length && !disposed);
}
// Resolve a load after the pilot has already left the airport.
let complete;
const pending = new Promise(resolve => { complete = resolve; });
const abandoned = createRamp({ ...options, loader: { loadGLTF: () => pending } }, stop, null);
abandoned.update({ phase: 'taxi', guide: { p: stop } }, f);
abandoned.dispose();
complete({ scene: source });
await abandoned.ready;
assert.equal(scene.children.length, 0);
assert.ok(source.children.every(m => m.position.x === 321));
console.log('PASS ground ramp: preloaded private vehicles, bridge, stairs, tug and shared resource ownership');
