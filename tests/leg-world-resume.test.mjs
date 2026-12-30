// Real map selection and checkpoint round trip with an in-memory catalogue and store.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import { gameDirectory } from './world-game-directory.mjs';

globalThis.irtifaStageGame = true;
const { store } = setupPage({ search: '?map=world&telemetry=0' });
document.baseURI = location.href;
const directory = gameDirectory();
globalThis.fetch = (url, options) => directory.respond(new URL(url).pathname, options.headers?.Range);
globalThis.setInterval = () => 1;
globalThis.clearInterval = () => {};
const { loadMap, useMap } = await import('../src/maps/index.js');
const { map } = await loadMap('world');
useMap('world');
const { createInThreadHost } = await import('../src/sim/host.js');
const { createFixedWingModel } = await import('./fdm.mjs');
const { clearPlaces } = await import('../src/world-sf/cloud-field.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { default: spec } = await import('../src/aircraft/a350/spec.js');
const { createRoute } = await import('../src/nav/route.js');
const { restoreCheckpoint,validCheckpoint } = await import('../src/flight/long-haul-save.js');
const { openCruiseStore, createRecorder, SAVE_KEY } = await import('../src/flight/long-haul-store.js');
const { createLegMetrics } = await import('../src/core/leg-metrics.js');

function page(saved) {
  const spawn = map.spawns.find(s => s.id === (saved?.spawn || map.defaultSpawns[spec.id]));
  const world = { runways: map.runways, region: map.region, getGroundHeight: () => 0,
    getObstacleHeight: () => -Infinity, isWater: () => false, hitTest: () => null };
  const simHost = createInThreadHost({ world });
  const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  const navRoute = createRoute();
  view.setRoute(navRoute);
  const input = { state: { throttle: 0, pitch: 0, roll: 0, yaw: 0, brake: 0 }, setThrottle(t) { this.state.throttle = t; } };
  const choice = { map: map.id, aircraftId: spec.id, spawnId: spawn.id };
  const state = { world, simHost, view, navRoute, input, spawn, choice, readyAt: 1, paused: !!saved, def: { id: spec.id, spec } };
  if (saved) {
    view.reset(spawn, world);
    assert.ok(restoreCheckpoint(state, saved, () => assert.fail('checkpoint rollback')));
  } else {
    if (map.arrival) {
      choice.destination = map.arrival.id;
      map.module.startRoute(navRoute, map.runways, spawn, choice.destination, spec.category, world, spec.id);
    }
    view.reset({ x: 279900, z: 0, altitude: 10668, heading: Math.PI / 2, speed: 238 }, world);
    input.setThrottle(view.throttle);
  }
  const events = [];
  const metrics = createLegMetrics({ state, map, send: (type, data) => events.push({ type, ...data }) });
  const recorder = createRecorder(state, openCruiseStore(), !!saved);
  metrics.start(!!saved);
  function advance(seconds) {
    assert.ok(!state.paused);
    for (let i = 0; i < seconds * 60; i++) {
      simHost.step(1 / 60, input.state);
      simHost.frame();
      map.utm.follow?.(view.position);
      metrics.frame(1 / 60, 1 / 60, false);
    }
  }
  return { events, metrics, state, recorder, advance };
}

for (const codes of [['LTFM'], ['LTFM', 'KJFK'], ['RJTT', 'YSSY']]) {
  // First load the default single field, then choose two long routes.
  const pair = codes.length === 2;
  if (pair) await map.selectAirport(...codes);
  assert.deepEqual(map.fields.map(f => f.id), codes);
  const first = page();
  if(codes[1]==='KJFK'){
    const keepClear=clearPlaces(map.runways.airports);
    assert.ok(keepClear.some(p=>Math.max(Math.abs(p.x),Math.abs(p.z))>3e6));
    first.state.view.setWeather({windFromDeg:280,windKt:12,clouds:{kind:'parcali',seed:52,keepClear}});
  }
  first.advance(4);
  first.state.paused = true;
  assert.equal(first.recorder.save(), 'saved');
  first.metrics.saved();
  first.recorder.flush();
  first.metrics.pagehide(false);
  const saved = openCruiseStore().latest;
  assert.deepEqual(saved.worldFields, codes);
  assert.equal(!!saved.worldFrame, !pair);
  assert.equal(!!saved.route.approach, pair);
  assert.deepEqual(first.events.map(e => e.st), ['start', 'save', 'end']);
  assert.equal(first.events.at(-1).km, 1);
  assert.ok(!/metrics|telemetry|"real"|"km"|"leg"|"sid"/.test(store.get(SAVE_KEY)));

  await map.selectAirport('EGLL', 'KJFK');
  await map.selectAirport(...saved.worldFields);
  const next = page(saved);
  if(codes[1]==='KJFK'){
    const cloud=saved.weather.clouds;
    assert.ok(cloud.keepClear.length>=2);
    assert.deepEqual(next.state.simHost.model.weatherConfig.clouds,cloud);
    for(const x of [20.2e6+1,NaN,Infinity]){
      const weather={...saved.weather,clouds:{...cloud,keepClear:[{...cloud.keepClear[0],x}]}};
      assert.equal(validCheckpoint({...saved,weather}),false);
    }
  }
  assert.equal(next.state.view.position.x, saved.x);
  assert.equal(next.state.navRoute.approach?.name || null, saved.route.approach);
  for (let i = 0; i < 70; i++) next.metrics.frame(1, .1, false); // paused restore prompt
  next.state.paused = false;
  next.advance(5);
  next.metrics.pagehide(false);
  next.recorder.end();
  assert.deepEqual(next.events.map(e => [e.st, e.leg, e.rate, e.real, e.sim, e.km]),
    [['resume', 1, 1, 0, 0, 0], ['end', 1, 1, 5, 5, 1.2]]);
  for (const e of [...first.events, ...next.events]) {
    assert.deepEqual([e.src, e.dst], [codes[0], codes[1]]);
    assert.ok(!('s' in e || 't' in e || 'n' in e || 'revision' in e || 'worldFrame' in e));
  }
  assert.ok(!store.has(SAVE_KEY));
}
console.log('PASS World free-grid and dispatched saves, paused restore, 1× continuation with fresh counters');

{
  // A later return from YSSY and an airborne turn back to RJTT can have the
  // same saved menu pair, original spawn and current approach. The checkpoint
  // has no last-takeoff airport. Only the live page knows a return's origin.
  await map.selectAirport('RJTT', 'YSSY');
  const trip = page();
  trip.advance(4);
  const { navRoute, view } = trip.state;
  const rw = runwayEnds(map.runways).find(r => r.airport === 'RJTT');
  navRoute.setApproach(rw, 'airliner', { flight: view });
  trip.state.paused = true;
  assert.equal(trip.recorder.save(), 'saved');
  trip.metrics.saved();
  const airborne = trip.events.at(-1);
  assert.deepEqual([airborne.src, airborne.dst], ['RJTT', 'RJTT']);
  const saved = openCruiseStore().latest;
  assert.deepEqual(saved.worldFields, ['RJTT', 'YSSY']);
  assert.equal(saved.spawn, trip.state.spawn.id);
  assert.equal(saved.route.approach, rw.name);
  trip.metrics.pagehide(false);
  await map.selectAirport(...saved.worldFields);
  const resumed = page(saved);
  resumed.state.paused = false;
  resumed.advance(5);
  resumed.metrics.pagehide(false);
  assert.deepEqual(resumed.events.map(e => [e.st, e.src, e.dst, e.km]),
    [['resume', undefined, 'RJTT', 0], ['end', undefined, 'RJTT', 1.2]]);
  resumed.recorder.end();
  assert.ok(!store.has(SAVE_KEY));
}
console.log('PASS World in-page return and restored return without a guessed departure');
