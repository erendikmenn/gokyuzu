// The same World anchor, generated spawns and navigation route used by main.js.
// All transports are in memory. No renderer or installed World directory.
import assert from 'node:assert/strict';
import { sample } from './world-airfield-fixtures.mjs';

globalThis.irtifaStageGame = true;
const { createLegMetrics } = await import('../src/core/leg-metrics.js');
const { worldAnchor } = await import('../src/maps/world/game-map.js');
const { startWorldRoute } = await import('../src/maps/world/game-route.js');
const { createRoute } = await import('../src/nav/route.js');
const { composeQueries } = await import('../src/sim/world-query.js');
const { runwayEnds, nearbyRunways } = await import('../src/flight/fixedwing-autopilot.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');

function anchor(...ids) {
  return { id: 'world', ...worldAnchor(...ids.map(id => ({ ...sample(id), icao: id }))) };
}

function flight(map, spawn, { mission, ac = 'a350', destination } = {}) {
  const events = [], handlers = {};
  const view = { position: { x: spawn.x, z: spawn.z }, resets: 1, onGround: !spawn.airborne,
    on: (name, fn) => { handlers[name] = fn; } };
  const navRoute = createRoute();
  const world = { runways: map.runways, ...composeQueries({}, [], map.runways) };
  const choice = { map: 'world', spawnId: spawn.id, destination };
  const state = { view, def: { id: ac }, world, mission, navRoute, simHost: { kind: 'thread' }, spawn, choice };
  if (destination) startWorldRoute(navRoute, map.runways, spawn, destination, 'airliner', world, ac);
  const metrics = createLegMetrics({ state, map, send: (type, d) => events.push({ type, ...d }) });
  assert.ok(metrics, 'main flight recorder must accept the staged World fleet');
  return { metrics, events, state, view, navRoute, handlers };
}

