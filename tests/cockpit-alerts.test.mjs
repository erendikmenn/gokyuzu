// The cockpit does not say all is well while the flight model warns. With a fire in its only engine the F-35's display went on with a green "UYARI YOK"
// (no warning), the KAAN's and the F-16's said nothing. Every warning the model can give is asked here, on its own.
//   node tests/cockpit-alerts.test.mjs
import assert from 'node:assert/strict';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

const said = [], plates = [];
const g = new Proxy({ font: '', measureText: (t) => ({ width: String(t).length * 20 }), fillText: (v, x) => said.push([String(v), x, +(/([\d.]+)px/.exec(g.font)?.[1] ?? 0)]), fillRect: (...r) => plates.push(r) },
  { get: (o, k) => (k in o ? o[k] : /^create/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
/** The words the display shows with these warnings. */
function words(type, id, warnings) {
  said.length = plates.length = 0; const def = DISPLAY_SPECS[type], s = createFlightState(), engines = Array.from({ length: spec[id].engine.count ?? 1 }, () => ({ n1: 0.8, running: true }));
  readFlight(s, { heading: 40, ias: 150, altitude: 3000, agl: 2500, pitch: 2, roll: 0, gear: 0, fuel: 3000, spec: spec[id], position: { x: 0, y: 3000, z: 0 }, velocity: { x: 0, y: 0, z: -150 }, engines, warnings }, null, 1 / 30);
  s.t = 0; def.create({ w: def.size, vw: def.vw, vh: def.vh, opts: {} })(g, s, { nav: { airports: [], waypoints: [], traffic: [] }, flight: null }); return said.map((q) => q[0].trim());
}
const spec = {}; for (const id of ['f35', 'kaan', 'f16']) spec[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
let n = 0;
for (const [id, type, calm] of [['f35', 'f35.panorama', 'UYARI YOK'], ['f35', 'f35.hud'], ['kaan', 'airshow.wide']]) {
  const keys = Object.keys(createFixedWingModel(spec[id]).warnings).filter((k) => k !== 'bank'), quiet = words(type, id, {});   // (the bank angle is an airliner's)
  assert.ok(keys.length >= 9, keys.join(' ')); if (calm) assert.ok(quiet.includes(calm), `${type}: quiet it says ${calm}`);
  for (const k of keys) {
    const now = words(type, id, { [k]: true }), extra = now.find((v) => !quiet.includes(v)); n++;
    assert.ok(extra, `${type}: nothing about ${k}`); if (calm) assert.ok(!now.includes(calm), `${type}: ${calm} with ${k}`);
    const [, x, size] = said.find((q) => q[0] === extra), wide = extra.length * 0.7 * size, plate = plates.filter((p) => Math.abs(p[0] + p[2] / 2 - x) < 1 && p[2] < 700).at(-1);
    assert.ok(plate && plate[2] > wide - 1, `${type}: "${extra}" is ${wide.toFixed(0)} wide on a plate of ${plate?.[2].toFixed(0)}`);
  }
  assert.ok(words(type, id, { engineFire: true, hydraulic: true, gear: true }).includes('MOTOR YANGINI') && words(type, id, { engineFire: true, pullUp: true }).includes('YÜKSEL'), `${type}: the most urgent first`);
}
for (const [k, word] of [['engineFire', 'ENG FIRE'], ['engineFail', 'ENGINE'], ['hydraulic', 'HYD'], ['gearUnsafe', 'GEAR'], ['pullUp', 'PULL UP']]) { n++; assert.ok(words('f16.ded', 'f16', { [k]: true }).join(' ').replace(/\s+/g, ' ').includes(word), `f16.ded: ${word}`); }
console.log(`PASS every warning of the flight model is on the F-35's and the KAAN's displays, a failure on the F-16's (${n} asked)`);
