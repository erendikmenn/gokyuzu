import assert from 'node:assert/strict';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { pages } from '../src/aircraft/a350/displays.js';
import { amber, green } from '../src/aircraft/a350/efis.js';

function render(engines, flight = {}) {
  const state = createFlightState();
  readFlight(state, { engines, ...flight }, null, .03);
  const labels = new Map(), sweeps = [], tyres = [];
  const ctx = new Proxy({
    fillText(s) { labels.set(s, this.fillStyle); },
    arc(x, y, r, start, end) { sweeps.push(end - start); },
    roundRect(x, y, w, h) { tyres.push({ x: x + w / 2, y: y + h / 2, color: this.strokeStyle }); },
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  pages['a350.ecam'][0](ctx, state);
  return { labels, sweeps, tyres };
}

const engine = { n1: .5, thrust: 122000, fuelFlow: .6 };
const { labels, sweeps } = render([engine, { n1: .12, out: true }]);
for (const text of ['50.0', '122', '2160']) assert.equal(labels.get(text), green, text);
for (const text of ['ENG 2 OUT', '12.0']) assert.equal(labels.get(text), amber, text);
assert.equal(sweeps[0], Math.PI / 2);
assert.ok(Math.abs(sweeps[2] - .12 * Math.PI) < 1e-6);

const fire = render([{ n1: 103, out: true, fire: true }, engine]);
assert.equal(fire.labels.get('ENG 1 FIRE'), amber);
assert.equal(fire.labels.get('103.0'), amber);
assert.equal(fire.sweeps[0], Math.PI);
assert.equal(fire.labels.has('ENG 2 OUT'), false);
console.log('PASS A350 independent N1 arcs, out/fire indications and engine units');

const moving = render([engine, engine], {
  gear: .38, gearHandleDown: true, brakes: .46, fuel: 3900,
  spec: { mass: { fuelCapacity: 108330 } }, warnings: { engineFire: true },
});
for (const text of ['38%', 'TRANSIT', 'FUEL LOW', '3900', 'ENG FIRE']) assert.equal(moving.labels.get(text), amber, text);
for (const text of ['BRAKE 46%', '4320']) assert.equal(moving.labels.get(text), green, text);
assert.ok(moving.labels.has('DN'));
const unsafe = render([engine, engine], { gear: 1, warnings: { gearUnsafe: true } });
assert.equal(unsafe.labels.get('DOWN'), amber);
assert.equal(unsafe.labels.get('L/G'), amber);
console.log('PASS A350 gear travel vs lever position, brake demand and low fuel');

const down = render([engine, engine], { gear: 1, onGround: true });
for (const [page, color] of [[down, green], [moving, amber], [unsafe, amber]]) {
  const ys = [...new Set(page.tyres.map(t => t.y))].sort((a, b) => a - b);
  const rows = ys.map(y => page.tyres.filter(t => t.y === y).map(t => t.x).sort((a, b) => a - b));
  assert.deepEqual(rows.map(row => row.length), [2, 4, 4]);
  assert.deepEqual(rows[1], rows[2]);
  assert.ok(rows[1][1] < rows[0][0] && rows[1][2] > rows[0][1]);
  assert.ok(page.tyres.every(t => t.color === color));
}
console.log('PASS A350-900 WHEEL twin nose and two four-wheel main trucks');
