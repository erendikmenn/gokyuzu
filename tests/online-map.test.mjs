// A paused or parked local HUD cannot leave departed pilots on its minimap.
import assert from 'node:assert/strict';
import { mapPilots } from '../src/online/map-pilots.js';
import { PILOTS } from '../src/online/protocol.js';

const position = { x: 0, z: 0 }, quaternion = { x: 0, y: 0, z: 0, w: 1 };
const seats = [null, ...PILOTS.slice(1).map(() => ({
  sampled: true, group: { position: { x: 2, z: 3 }, quaternion },
}))];
let draw, dirty = 0;
const state = { navMap: { setTrafficOverlay(cb) { draw = cb; } },
  hud: { invalidateMinimap() { dirty++; } }, view: { position } };
const active = mapPilots({ state, touch: false }, seats);
const labels = [], angles = [];
const noop = () => {};
const canvas = { save: noop, restore: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop,
  fillText(s, x, y) { labels.push([s, x, y]); }, fillRect: noop, stroke: noop, fill: noop,
  translate: noop, scale: noop, rotate(angle) { angles.push(angle); } };
const axis = (x) => 300 + x;
draw(canvas, axis, axis, 600, 600);
assert.deepEqual(labels.map((e) => e[0]), PILOTS.slice(1));
assert.equal(new Set(labels.map((e) => e[2])).size, 7, 'deconflict seven labels');
assert.ok(angles.every((a) => a === 0));
active.update(0); assert.equal(dirty, 1);
active.update(1000); assert.equal(dirty, 1);
seats[2].group.position.x = 47;
active.update(1100); assert.equal(dirty, 1);
active.update(1250); assert.equal(dirty, 2);
seats[1].sampled = false;
seats[2].group.position.x = 50000;
labels.length = 0;
draw(canvas, axis, axis);
assert.deepEqual(labels.map((e) => e[0]), PILOTS.slice(3).map((p) => p[0]));
active.update(1500); assert.equal(dirty, 3);
active.dispose(); assert.equal(draw, null); assert.equal(dirty, 4);
const touch = mapPilots({ state, touch: true }, seats);
touch.update(3000); assert.equal(dirty, 4);
touch.dispose();
console.log('PASS map and minimap pilot projection, label collisions, bounded redraw and departure');
