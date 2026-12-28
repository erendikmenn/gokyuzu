// Render-only ownership. A route can carry a second strip survey and the
// reverse of the first record. Neither the menu nor its gate may move.
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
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
assert.equal(gameAirfield(new Group(), { id: 'MISSING' }, [airport]), null);
assert.equal(gameAirfield(new Group(), { id: 'TEST' }, [{ ...airport, runways: [{ ...first, ends: [a, a] }] }]), null);
console.log('PASS one runway per alignment, parallel and crossing thresholds, immutable gate and flight records');

// A crossing has a single wearing course. Test the rendered triangles,
// including an off-centre point that cannot be on either diagonal.
const lanes = group.children.map(g => g.children[1]);
group.updateMatrixWorld();
const probe = new Raycaster(new Vector3(x + 3, 200, z + 551), new Vector3(0, -1, 0));
assert.equal(probe.intersectObjects(lanes, false).length, 1, 'one surface at the crossing');
const markings = group.getObjectByName('runway-markings');
assert.ok(markings, 'vector threshold and touchdown paint');
assert.ok(markings.receiveShadow && markings.material.polygonOffset);
// Markings use the same local station axis as the aircraft and lights.
const ink = (right, station) => {
  probe.ray.origin.set(x - right, 200, z + station);
  return probe.intersectObject(markings, false).length > 0;
};
assert.ok(ink(2.5,20) && ink(-2.5,20) && !ink(0,20), 'paired threshold stripes with a central gap');
assert.ok(ink(12,320) && !ink(9,320), 'aiming point blocks');
assert.ok(ink(2.5,2980) && !ink(0,2980), 'reciprocal threshold');
assert.ok(ink(21.9,1400) && !ink(21,1400), 'edge stripe');
let dashes = 0, prev = false;
for (let station = 150; station < 2850; station += 5) {
  const painted = ink(.05,station);
  if (painted && !prev) dashes++;
  prev = painted;
}
assert.ok(dashes >= 44 && dashes <= 46);
for (const lane of lanes) {
  assert.equal(lane.material.roughnessMap, lanes[0].material.roughnessMap);
  assert.equal(lane.material.map, null, 'paint does not need a per-strip texture');
}
site.dispose();
const surface = new Group();
const grass = { ...first, surface: 'GRASS', ends: [a, { ...b, z: z + 443 }] };
const soft = gameAirfield(surface, {id:'TEST'}, [{ ...airport, runways: [grass] }]);
assert.equal(surface.getObjectByName('runway-markings'), undefined);
assert.equal(surface.getObjectByName('TEST 18L/36R').children[1].material.map, null);
assert.ok(!surface.children[0].children.some(m => m.geometry?.getAttribute('fixture')));
soft.dispose();
console.log('PASS runway crossing priority and no paved markings or approach array on turf');
