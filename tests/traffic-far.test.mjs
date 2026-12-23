// Moving traffic: a car more than 3 km from the camera (a pixel and a half) is not drawn, however long the landmark is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTraffic } from '../src/world-sf/landmarks_traffic.js';

test('only the cars near the camera are drawn, and they come back when it returns', async () => {
  const scene = new THREE.Group();
  for (const name of ['car_sedan', 'car_suv', 'car_truck', 'car_bus']) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 4.7), new THREE.MeshBasicMaterial()); m.name = name; scene.add(m);
  }
  // one lane, 20 km long, along +x; the landmark's bounds are the whole lane, so the camera is always "at" it
  const it = { def: { traffic: [{ v: 25, gap: [30, 60], p: [[0, 10, 0], [20000, 10, 0]] }] }, group: new THREE.Group(), distanceTo: () => 0 };
  const tr = await createTraffic({ loader: { loadGLTF: async () => ({ scene }) } }, [it], () => {});
  const drawn = () => tr.object.children.reduce((a, im) => a + im.count, 0);
  const xs = () => { const m = new THREE.Matrix4(), out = []; for (const im of tr.object.children) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); out.push(m.elements[12]); } return out; };
  const near = new THREE.Vector3(1000, 200, 0), mid = new THREE.Vector3(10000, 200, 0);
  tr.update(0, mid);
  const all = drawn();
  assert.ok(all > 80 && all < 160, `cars within 3 km of the middle: ${all}`);
  assert.ok(xs().every((x) => Math.abs(x - 10000) <= 3000), 'no car farther than 3 km');
  tr.update(0, new THREE.Vector3(10000, 6000, 0));
  assert.equal(drawn(), 0, 'nothing from 6 km up');
  tr.update(0, near);
  assert.ok(drawn() > 40 && xs().every((x) => x <= 4000), 'the cars at the other end');
  tr.update(0, mid);
  assert.equal(drawn(), all, 'the same cars again');
});
