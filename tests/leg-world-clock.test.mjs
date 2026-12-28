import assert from 'node:assert/strict';
import { createLegMetrics } from '../src/core/leg-metrics.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { createCruiseClock } from '../src/flight/long-haul-clock.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createInThreadHost } from '../src/sim/host.js';
import { KT } from '../src/missions/util.js';
import boeing from '../src/aircraft/b737/spec.js';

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

{
  // Same B737 emergency as flight-endings.test.mjs, this time with a World
  // destination and the actual ditch + water touchdown on the same leg.
  const world = { getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false,
    hitTest: () => null, runways: { airports: ['RJTT', 'KSFO'].map(icao => ({ icao, runways: [] })) } };
  const simHost = createInThreadHost({ world });
  const view = simHost.attach(createFixedWingModel(boeing, { failureSeed: 7 }));
  const events = [], water = [];
  const state = { view, world, simHost, navRoute: {}, def: { id: boeing.id }, spawn: { airport: 'RJTT' },
    choice: { destination: 'KSFO' } };
  const metrics = createLegMetrics({ state, map: { id: 'world' }, send: (_, row) => events.push(row) });
  view.on('ditch', () => water.push('ditch'));
  view.on('touchdown', info => { if (info.water) water.push('touchdown'); });
  for (const gearDown of [false, true]) {
    metrics.restart();
    view.reset({ x: 60000, z: 3000, heading: .4, altitude: gearDown ? 30 : 1500, speed: 250 * KT },
      world, { approach: false, gearDown, flapIndex: 0 });
    view.setAssist(!gearDown);
    metrics.start();
    const lever = { pitch: gearDown ? -1 : 0, roll: 0, yaw: 0, brake: 0, throttle: view.throttle };
    for (let i = 0; i < 24000 && !view.ditched && !view.crashed; i++) {
      if (i === 240) assert.ok(view.failures.inject('engineAll', { restartable: false }));
      simHost.step(1 / 60, lever);
      simHost.frame();
      metrics.frame(1 / 60, 1 / 60, false);
    }
    assert.ok(gearDown ? view.crashed && !view.ditched : view.ditched && !view.crashed);
    metrics.frame(1, 1, false);
    metrics.service('parked');
    metrics.pagehide(false);
  }
  assert.deepEqual(water, ['ditch', 'touchdown']);
  assert.deepEqual(events.filter(e => e.st === 'end').map(e => [e.leg, e.outcome, e.src, e.dst]),
    [[1, 'ditched', 'RJTT', 'KSFO'], [2, 'crash', 'RJTT', 'KSFO']]);
  assert.ok(!events.some(e => e.st === 'arrival' || e.st === 'service' || e.arrRwy || 'sinkCms' in e));
}
console.log('PASS World B737 forced ditch, exit, restart and water crash without a landing award');
