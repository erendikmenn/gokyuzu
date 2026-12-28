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
