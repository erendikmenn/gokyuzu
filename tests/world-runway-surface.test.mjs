// Check the actual projection, paint and bounded inventory without a GPU.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { runwaySurface } from '../src/maps/world/runway-surface.js';
import { chooseStrip } from '../src/maps/world/runway.js';
import spec from '../src/aircraft/a320neo/spec.js';

const a = { lat: -33, lon: 151 }, b = { lat: -33.024, lon: 151.013 };
const field = { id: 'TEST', type: 'medium_airport', ...a, elevationM: 16, runways: [
  { geometry: 'precise', a, b, aIdent: '15', bIdent: '33', lengthSource: 'reported', lengthM: 2940, widthM: 45, surface: 'CON' },
] };
const { strip } = chooseStrip(field, spec);
const paint = [], labels = [];
globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  fillRect(...rect) { paint.push(rect); }, fillText(name) { labels.push(name); },
}) }) };
const root = runwaySurface(strip);
delete globalThis.document;
assert.equal(root.children.length, 3);
const [grass, pavement, lamps] = root.children;
assert.ok(grass.renderOrder < pavement.renderOrder && !grass.material.depthWrite && pavement.material.depthWrite);
assert.ok(lamps.isInstancedMesh && lamps.count < 330);
assert.equal(grass.geometry.parameters.height, strip.length + 2 * strip.extension);
assert.equal(grass.geometry.parameters.width, strip.width + 2 * strip.margin);
assert.deepEqual(labels, ['15', '33']);
const dashes = paint.filter(([x, , w, l]) => x === -.45 && w === .9 && l === 30);
assert.ok(dashes.length > 40);
assert.equal(dashes[0][1] - dashes[1][1], 60);
for (const [i, end] of strip.ends.entries()) {
  const p = pavement.localToWorld(new Vector3(0, 0, (i ? -.5 : .5) * pavement.geometry.parameters.height));
  assert.ok(Math.hypot(p.x - end.x, p.z - end.z, p.y - strip.elevation) < 1e-6);
}
assert.equal(pavement.geometry.parameters.width, strip.width);
console.log('PASS  rendered ends match the FDM, metre-scale paint and bounded runway meshes');