{
  const map = anchor('KJFK');
  const runway = map.spawns.find(s => s.runwayEnd === '31L' && !s.final);
  const { metrics, events } = flight(map, runway);
  metrics.start();
  assert.deepEqual(events[0], { type: 'leg', lv: 1, leg: 1, st: 'start', mp: 'world', ac: 'a350',
    src: 'KJFK', sp: 'WORLD-KJFK-31L', real: 0, sim: 0, km: 0, rate: 1 });
}
{
  const map = anchor('KJFK', 'EGLL');
  const gate = map.spawns.find(s => s.gate);
  const { metrics, events, navRoute } = flight(map, gate, { destination: map.arrival.id });
  assert.equal(navRoute.approach.rw.airport, 'EGLL');
  metrics.start();
  assert.deepEqual([events[0].src, events[0].dst, events[0].sp], ['KJFK', 'EGLL', 'WORLD-GATE-KJFK']);
  const final = flight(map, map.spawns.find(s => s.final));
  final.metrics.start();
  assert.deepEqual([final.events[0].src, final.events[0].dst, final.events[0].sp],
    [undefined, 'KJFK', 'WORLD-FINAL-KJFK'], 'the menu disables the route on a practice final');
}
{
  const map = anchor('KJFK');
  const gate = flight(map, { x: 0, z: 0, gate: true });
  gate.metrics.start();
  assert.equal(gate.events[0].src, 'KJFK');
  const scenic = flight(map, map.spawns.find(s => s.airborne && !s.final));
  scenic.metrics.start();
  assert.deepEqual([scenic.events[0].src, scenic.events[0].dst, scenic.events[0].sp],
    [undefined, undefined, 'WORLD-CITY-KJFK']);
  const mission = { mission: { id: 'world-approach_1', start: { runway: 'KJFK 13R' }, destination: 'KJFK' } };
  const task = flight(map, { x: 0, z: 0 }, { mission });
  task.metrics.start();
  assert.deepEqual([task.events[0].src, task.events[0].dst, task.events[0].mid, task.events[0].sp],
    ['KJFK', 'KJFK', 'world-approach_1', undefined]);
}
{
  // No suitable runway: a dispatched overflight still has a selected destination.
  // A resumed flight has the selected pair, but main.js rebuilds choice without destination.
  for (const resume of [false, true]) {
    const map = anchor('KJFK', 'EGLL');
    for (const r of map.runways.airports[1].runways) r.width = 20;
    const { metrics, events, navRoute } = flight(map, map.spawns[0], { destination: resume ? undefined : 'EGLL' });
    assert.equal(navRoute.approach, null);
    metrics.start(resume);
    assert.deepEqual([events[0].st, events[0].src, events[0].dst], [resume ? 'resume' : 'start', 'KJFK', 'EGLL']);
  }
}
for (const edit of ['clear', 'direct', 'move', 'restart']) {
  const map = anchor('KJFK', 'EGLL');
  for (const r of map.runways.airports[1].runways) r.width = 20;
  const { metrics, events, navRoute } = flight(map, map.spawns[0], { destination: 'EGLL' });
  assert.ok(navRoute.hasActive && !navRoute.approach);
  metrics.start();
  navRoute.setDefaultAlt(11000);
  metrics.saved();
  assert.equal(events.at(-1).dst, 'EGLL');
  if (edit === 'clear') navRoute.clear();
  if (edit === 'direct') navRoute.directToPoint(400, 600);
  if (edit === 'move') assert.ok(navRoute.move(navRoute.user.at(-1).id, 400, 600));
  metrics.restart();
  const kept = edit === 'restart';
  assert.equal(events.at(-1).dst, kept ? 'EGLL' : undefined);
  assert.equal(events.at(-1).noDst, kept ? undefined : 1);
  navRoute.restart(0, 0, 0);
  metrics.start();
  assert.equal(events.at(-1).dst, kept ? 'EGLL' : undefined, 'restart follows the edited chart');
}
{
  // The selected fields can be installed before the sim's runway list.
  const map = { id: 'world', runways: { airports: [] },
    fields: [{ id: 'US-1234', icao: 'KJFK' }, { id: 'GB-0042', icao: 'EGLL' }] };
  const { metrics, events, state } = flight(map, { airport: 'US-1234', x: 0, z: 0 });
  state.choice.destination = 'GB-0042';
  metrics.start();
  assert.deepEqual([events[0].src, events[0].dst], ['KJFK', 'EGLL']);
  map.runways.airports.push({ icao: 'KJFK' }, { icao: 'EGLL' });
  map.runways.nearby = [{ icao: 'US-4321' }];
  metrics.seekFinal('US-4321');
  assert.equal(events.at(-1).dst, 'US-4321');
}
{
  const map = { id: 'world', runways: { airports: [] } };
  const { metrics, events, navRoute } = flight(map, { airport: 'LTFM', x: 0, z: 0 });
  navRoute.approach = { rw: { airport: 'LTAC' } };
  metrics.start();
  assert.deepEqual([events[0].src, events[0].dst], ['LTFM', 'LTAC']);
  map.runways.airports.push({ icao: 'LTFM' }, { icao: 'LTAC' }, { icao: 'LTBJ' });
  metrics.seekFinal('LTBJ');
  assert.equal(events.at(-1).dst, 'LTBJ');
}
for (const chart of [true, false]) {
  // The model can publish its directory after the recorder is attached. A
  // local identifier must wait for a match, even when the chart never changes.
  const map = { id: 'world', runways: { airports: [] } };
  const { metrics, events, navRoute, state } = flight(map, { airport: 'US-1234', x: 0, z: 0 });
  if (chart) navRoute.approach = { rw: { airport: 'GB-0042' } };
  else state.choice.destination = 'GB-0042';
  metrics.start();
  assert.ok(!('src' in events[0] || 'dst' in events[0]));
  map.runways.airports.push({ icao: 'US-1234' }, { icao: 'GB-0042' });
  metrics.saved();
  assert.deepEqual([events.at(-1).src, events.at(-1).dst], ['US-1234', 'GB-0042']);
  metrics.seekFinal('AU-1000');
  assert.equal(events.at(-1).dst, undefined);
  map.runways.nearby = [{ icao: 'AU-1000' }];
  metrics.saved();
  assert.equal(events.at(-1).dst, 'AU-1000');
  navRoute.setApproach(runwayEnds(anchor('KJFK').runways)[0], 'airliner');
  metrics.frame(.1, .1, false);
  navRoute.clear();
  map.runways.nearby = [{ icao: 'KJFK' }];
  metrics.pagehide(false);
  assert.equal(events.at(-1).dst, undefined, 'a late directory cannot revive a cancelled approach');
}
for (const bad of ['UNKNOWN', 'USER-1', 'AIR-GGB', 'WORLD', 'K--JFK', '-SFO', 'PRIVATE9', 'x@y', '12.34']) {
  const map = { id: 'world', runways: { airports: [] } };
  const { metrics, events, navRoute, state } = flight(map, { airport: bad, id: bad, x: 0, z: 0 });
  state.choice.destination = 'ABCD'; // an unverified request is not a flight-model airport
  navRoute.approach = { rw: { airport: bad } };
  metrics.start();
  metrics.seekFinal(bad);
  assert.ok(events.every(e => !('sp' in e || 'src' in e || 'dst' in e)));
}
console.log('PASS World starts, selected pair, resumed overflight, live airports and bounded codes');

