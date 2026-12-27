// node tests/world-seat-telemetry.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { model } from '../src/aircraft/a350/model.js';
import { KT, FPM } from '../src/flight/fixedwing-util.js';
import { createJourney } from '../src/maps/world/journey.js';
import { instruments } from '../src/maps/world/world-seat-displays.js';

const deck = new THREE.Group();
for (const name of [...Object.keys(model.displays), 'gear_handle', 'lever_R']) {
  const node = new THREE.Object3D();
  node.name = name;
  deck.add(node);
}
const saved = globalThis.document;
let draw;
try {
  globalThis.document = { createElement() {
    const labels = [];
    const ctx = new Proxy({
      fillRect(x, y, w) { if (x === 0 && y === 0 && w >= 200) labels.length = 0; },
      fillText(text) { labels.push(text); },
    }, { get: (o, k) => o[k] ?? ((...args) => {
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), k);
    }) });
    return { labels, getContext: () => ctx };
  } };
  draw = instruments(deck, { capabilities: { getMaxAnisotropy: () => 4 } });
} finally {
  if (saved === undefined) delete globalThis.document;
  else globalThis.document = saved;
}

const screen = name => deck.getObjectByName('screen_' + name).material.map;
const check = (name, ...values) => {
  const { labels } = screen(name).image;
  for (const text of values) assert.ok(labels.includes(text), name + ' missing ' + text + ' in ' + labels);
};
const q = new THREE.Quaternion();
const point = { lat: 10, lon: 179.99, headingDeg: 90, altitudeM: 100, speedMps: 140 * KT };
const trip = { seconds: 4, physical: {
  ias: 134 * KT, airspeed: 138 * KT, verticalSpeed: -710 * FPM, fuel: 21450.3,
  engines: [{ n1: .605 }, { n1: .716 }],
}, strip: { origin: { lat: 10, lon: -179.99 }, heading: Math.PI / 2, length: 3350, ends: [{ ident: '09L' }] } };
draw(point, q, 0, true, trip);
check('efis_capt', 'IAS', '134', 'TAS 138', 'GS 140 KT', 'V/S -710', 'RW09L 1.2 NM');
check('fcu', 'IAS KT', '134', 'V/S FPM', '-710');
check('isis', '134');
check('ecam', '60.5', '71.6', '21450');
check('mfd', '21450');
trip.physical.engines[1].n1 = NaN;
trip.physical.engines[0].n1 = trip.physical.fuel = 0;
draw(point, q, .1, false, trip);
check('ecam', '0.0', '---', '0');
assert.ok(!screen('ecam').image.labels.includes('71.6'));

// 16x time warp. A change in altitude over 1.6 simulated seconds must not
// be interpreted as a change over the 100 ms of display time.
trip.physical = trip.strip = null;
trip.seconds += 1.6;
point.altitudeM += 1.6 * FPM * 1280;
draw(point, q, .1, false, trip);
check('efis_capt', 'GS', '140', 'IAS ---', 'V/S +1280');
check('ecam', 'SLATS / FLAPS', '---');
assert.ok(!screen('efis_capt').image.labels.includes('RW09L 1.2 NM'));
assert.ok(!screen('ecam').image.labels.includes('N1 %'));

const journey = createJourney({ lat: 0, lon: 179.999 }, { lat: 0, lon: -172 });
draw(journey.point, q, 0, true);
check('efis_capt', 'V/S ---');
journey.step(1.6, 0, 12);
draw(journey.point, q, .1, false);
check('efis_capt', 'V/S +2360');
const version = screen('efis_capt').version;
draw(journey.point, q, .1, false);
assert.equal(screen('efis_capt').version, version, 'paused sample holds its rate');
journey.step(.1);
draw(journey.point, q, .1, false);
check('efis_capt', 'V/S 0');
journey.seek(100000);
draw(journey.point, q, .1, false);
check('efis_capt', 'V/S ---');
console.log('PASS A350 physical sensors, runway across antimeridian, time warp, pause and seek');
