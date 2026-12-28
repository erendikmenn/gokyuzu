import assert from 'node:assert/strict';
import { createLegMetrics } from '../src/core/leg-metrics.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { createCruiseClock } from '../src/flight/long-haul-clock.js';

function flight(utm, x = 0) {
  const events = [], handlers = {};
  const view = { position: { x, z: 0 }, on: (name, fn) => { handlers[name] = fn; }, resets: 1 };
  const runways = { airports: [{ icao: 'RJTT' }, { icao: 'KSFO' }] };
  const map = { id: 'world', runways, utm, module: { utm } };
  const state = { def: { id: 'b737' }, view, world: { runways }, simHost: { kind: 'thread' },
    spawn: { airport: 'RJTT' }, navRoute: { approach: { rw: { airport: 'KSFO' } } } };
  const metrics = createLegMetrics({ state, map, send: (type, row) => events.push({ type, ...row }) });
  function move(dx, real, sim, hidden = false) {
    view.position.x += dx;
    utm?.follow?.(view.position);
    metrics.frame(real, sim, hidden);
  }
  return { state, view, events, handlers, metrics, move };
}
const totals = event => [event.real, event.sim, event.km];

// Both projections cross the date line after about 1.1 km. The navigable
// grid moves twice in free flight. Neither transition changes model metres.
for (const direction of [1, -1]) {
  const start = { lon: direction * 179.99, lat: 0 };
  const end = { lon: -direction * 170, lat: 0 };
  for (const grid of [freeGrid(start), routeProjection(start, end)]) {
    const { metrics, move, view, events } = flight(grid);
    metrics.start();
    metrics.rate(16);
    for (let i = 0; i < 2400; i++) move(250 * direction, 1 / 16, 1);
    assert.ok(direction * grid.inv(view.position.x, 0).lon < 0);
    if (grid.follow) assert.equal(grid.revision, 2);
    metrics.rate(1);
    metrics.saved();
    metrics.pagehide(false);
    assert.deepEqual(events.filter(e => e.st === 'tick').map(totals), [[60, 960, 240], [120, 1920, 480]]);
    assert.deepEqual(totals(events.at(-1)), [150, 2400, 600]);
    for (const e of events) assert.deepEqual(Object.keys(e).filter(k =>
      ['x', 'y', 'z', 'lat', 'lon', 'frame', 'location', 'revision', 't', 's', 'n'].includes(k)), []);
  }
}
console.log('PASS World east/west date line, repeated free-grid recenter and route projection at 16×');

{
  const { metrics, move, events, state } = flight();
  metrics.start();
  for (let i = 0; i < 20; i++) move(0, .5, .1); // waiting, presentation clamp
  move(1100, .01, .01); // a jump cannot spend the preceding idle seconds
  for (let i = 0; i < 60; i++) move(1, .01, 0);
  for (const key of ['paused', 'halted', 'warming']) {
    state[key] = true;
    move(100, .5, .5);
    state[key] = false;
  }
  move(100, .5, .5, true);
  move(2000, 120, .1);
  move(5000, .1, 4);
  move(100, .5, .5);
  metrics.saved();
  assert.deepEqual(totals(events.at(-1)), [11, 2, .1]);
  metrics.pagehide(true);
  metrics.pagehide(true);
  move(100, .5, .5);
  metrics.pageshow();
  metrics.pageshow();
  move(100, .5, .5);
  metrics.pagehide(false);
  assert.deepEqual(events.map(e => [e.st, e.step]), [['start', undefined], ['save', undefined],
    ['save', 'pagehide'], ['resume', 'bfcache'], ['end', undefined]]);
  assert.deepEqual(totals(events.at(-1)), [11, 3, .2]);
}

{
  const { metrics, move, events, view } = flight();
  const clock = createCruiseClock();
  metrics.start();
  assert.ok(clock.select(16));
  metrics.rate(16);
  let n = 0;
  for (let i = 0; i < 30; i++) {
    const flown = clock.advance(1 / 30, () => { n++; }, () => n === 735 ? 'descent' : '');
    if (clock.reason) metrics.rate(1);
    move(240 * flown, 1 / 30, flown);
    if (clock.reason) break;
  }
  assert.equal(n, 735);
  assert.equal(clock.rate, 1);
  move(60, .25, .25);
  view.position.x += 900000;
  view.resets++;
  metrics.seekFinal('RJTT');
  move(120, .5, .5);
  metrics.restart();
  view.position.x = 0;
  view.resets++;
  metrics.start();
  move(100, 1, 1);
  metrics.pagehide(false);
  assert.deepEqual(events.map(e => e.st), ['start', 'rate', 'rate', 'seek', 'end', 'start', 'end']);
  assert.deepEqual(events.filter(e => e.st === 'end').map(e => [e.leg, e.outcome, e.dst, ...totals(e)]),
    [[1, 'restart', 'RJTT', 1, 13, 3.1], [2, 'quit', 'KSFO', 1, 1, .1]]);
}
console.log('PASS World waiting, gaps, page cache, partial 16× cutoff, final seek and restart');