function onStrip(r, along, offset = 0) {
  return { x: r.x + along * r.dx - offset * r.dz, z: r.z + along * r.dz + offset * r.dx };
}
function liftoff(f, r) {
  f.view.onGround = false;
  f.view.heading = r.course * 180 / Math.PI;
  // As in fixedwing.js the event comes half a second after leaving the ground.
  Object.assign(f.view.position, onStrip(r, r.length + 20));
  f.handlers.takeoff(onStrip(r, r.length - 20));
}
function touchdown(f, r, touchAndGo = false) {
  const { metrics, view, state, handlers } = f;
  const ends = runwayEnds(state.world.runways);
  Object.assign(view.position, onStrip(r, 415, 1.2));
  view.heading = r.course * 180 / Math.PI;
  view.onGround = true;
  state.landing = { awaitingResult: true };
  handlers.touchdown({ onRunway: true });
  metrics.frame(.1, .1, false);
  const card = scoreLanding({ ...view.position, heading: view.heading, track: view.heading, vs: -1.25 }, { ends });
  assert.equal(card.runway, r.name);
  if (touchAndGo) {
    liftoff(f, r);
    card.touchAndGo = true;
  }
  metrics.landing(card);
  metrics.frame(.1, .1, false);
  assert.notEqual(f.events.at(-1).st, 'end', 'rollout still pending');
  state.landing.awaitingResult = false;
  metrics.frame(.1, .1, false);
}

{
  const map = anchor('KJFK', 'EGLL');
  const f = flight(map, map.spawns.find(s => s.gate), { destination: 'EGLL' });
  const { metrics, events, navRoute, view } = f;
  const [from, reverse, to, otherEnd] = runwayEnds(map.runways);
  metrics.start();
  liftoff(f, reverse);
  metrics.frame(.1, .1, false);
  metrics.saved();
  assert.deepEqual([events.at(-1).src, events.at(-1).depRwy], ['KJFK', '31L']);
  view.altitude = 11000;
  navRoute.setApproach(otherEnd, 'airliner', { flight: view });
  metrics.frame(.1, .1, false);
  navRoute.setApproach(from, 'airliner', { flight: view });
  metrics.frame(.1, .1, false);
  metrics.saved();
  assert.deepEqual([events.at(-1).leg, events.at(-1).src, events.at(-1).dst], [1, 'KJFK', 'KJFK']);
  touchdown(f, to, true);
  metrics.saved();
  assert.deepEqual([events.at(-1).src, events.at(-1).dst, events.at(-1).depRwy], ['KJFK', 'KJFK', '31L']);
  touchdown(f, from);
  const end = events.at(-1);
  assert.deepEqual([end.leg, end.outcome, end.src, end.dst, end.depRwy, end.arrRwy], [1, 'landed', 'KJFK', 'KJFK', '31L', '13R']);
  assert.deepEqual([end.step, end.sinkCms, end.offsetDm, end.thresholdM], ['approach', 125, 12, 415]);
  metrics.arrival('route');
  navRoute.setApproach(to, 'airliner');
  metrics.frame(.1, .1, false);
  liftoff(f, from);
  touchdown(f, otherEnd);
  liftoff(f, otherEnd); // chart still contains the previous approach
  metrics.pagehide(false);
  assert.deepEqual(events.filter(e => e.st === 'end').map(e =>
    [e.leg, e.outcome, e.src, e.dst, e.depRwy, e.arrRwy, e.sp]), [
    [1, 'landed', 'KJFK', 'KJFK', '31L', '13R', 'WORLD-GATE-KJFK'],
    [2, 'landed', 'KJFK', 'EGLL', '13R', '27R', undefined],
    [3, 'quit', 'EGLL', undefined, '27R', undefined, undefined],
  ]);
}
console.log('PASS World actual runway ends, go-around, high diversion, return and next departures');

