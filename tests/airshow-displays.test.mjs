import assert from 'node:assert/strict';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';

const s = createFlightState();
const nav = { airports: [{ x: 5000, z: 0, icao: 'TEST', runways: [] }] };
const calls = [], labels = [];
let stack = 0;
function check(...args) {
  assert.ok(args.every(v => typeof v !== 'number' || Number.isFinite(v)));
  calls.push(args);
}
const g = {
  beginPath: check, rect: check, fillRect: check, strokeRect: check, arc: check, fill: check, stroke: check,
  moveTo: check, lineTo: check, translate: check, rotate: check, clip: check, closePath: check, strokeText: check,
  fillText(v, ...args) { labels.push(v); check(...args); },
  save() { stack++; }, restore() { stack--; assert.ok(stack >= 0); },
};
for (const type of ['airshow.wide', 'airshow.hud']) {
  const def = DISPLAY_SPECS[type], draw = def.create({ vw: def.vw, vh: def.vh, opts: {} });
  for (const count of [1, 2]) {
    labels.length = 0;
    const flight = { heading: 359.7, ias: 100, altitude: 3048, pitch: -10, roll: 130, gear: 0, fuel: 2840,
      engines: Array.from({ length: count }, (_, i) => ({ n1: .81 + i * .04 })),
      nav: { valid: true, route: { active: 0, waypoints: [{ x: 500, z: -2400 }] } } };
    readFlight(s, flight, null, 1 / 30);
    draw(g, s, { nav });
    assert.equal(stack, 0);
    for (const value of ['000', '194', '10000']) assert.ok(labels.includes(value), type + ' ' + value);
    if (type === 'airshow.wide') {
      assert.ok(labels.includes('2840 KG') && labels.includes('81%'));
      assert.equal(labels.includes('85%'), count === 2);
      assert.equal(labels.includes('MOTOR'), count === 1);
      assert.ok(labels.includes('HARİTA') && labels.includes('TAKIM KAPALI'));
      if (count === 2) assert.ok(labels.includes('MOTORLAR') && labels.includes('KG/H'));
      labels.length = 0;
      def.create({ w: 512 })(g, s, { nav });
      assert.ok(!labels.includes('MOTOR') && !labels.includes('MOT 1') && labels.includes('194'));
      assert.ok(labels.includes(count === 2 ? 'KAAN' : 'F-35A'));
    } else {
      labels.length = 0;
      def.create({ vw: 1613, vh: 1000, opts: {
        boresight: .516, fovDeg: 24.4, eyeOffset: { x: -.027, y: .015 },
      } })(g, s, { nav });
      assert.ok(labels.includes('194') && labels.includes('10000') && labels.includes('1.0 G'));
      assert.equal(stack, 0);
    }
  }
}
assert.ok(calls.length > 10);
console.log('PASS airshow panorama and glass, navigation, unit conversion, heading wrap and engine count');
