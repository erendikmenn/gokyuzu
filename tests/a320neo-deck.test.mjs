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
  const lamps = mesh('light_gear_down');
  if (upgraded) {
    deck.userData.parkedWipers = true;
    deck.add(lamps);
  }
  rig.attachCockpit(deck);
  assert.ok(deck.visible && !lite.visible);
  assert.equal(wipers.visible, !upgraded, 'old and new interiors keep exactly one pair');
  rig.setView('exterior');
  assert.ok(lite.visible && wipers.visible && !deck.visible);
  rig.setView('cockpit');
  assert.equal(wipers.visible, !upgraded);
  for (const gear of [0, .5, 1, .5, 0]) {
    rig.update(1 / 60, { gear });
    if (upgraded) assert.equal(lamps.visible, gear === 1, 'only illuminate after deployment');
  }
}
console.log('PASS A320 deck attachment and parked wipers');