{
  const map = anchor('KJFK', 'EGLL');
  const f = flight(map, map.spawns[0], { destination: 'EGLL' });
  const { metrics, events, view, navRoute } = f;
  const [from] = runwayEnds(map.runways);
  metrics.start();
  liftoff(f, from);
  // The pilot selects a different runway through the assist layer, then cancels it.
  view.assist = { on: true, app: { rw: from } };
  metrics.frame(.1, .1, false);
  metrics.saved();
  assert.equal(events.at(-1).dst, 'KJFK');
  view.assist.app = null;
  metrics.frame(.1, .1, false);
  metrics.saved();
  assert.equal(events.at(-1).dst, 'EGLL');
  navRoute.clear();
  metrics.pagehide(false); // no next frame in which to observe the edit
  assert.deepEqual([events.at(-1).dst, events.at(-1).noDst, events.at(-1).outcome], [undefined, 1, 'quit']);
}
{
  const map = anchor('KJFK', 'EGLL');
  const f = flight(map, map.spawns[0], { destination: 'EGLL' });
  const { metrics, events, navRoute, view } = f;
  metrics.start();
  liftoff(f, runwayEnds(map.runways)[0]);
  const alternate = anchor('LFPG').runways.airports[0];
  alternate.runways[0].ends.forEach(e => { e.x += 20000; });
  nearbyRunways(map.runways, [alternate]);
  metrics.frame(1, 1, false);
  metrics.saved();
  assert.equal(events.at(-1).dst, 'EGLL', 'a streamed field is not a destination');
  const field = runwayEnds(map.runways).find(r => r.airport === 'LFPG');
  navRoute.setApproach(field, 'airliner');
  metrics.frame(.1, .1, false);
  metrics.saved();
  assert.equal(events.at(-1).dst, 'LFPG');
  navRoute.setApproach(runwayEnds(map.runways)[2], 'airliner');
  metrics.frame(.1, .1, false);
  touchdown(f, field);
  assert.deepEqual([events.at(-1).dst, events.at(-1).arrRwy], ['LFPG', '08L']);
  nearbyRunways(map.runways, []);
  navRoute.clear();
  view.onGround = false;
  f.handlers.takeoff({});
  metrics.pagehide(false);
  assert.deepEqual([events.at(-1).src, events.at(-1).dst], ['LFPG', undefined], 'previously verified arrival survives unmount');
}
{
  const map = anchor('KJFK', 'EGLL');
  const f = flight(map, map.spawns[0], { destination: 'EGLL' });
  f.metrics.start();
  liftoff(f, runwayEnds(map.runways)[0]);
  f.view.onGround = true;
  f.handlers.touchdown({ onRunway: false });
  f.metrics.landing({ onRunway: false, runway: 'EGLL 09L', cl: 0, fpm: 0, tdz: 0 });
  f.metrics.frame(.1, .1, false);
  const end = f.events.at(-1);
  assert.deepEqual([end.outcome, end.dst, end.noDst, end.arrRwy, end.sinkCms], ['landed', undefined, 1, undefined, undefined]);
  assert.ok(!f.events.some(e => e.st === 'arrival'));
}
console.log('PASS World assisted selection, chart clear, streamed alternate and off-runway stop');

for (const invalid of [{ fpm: NaN }, { fpm: 6000 }, { cl: null }, { tdz: -5 }, { tdz: 10001 }]) {
  const map = anchor('KJFK');
  const f = flight(map, map.spawns.find(s => s.final));
  f.metrics.start();
  f.view.onGround = true;
  f.metrics.landing({ onRunway: true, runway: 'KJFK 31L', cl: 1, fpm: 10, tdz: 200, ...invalid });
  f.metrics.frame(.1, .1, false);
  const end = f.events.at(-1);
  assert.equal(end.outcome, 'landed');
  assert.ok(!('sinkCms' in end || 'offsetDm' in end || 'thresholdM' in end));
}

{
  const map = anchor('KJFK', 'EGLL');
  const f = flight(map, map.spawns.find(s => s.gate), { destination: 'EGLL' });
  const { metrics, state, events } = f;
  const trip = { phase: 'connect' };
  state.groundOps = { active: trip };
  metrics.service(trip.phase); // main.js calls beginGate() before start()
  assert.equal(events.length, 0);
  metrics.start();
  assert.deepEqual(events.map(e => [e.st, e.step]), [['start', undefined], ['service', 'connect']]);
  const service = step => {
    trip.phase = step;
    metrics.service(step);
    metrics.service(step);
  };
  service('connect');
  service('starting');
  service('ready');
  trip.atc = { phase: 'ready', stage: 'reply', cleared: false, instruction: 'not a signal' };
  metrics.frame(1, 1, false);
  assert.equal(events.at(-1).step, 'ready');
  trip.atc.cleared = true;
  for (let i = 0; i < 4; i++) metrics.frame(1, 1, false);
  service('done');
  state.groundOps.active = null;
  const [from,, to] = runwayEnds(map.runways);
  liftoff(f, from);
  touchdown(f, to);
  metrics.arrival('gate');
  const arrival = ['taxi', 'brakeIn', 'vacate', 'taxiIn', 'cross', 'taxiIn', 'inbound', 'taxiIn', 'parked'];
  for (const step of arrival) { service(step); metrics.frame(1, 1, false); }
  service('not_a_phase');
  const steps = events.filter(e => e.st === 'service');
  assert.deepEqual(steps.map(e => e.step), ['connect', 'starting', 'ready', 'cleared_takeoff', 'done', ...arrival]);
  assert.ok(steps.slice(-arrival.length).every(e => e.leg === 1 && e.real === 5 && e.sim === 5 && e.dst === 'EGLL'));
  assert.ok(!JSON.stringify(events).includes('not a signal'));
}
console.log('PASS World gate before start, tower readback once and arrival taxi to park');
