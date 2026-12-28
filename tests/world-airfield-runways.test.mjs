// Render-only ownership. A route can carry a second strip survey and the
// reverse of the first record. Neither the menu nor its gate may move.
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldGate } from '../src/maps/world/game-gate.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
  measureText: text => ({width: text.length * 43}),
}) }) };

const x = 12800000, z = -3300000;
const a = { x, z, ident: '18L' }, b = { x, z: z + 3000, ident: '36R' };
const first = { width: 45, surface: 'ASP', ends: [a, b] };
const parallel = { ...first, ends: [{ ...a, x: x - 190, ident: '18R' }, { ...b, x: x - 190, ident: '36L' }] };
const cross = { width: 46, surface: 'CON', ends: [
  { x: x - 1400, z: z + 550, ident: '09' }, { x: x + 1460, z: z + 550, ident: '27' },
] };
const reversed = { ...first, ends: [{ ...b, x: x - 1 }, { ...a, x: x + 2 }] };
const airport = { icao: 'TEST', elevation: 124, runways: [first, reversed, parallel, cross] };
const before = structuredClone(airport);
const group = new Group();
const site = gameAirfield(group, { id: 'TEST' }, [airport]);
assert.deepEqual(group.children.map(m => m.name), ['TEST 18L/36R', 'TEST 18R/36L', 'TEST 09/27']);
assert.deepEqual(site.gate, worldGate(before));
assert.deepEqual(airport, before);
for (const [i, r] of [first, parallel, cross].entries()) {
  const plane = group.children[i].children[1];
  for (const [k, end] of r.ends.entries()) {
    const v = plane.localToWorld(new Vector3(0, 0, (.5 - k) * plane.geometry.parameters.height));
    assert.ok(Math.hypot(v.x - end.x, v.y - site.elevation, v.z - end.z) < 1e-6);
  }
}
site.dispose();
assert.equal(gameAirfield(new Group(), { id: 'MISSING' }, [airport]), null);
assert.equal(gameAirfield(new Group(), { id: 'TEST' }, [{ ...airport, runways: [{ ...first, ends: [a, a] }] }]), null);
console.log('PASS one runway per alignment, parallel and crossing thresholds, immutable gate and flight records');
