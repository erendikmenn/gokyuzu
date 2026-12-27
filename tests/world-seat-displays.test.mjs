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
assert.equal(readPoint({}).gs, null);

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
    const labels = [], tyres = [], arcs = [], turns = [];
    const ctx = new Proxy({
      fillText(text) { labels.push(text); },
      roundRect(x, y) { tyres.push(y); },
      arc(x, y, radius) { arcs.push(radius); },
      rotate(angle) { turns.push(angle); },
    }, { get: (o, k) => o[k] ?? ((...args) => {
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), k);
    }) });
    return { labels, tyres, arcs, turns, getContext: () => ctx };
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
const rows = Object.values(Object.groupBy(ecam.image.tyres, y => y));
assert.deepEqual(rows.map(row => row.length), [2, 4, 4]);
assert.ok(capt.image.labels.includes('40 NM'));
assert.ok(capt.image.labels.includes('3 MIN'));
assert.ok(capt.image.arcs.includes(467 * 3 / 60 / 40 * 200));
const versions = () => [capt.version, fo.version, ois.version, ecam.version];
const initial = versions();
draw(point, rotation, .5, false);
assert.deepEqual(versions(), initial, 'no redundant uploads for steady flight');
const landing = { ...point, gear: .5, flap: .75, headingDeg: 359.9, speedMps: 0, lat: 40 };
draw(landing, rotation, .02, false);
assert.deepEqual(versions(), initial);
assert.equal(deck.getObjectByName('gear_handle').rotation.x, 0);
assert.equal(deck.getObjectByName('lever_R').rotation.x, -.75 + .75 * 1.45);
const from = capt.image.labels.length;
draw(landing, rotation, .09, false);
assert.deepEqual(versions(), initial.map((n, i) => i === 2 ? n : n + 1));
assert.ok(capt.image.labels.includes('000'));
assert.ok(capt.image.labels.includes('GS 0 KT'));
assert.ok(!capt.image.labels.slice(from).includes('3 MIN'), 'no projection at rest');
assert.ok(ecam.image.labels.includes('L/G TRANSIT'));
assert.ok(ecam.image.labels.includes('50%'));
assert.ok(ecam.image.labels.includes('FLAPS 75%'));
draw(landing, rotation, .4, false);
assert.equal(ois.version, initial[2] + 1);
draw({ ...point, gear: NaN, flap: Infinity, speedMps: NaN, altitudeM: NaN, headingDeg: NaN }, rotation, 0, true);
assert.ok(ecam.image.labels.includes('L/G ---'));
assert.ok(ecam.image.labels.includes('FLAPS ---'));
assert.equal(deck.getObjectByName('gear_handle').rotation.x, 0);
for (const name of Object.keys(model.displays)) {
  const { image } = deck.getObjectByName(name).material.map;
  assert.doesNotMatch(image.labels.join(' '), /NaN|Infinity|undefined|TEST 36|AP 1|QNH 1013/);
}
rotation.setFromEuler(new THREE.Euler(.07, -1.4, -.32, 'YXZ'));
draw({ ...point, gear: 1 }, rotation, 0, true);
assert.ok(capt.image.turns.includes(-.32));
assert.ok(map('isis').image.turns.includes(-.32));
assert.ok(ecam.image.labels.includes('L/G DOWN'));
const start = versions();
let simultaneous = 0;
for (let i = 1; i <= 60; i++) {
  const before = versions();
  draw({ ...point, headingDeg: i, lat: i }, rotation, 1 / 60, false);
  if (capt.version !== before[0] && ois.version !== before[2]) simultaneous++;
}
assert.deepEqual(versions().map((n, i) => n - start[i]), [10, 10, 2, 1]);
assert.equal(simultaneous, 0, 'stagger position and EFIS uploads at 60 fps');
console.log('PASS world A350 units, missing data, DU orientation, upload cadence and independent levers');
