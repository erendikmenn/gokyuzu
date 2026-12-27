import assert from 'node:assert/strict';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { pages } from '../src/aircraft/a350/displays.js';
import { magenta, yellow } from '../src/aircraft/a350/efis.js';
import { world, final } from '../src/aircraft/a350/strip.js';

const runway = runwayEnds(world.runways)[0];
function draw(x, z, heading = 0, velocity = {}) {
  const state = createFlightState(), labels = [], taxi = [];
  readFlight(state, { position: { x, z }, heading, velocity }, world, .03);
  let marker, rotation, vector, start, end;
  const ctx = new Proxy({
    fillText(s) { labels.push(s); },
    translate(u, v) { marker = [u, v]; },
    rotate(a) { rotation = a; },
    moveTo(u, v) { start = [u, v]; },
    lineTo(u, v) { end = [u, v]; },
    stroke() {
      if (this.strokeStyle === yellow) taxi.push([...start, ...end]);
      if (this.strokeStyle === magenta) vector = [end[0] - start[0], end[1] - start[1]];
    },
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  pages['a350.chart'][0](ctx, state, runway);
  assert.ok(marker[0] > 50 && marker[0] < 714 && marker[1] > 122 && marker[1] < 630);
  return { labels, marker, rotation, vector, taxi };
}

const park = draw(0, 0);
assert.ok(park.labels.includes('0.07 NM') && park.labels.includes('0 M'));
assert.equal(park.vector, undefined);
assert.equal(park.taxi.length, 7);
const scale = (park.taxi[0][0] - park.marker[0]) / 162;
for (const [i, [x, y, toX, toY]] of park.taxi.slice(1).entries()) {
  assert.equal(x, park.marker[0]);
  assert.equal(toX, park.taxi[0][0]);
  assert.ok(Math.abs(y - park.marker[1] - (52 - i * 753) * scale) < 1e-6);
  assert.equal(toY, y);
}
const drift = draw(110, final.z, 90, { x: 4, z: -70 });
for (const label of ['R 110 M', 'HDG 090°', 'TRK 003°', '2.16 NM']) assert.ok(drift.labels.includes(label), label);
assert.equal(drift.rotation, Math.PI / 2);
assert.ok(drift.marker[0] > park.marker[0] && drift.marker[1] > park.marker[1]);
assert.ok(Math.abs(drift.vector[0] - (drift.marker[0] - park.marker[0]) * 4 * 30 / 110) < 1e-6);
assert.ok(Math.abs(drift.vector[0] / drift.vector[1] + 4 / 70) < 1e-6);
assert.ok(draw(-60, -5000).labels.includes('L 60 M'));
for (const x of [-80000, 80000]) assert.equal(draw(x, 0).taxi.length, 0);
console.log('PASS A350 TEST chart taxi exits, heading vs drift, range and off-axis framing');
