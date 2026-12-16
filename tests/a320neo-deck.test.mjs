import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { createRig } from '../src/aircraft/a320neo/model.js';

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

function mesh(name, mat) {
  const part = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: mat || name }));
  part.name = name;
  return part;
}

for (const upgraded of [true, false]) {
  const shell = new Group(), deck = new Group();
  const wipers = mesh('wipers'), lite = mesh('interior_lite');
  shell.add(wipers, lite);
  const rig = createRig(shell);
  rig.setView('cockpit');
  assert.ok(lite.visible && wipers.visible, 'exterior alone while the detailed deck loads');
  deck.name = 'interior';
  if (upgraded) deck.userData.parkedWipers = true;
  rig.attachCockpit(deck);
  assert.ok(deck.visible && !lite.visible);
  assert.equal(wipers.visible, !upgraded, 'old and new interiors keep exactly one pair');
  rig.setView('exterior');
  assert.ok(lite.visible && wipers.visible && !deck.visible);
  rig.setView('cockpit');
  assert.equal(wipers.visible, !upgraded);
}
console.log('PASS A320 deck attachment and parked wipers');
