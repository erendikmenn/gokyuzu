// Remote display smoke uses one lazily allocated, bounded instanced mesh.
import assert from 'node:assert/strict';
import { Group, Scene } from 'three';
import { createTrails } from '../src/online/trails.js';
import { FLAGS } from '../src/online/protocol.js';
const scene = new Scene(), trails = createTrails(scene, true);
const s = { group: new Group(), plane: 'nf5', key: 'nf5-display', id: 1, sampled: true, distance: 2000,
  track: { latest: { flags: FLAGS.smoke, red: true }, received: 1000 } };
trails.updateSeat(s, 1000);
assert.equal(scene.children.length, 0);
s.distance = 40;
trails.updateSeat(s, 1001);
trails.update(1001);
s.group.position.z = -16;
trails.updateSeat(s, 1050);
trails.update(1050);
assert.equal(scene.children.length, 1);
const mesh = scene.children[0];
assert.ok(mesh.visible && mesh.geometry.instanceCount <= 1536);
const red = mesh.geometry.getAttribute('aCol');
assert.ok(red.getX(0) > .4 && red.getY(0) < .04 && red.getW(0) === 1);
trails.clear(1);
assert.equal(red.getW(0), 0);
trails.update(18000);
assert.equal(mesh.visible, false);
trails.dispose();
assert.equal(scene.children.length, 0);
console.log('PASS shared display smoke colour, mobile limit, expiry and release');
