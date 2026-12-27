// node tests/world-seat-displays.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { instruments, readPoint } from '../src/maps/world/world-seat-displays.js';
import { model } from '../src/aircraft/a350/model.js';

const point = Object.freeze({ lat: 41.045, lon: 29.035, headingDeg: 42, altitudeM: 1150 });
assert.deepEqual(readPoint(point), { gs: 467, alt: 3773, hdg: 42, lat: "N41°02.70'", lon: "E029°02.10'" });
assert.deepEqual(readPoint({ lat: -1.999999, lon: -179.999999, altitudeM: -30.48, headingDeg: -1, speedMps: 0 }),
  { lat: "S02°00.00'", lon: "W180°00.00'", alt: -100, hdg: 359, gs: 0 });
assert.deepEqual(readPoint({ lat: 90, lon: 40, headingDeg: 33, speedMps: NaN }),
  { lat: "N90°00.00'", lon: '---', hdg: null, gs: null, alt: null });
assert.equal(readPoint({ speedMps: 51.4444 }).gs, 100);

// Exercise the real material bindings without a browser. Record text before
// rasterisation so these checks are independent of the installed typefaces.
const deck = new THREE.Group();
for (const name of [...Object.keys(model.displays), 'gear_handle', 'lever_R']) {
  const node = new THREE.Object3D();
  node.name = name;
  deck.add(node);
}
const renderer = { capabilities: { getMaxAnisotropy: () => 8 } };
const original = globalThis.document;
let draw;
try {
  globalThis.document = { createElement(name) {
    assert.equal(name, 'canvas');
    const labels = [];
    const ctx = new Proxy({ fillText(text) { labels.push(text); } }, { get: (o, k) => o[k] ?? (() => {}) });
    return { labels, getContext: () => ctx };
  } };
  draw = instruments(deck, renderer);
} finally {
  if (original === undefined) delete globalThis.document;
  else globalThis.document = original;
}
const map = name => deck.getObjectByName('screen_' + name).material.map;
const capt = map('efis_capt'), fo = map('efis_fo'), ois = map('ois_capt'), ecam = map('ecam');
assert.equal(capt.source, fo.source);
assert.equal(capt.flipY, false);
assert.equal(fo.flipY, false);
assert.equal(fo.offset.x, .5);
assert.equal(fo.wrapS, THREE.RepeatWrapping);
assert.equal(ois, map('ois_fo'));
const rotation = new THREE.Quaternion();
draw(point, rotation, 0, true);
for (const text of ['IAS ---', 'V/S ---', 'GS', '467', '3773', '042', 'TRUE']) {
  assert.ok(capt.image.labels.includes(text), text);
}
assert.ok(ois.image.labels.includes("N41°02.70'"));
assert.ok(ecam.image.labels.includes('L/G UP'));
assert.ok(ecam.image.labels.includes('---'));
const versions = () => [capt.version, fo.version, ois.version, ecam.version];
const initial = versions();
draw(point, rotation, .5, false);
assert.deepEqual(versions(), initial, 'no redundant uploads for steady flight');
const landing = { ...point, gear: .5, flap: .75, headingDeg: 359.9, speedMps: 0, lat: 40 };
draw(landing, rotation, .02, false);
assert.deepEqual(versions(), initial);
assert.equal(deck.getObjectByName('gear_handle').rotation.x, 0);
assert.equal(deck.getObjectByName('lever_R').rotation.x, -.75 + .75 * 1.45);
draw(landing, rotation, .09, false);
assert.deepEqual(versions(), initial.map((n, i) => i === 2 ? n : n + 1));
assert.ok(capt.image.labels.includes('000'));
assert.ok(capt.image.labels.includes('GS 0 KT'));
assert.ok(ecam.image.labels.includes('L/G TRANSIT'));
assert.ok(ecam.image.labels.includes('FLAPS 75%'));
draw(landing, rotation, .4, false);
assert.equal(ois.version, initial[2] + 1);
draw({ ...point, speedMps: NaN, altitudeM: NaN, headingDeg: NaN }, rotation, 0, true);
for (const name of Object.keys(model.displays)) {
  const { image } = deck.getObjectByName(name).material.map;
  assert.doesNotMatch(image.labels.join(' '), /NaN|Infinity|undefined|TEST 36|AP 1|QNH 1013/);
}
console.log('PASS world A350 units, missing data, DU orientation, upload cadence and independent levers');
