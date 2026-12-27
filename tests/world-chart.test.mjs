// node tests/world-chart.test.mjs
import assert from 'node:assert/strict';
import { cellAt } from '../src/maps/world/cells.js';
import { greatCircle, localFrame, rebasePose } from '../src/maps/world/geo.js';
import { overview } from '../src/maps/world/overview.js';
import { createJourney } from '../src/maps/world/journey.js';
import { createChart, chartCell } from '../src/maps/world/chart.js';

// Record chart coordinates before rasterization, including the runway, track and compass.
const points = [];
const record = (x, y) => points.push(x, y);
const ctx = { moveTo: record, lineTo: record, fillText: (text, x, y) => record(x, y), arc: record,
  beginPath() {}, clearRect() {}, setTransform() {}, setLineDash() {}, stroke() {}, fill() {} };
globalThis.window = { devicePixelRatio: 2 };
globalThis.Path2D = class {};
const chart = createChart({ clientWidth: 800, clientHeight: 600, getContext: () => ctx });
const a = { lat: 10, lon: 179.999 }, b = { lat: 10, lon: -179.999 };
const cell = chartCell(cellAt(a), [{ ...a, id: 'TEST', runways: [{ a, b, widthM: 40 }] }]);
const flight = createJourney(a, b), cells = new Map([[cellAt(a), cell]]);
chart.resize();
chart.draw(flight, cells, 3000);
const before = points.splice(0);
assert.ok(before.length > 400);
const next = localFrame({ ...b, altitudeM: 8400 });
rebasePose(flight.pose, flight.frame, next);
flight.frame = next;
chart.draw(flight, cells, 3000);
assert.equal(points.length, before.length);
for (let i = 0; i < points.length; i++) assert.ok(Math.abs(points[i] - before[i]) < 1e-7);
console.log('PASS  grid, runway and course stay on the same pixels through a dateline rebase');

points.length = 0;
chart.clearTrail();
const far = createJourney({ lat: -10, lon: 0 }, { lat: -11, lon: 0 });
chart.draw(far, cells, 3000);
const fallback = points.splice(0);
chart.draw(far, new Map(), 3000);
assert.deepEqual(points, fallback);
console.log('PASS  old cells do not appear on the opposite side of the Earth after a route switch');

for (const [start, end, date] of [
  [{ lat: 10, lon: 179 }, { lat: 10, lon: -179 }, true],
  [{ lat: 89, lon: 30 }, { lat: 89, lon: -150 }, false],
  [{ lat: 41.280044, lon: 28.725083 }, { lat: 40.6413, lon: -73.7781 }, false],
]) {
  const route = greatCircle(start, end), plan = overview(route);
  assert.ok(plan.arc[64].length() < 1e-6);
  assert.ok(plan.lines.length < 40);
  if (date) assert.equal(plan.lines.filter(l => l.date).length, 1);
  for (let i = 1; i < plan.arc.length; i++) {
    const step = plan.arc[i].distanceTo(plan.arc[i - 1]);
    assert.ok(Math.abs(step / (route.distanceM / 128) - 1) < .006);
  }
}
console.log('PASS  whole-route graticule, centre and continuous arc over the Atlantic, dateline and pole');
