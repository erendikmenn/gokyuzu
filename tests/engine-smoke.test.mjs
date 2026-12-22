// The F-4E 2020's exhaust trail (src/app/engine-smoke.js) on the display smoke's trails.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SMOKY, createEngineSmoke, sootDensity } from '../src/app/engine-smoke.js';
import { createSmoke } from '../src/app/smoke.js';

const engine = (n1, afterburner = 0, running = true) => ({ n1, afterburner, running });

test('thickest at high dry power, nearly gone in afterburner, none standing still or with a dead engine', () => {
  const mil = sootDensity(engine(1), 200);
  assert.equal(mil, 1);
  assert.ok(sootDensity(engine(0.65), 200) < 0.2 * mil && sootDensity(engine(0.85), 200) > 0.4 * mil);
  assert.ok(sootDensity(engine(1, 1), 200) < 0.15 * mil);
  for (const [e, v] of [[engine(1), 0], [engine(0), 200], [engine(1, 0, false), 200], [undefined, 200]]) assert.equal(sootDensity(e, v), 0);
});

test('only the smoky aircraft, not on phones; each engine draws its own trail from its nozzle', () => {
  const scene = new THREE.Scene();
  assert.equal(createEngineSmoke(scene, 'f16'), null);
  assert.equal(createEngineSmoke(scene, 'f4', { phone: true }), null);
  assert.equal(scene.children.length, 0);
  const s = createEngineSmoke(scene, 'f4'), object = new THREE.Group(), nozzle = new THREE.Object3D();
  nozzle.name = 'nozzle_1'; nozzle.position.set(-0.6, 0.1, 5); object.add(nozzle);
  const flight = { airspeed: 200, crashed: false, engines: [engine(1), engine(1, 0, false)] };
  for (let i = 0; i < 60; i++) { object.position.z = -200 * i / 60; s.update({ object }, flight, 1 / 60); }
  const { aP0, aCol } = s.smoke.mesh.geometry.attributes, half = aCol.count / SMOKY.f4.length;
  const alive = (from) => { let n = 0; for (let i = from; i < from + half; i++) n += aCol.array[4 * i + 3] > 0; return n; };
  assert.ok(alive(0) > 10); assert.equal(alive(half), 0);
  assert.ok(Math.abs(aP0.array[0] + 0.6) < 1e-6);         // from the model's nozzle, not the table
  assert.ok(s.smoke.mesh.visible);
  flight.crashed = true; const before = alive(0);
  for (let i = 0; i < 10; i++) s.update({ object }, flight, 1 / 60);
  assert.ok(alive(0) <= before + 1);
  s.clear(); assert.equal(alive(0), 0); assert.ok(!s.smoke.mesh.visible);
  s.dispose(); assert.equal(scene.children.length, 0);
});

test('display smoke keeps its full density: a colour without a fourth number', () => {
  const s = createSmoke(new THREE.Scene()), e = s.emitter();
  for (let i = 0; i < 30; i++) { s.update(i / 30); e.emit(new THREE.Vector3(0, 0, -6 * i), true); }
  const a = s.mesh.geometry.attributes.aCol.array;
  for (let i = 0; i < 10; i++) assert.equal(a[4 * i + 3], 1);
});
