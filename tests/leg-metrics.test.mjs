// Synthetic regional flight views. No browser, storage, network or saved game data.
import assert from 'node:assert/strict';
import { createLegMetrics } from '../src/core/leg-metrics.js';

function fixture({ mission, mp = 'tr', distance, ac = 'a320neo' } = {}) {
  const events = [], handlers = {};
  const view = { position: { x: 0, z: 0 }, resets: 1, on: (name, cb) => { handlers[name] = cb; } };
  const navRoute = { approach: { rw: { airport: 'LTAC' } }, finished: false, hasActive: true };
  const world = { runways: { airports: ['LTFM', 'LTAC', 'LTBJ', 'bad code'].map(icao => ({ icao })) },
    runwayAt: () => ({ airport: 'LTAC' }) };
  const state = { view, def: { id: ac }, world, mission, navRoute, simHost: {}, spawn: { airport: 'LTFM' } };
  const metrics = createLegMetrics({ state, map: { id: mp, distance }, send: (type, data) => events.push({ type, ...data }) });
  const move = (dt, flown, dx, hidden = false) => { view.position.x += dx; metrics.frame(dt, flown, hidden); };
  return { metrics, events, state, view, navRoute, move, handlers };
}
const totals = d => [d.real, d.sim, d.km];
{
  const { metrics: m, events, view, move, handlers } = fixture();
  m.start();
  move(1, 1, 200);
  view.position.x += 500000;
  view.resets++;
  m.seekFinal('LTBJ');
  move(1, 1, 200);
  m.saved();
  assert.deepEqual(events.map(d => [d.st, d.dst, d.km]), [['start', 'LTAC', 0], ['seek', 'LTBJ', .2], ['save', 'LTBJ', .4]]);
  view.onGround = true;
  handlers.touchdown({});
  move(.1, .1, 1);
  m.seekFinal('LTFM');
  assert.deepEqual([events.at(-1).leg, events.at(-1).step, events.at(-1).src, events.at(-1).dst], [2, 'final', undefined, 'LTFM']);
}
{
  const { metrics: m, events, state, view, move } = fixture({ mp: 'ist' });
  state.simHost.kind = 'worker';
  view.simTime = 10;
  m.start();
  for (let i = 0; i < 20; i++) {
    if (i % 2) view.simTime += .1;
    move(.1, .1, i % 2 ? 20 : 0);
  }
  m.pagehide(false);
  assert.deepEqual(totals(events.at(-1)), [2, 1, .2]);
}
{
  const { metrics: m, events, move, view, state } = fixture();
  m.start();
  assert.deepEqual(events[0], { type: 'leg', lv: 1, st: 'start', leg: 1, mp: 'tr', ac: 'a320neo', src: 'LTFM', dst: 'LTAC',
    rate: 1, real: 0, sim: 0, km: 0 });
  for (let i = 0; i < 599; i++) move(.1, .1, 20);
  for (const key of ['paused', 'halted', 'warming']) {
    state[key] = true; move(.1, .1, 100); state[key] = false;
  }
  move(.1, .1, 100, true);
  move(120, .1, 30);
  state.simHost.resetting = true; move(.1, .1, 100); state.simHost.resetting = false;
  assert.equal(events.length, 1);
  move(.1, .1, 20);
  assert.equal(events[1].st, 'tick');
  assert.deepEqual(totals(events[1]), [60, 60, 12]);
  m.rate(16); m.rate(16); m.rate(3);
  for (let i = 0; i < 20; i++) move(.05, .8, 160);
  m.rate(1);
  move(.1, .1, 200000); // discontinuity
  view.resets++;
  move(.1, .1, 60);
  m.saved();
  assert.deepEqual(events.map(d => d.st), ['start', 'tick', 'rate', 'rate', 'seek', 'save']);
  assert.deepEqual(totals(events.at(-1)), [61, 76, 15.2]);
  m.pagehide(true);
  view.position.x = 0;
  m.pageshow();
  for (let i = 0; i < 590; i++) move(.1, .1, 10);
  m.pagehide(false); m.pagehide(false);
  assert.deepEqual(events.slice(-4).map(d => d.st), ['save', 'resume', 'tick', 'end']);
  assert.deepEqual(totals(events.at(-1)), [120, 135, 21.1]);
  assert.equal(events.at(-1).outcome, 'quit');
  assert.equal(events.at(-1).leg, 1);
}
{
  const { metrics: m, events, state, view, navRoute, move, handlers } = fixture();
  m.start(true);
  assert.equal(events[0].st, 'resume');
  navRoute.finished = true;
  move(1, 1, 200); move(1, 1, 200);
  assert.equal(events.filter(d => d.step === 'route').length, 1);
  state.landing = { awaitingResult: true };
  view.onGround = true;
  handlers.touchdown({}); handlers.touchdown({});
  move(.1, .1, 1);
  assert.equal(events.at(-1).outcome, 'arrived');
  m.landing({ onRunway: true, runway: 'LTAC 03R' });
  state.landing.awaitingResult = false;
  move(.1, .1, 1);
  assert.equal(events.at(-1).outcome, 'landed');
  m.service('taxi'); m.service('taxi'); m.service('parked'); m.service('refuel');
  const departure = ['taxiOut', 'taxiStop', 'taxiOut', 'holdShort', 'lineUp', 'ready'];
  for (const step of departure) { m.service(step); m.service(step); }
  m.service('done');
  assert.deepEqual(events.filter(d => d.st === 'service').map(d => d.step), ['taxi', 'parked', 'refuel', ...departure, 'done']);
  navRoute.approach = { rw: { airport: 'LTBJ' } };
  navRoute.finished = false;
  move(.1, .1, 0);
  handlers.takeoff();
  assert.deepEqual([events.at(-1).st, events.at(-1).leg, events.at(-1).src, events.at(-1).dst], ['start', 2, 'LTAC', 'LTBJ']);
  assert.deepEqual(totals(events.at(-1)), [0, 0, 0]);
  view.crashed = true;
  move(.1, .1, 0); m.restart(); m.pagehide(false);
  assert.deepEqual(events.filter(d => d.st === 'end').map(d => d.outcome), ['landed', 'crash']);
}
{
  const mission = { mission: { id: 'tr-landing_1', start: { runway: 'LTFM 35L' }, objectives: [{ target: 'LTAC 03R' }] } };
  const { metrics: m, events, state, view, handlers, move } = fixture({ mission });
  state.spawn = { id: 'M-tr-landing_1' };
  state.navRoute.approach = null;
  move(1, 1, 100);
  assert.equal(events.length, 0, 'briefing');
  m.start(); mission.hold = true; move(1, 1, 20); mission.hold = false;
  m.restart(); m.start();
  view.ditched = true;
  handlers.touchdown({ water: true });
  mission.result = { ok: true, reason: 'private' };
  move(.1, .1, 1); move(.1, .1, 1); m.pagehide(false);
  assert.deepEqual(events.map(d => [d.leg, d.st, d.outcome]), [[1, 'start', undefined], [1, 'end', 'restart'],
    [2, 'start', undefined], [2, 'mission', 'done'], [2, 'end', 'ditched']]);
  assert.equal(events.at(-1).step, 'done');
  assert.ok(events.every(d => d.src === 'LTFM' && d.dst === 'LTAC' && d.mid === 'tr-landing_1' && !d.real));
}
{
  const mission = { mission: { id: 'private text', destination: 'UNKNOWN' } };
  const { metrics: m, events, state, move } = fixture({ mission, distance: () => 145 });
  state.spawn.airport = 'AIR-GGB';
  state.navRoute.approach.rw.airport = 'UNKNOWN';
  m.start(); m.service('private'); m.service('arbitrary_name'); m.rate('16');
  mission.result = { ok: false, reason: 'private' };
  move(1, 1, 150);
  assert.equal(events.length, 3);
  assert.equal(events.at(-1).outcome, 'fail');
  assert.equal(events.at(-1).km, .1);
  assert.ok(events.every(d => Object.keys(d).every(k => ['type', 'lv', 'st', 'leg', 'mp', 'ac', 'rate', 'real', 'sim', 'km', 'outcome', 'step'].includes(k))));
  assert.equal(fixture({ ac: 'unknown' }).metrics, null);
  assert.equal(fixture({ mp: 'unknown' }).metrics, null);
}
console.log('PASS active clocks, distance, hidden/paused/gaps, tick pacing, routes, restart, missions, landing, service, privacy');
