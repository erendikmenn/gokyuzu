// Free-flight save and resume through the real World selection, FDM and
// long-haul store. node tests/world-route-save.test.mjs (also GK_FDM=wasm)
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import { gameDirectory } from './world-game-directory.mjs';

const oldKey = 'gokyuzu.world-route';
const { store } = setupPage({ search: '?map=world&from=LTFM&to=KJFK&telemetry=0', store: { [oldKey]: 'untouched' } });
document.baseURI = location.href;
globalThis.irtifaStageGame = true;
const directory = gameDirectory();
globalThis.fetch = (url, options) => directory.respond(new URL(url).pathname, options.headers?.Range);
const { loadMap, useMap } = await import('../src/maps/index.js');
const { map } = await loadMap('world');
useMap('world');
const { createFixedWingModel, FDM } = await import('./fdm.mjs');
const { default: spec } = await import('../src/aircraft/a350/spec.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { createRoute } = await import('../src/nav/route.js');
const { checkpoint, restoreCheckpoint, onMap, validCheckpoint } = await import('../src/flight/long-haul-save.js');
const { openCruiseStore, createRecorder, offerCheckpoint, SAVE_KEY } = await import('../src/flight/long-haul-store.js');
const { createCruise } = await import('../src/flight/long-haul.js');

function flight() {
  const world = { region: map.region, runways: map.runways, getGroundHeight: () => 0,
    getObstacleHeight: () => -Infinity, isWater: () => false, hitTest: () => null };
  const simHost = createInThreadHost({ world });
  const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  const navRoute = createRoute();
  view.setRoute(navRoute);
  view.reset({ x: 140000, z: -12000, altitude: 10668, heading: Math.PI / 2, speed: 238 }, world);
  const input = { state: { throttle: view.throttle }, setThrottle(t) { this.state.throttle = t; } };
  return { world, simHost, view, navRoute, input, readyAt: 1, paused: true, def: { spec, id: spec.id },
    choice: { map: map.id, spawnId: map.spawns[0].id } };
}
const advance = state => {
  for (let i = 0; i < 20; i++) state.simHost.step(1 / 60, state.input.state);
  state.simHost.frame();
};
const timers = new Set();
globalThis.setInterval = (fn, ms) => { assert.equal(ms, 30000); timers.add(fn); return fn; };
globalThis.clearInterval = fn => timers.delete(fn);
const tick = () => { for (const fn of timers) fn(); };
const raw = () => store.get(SAVE_KEY);
const source = flight();
source.navRoute.add(160000, -12000, { alt: 10668 });
source.navRoute.add(210000, -13000);
Object.assign(source.input.state, { roll: .1, pitch: .06 });
advance(source);
const recorder = createRecorder(source, openCruiseStore());
assert.equal(recorder.flush(), undefined);
assert.equal(recorder.save(), 'saved');
const first = raw(), stale = openCruiseStore();
assert.ok(first.length < 2048);
assert.doesNotMatch(first, /runways|geometry|John F Kennedy|İstanbul|session|rate/);
assert.deepEqual(stale.latest.worldFields, ['LTFM', 'KJFK']);
assert.equal(stale.latest.ap, null);
assert.ok(offerCheckpoint(new URLSearchParams('map=world'), stale.latest));
for (const q of ['map=sf', 'mission=abc', 'aircraft=f16', 'sim=worker'])
  assert.ok(!offerCheckpoint(new URLSearchParams(q), stale.latest));
assert.equal(createRecorder(flight(), openCruiseStore()).save(), 'occupied');
assert.equal(raw(), first);
assert.equal(timers.size, 1);

// A hidden or paused tab must not let the wall clock advance the record.
advance(source);
tick();
assert.equal(raw(), first);
document.hidden = true;
source.paused = false;
tick();
assert.equal(raw(), first);
assert.equal(recorder.flush(), 'saved');
const flushed = raw();
assert.notEqual(flushed, first);
tick();
assert.equal(raw(), flushed);
document.hidden = false;
advance(source);
tick();
assert.notEqual(raw(), flushed);
assert.equal(stale.write(stale.latest), false);
assert.equal(stale.clear(), false);
const latest = raw(), saved = openCruiseStore().latest;
assert.deepEqual(openCruiseStore().backup, JSON.parse(flushed));
console.log('PASS  opt-in recording, compact field ids, protected links, stale tab, pause, hide and flush');

// Replay the selection step from main.js before restoring the paused pose.
await map.selectAirport('RJTT', 'YSSY');
assert.ok(!onMap(saved, map));
await map.selectAirport(...saved.worldFields);
const resumed = flight();
assert.ok(onMap(saved, map));
assert.ok(restoreCheckpoint(resumed, saved, () => assert.fail('rollback')));
assert.ok(resumed.paused);
assert.equal(createCruise(resumed, () => {}).clock.rate, 1);
const { view } = resumed;
assert.deepEqual(view.position.toArray(), [saved.x, saved.y, saved.z]);
assert.deepEqual([...view.quaternion.toArray(), ...view.velocity.toArray(), ...view.angularVelocity.toArray()], saved.motion);
assert.equal(view.autopilot.on, false);
assert.deepEqual(checkpoint(resumed).route, saved.route);
assert.ok(view.engageNav());
advance(resumed);
const direct = checkpoint(resumed);
assert.ok(direct.ap.lnav);
const next = flight();
assert.ok(restoreCheckpoint(next, direct, () => assert.fail('navigation rollback')));
assert.ok(next.view.autopilot.lnav);
assert.deepEqual(checkpoint(next).route, direct.route);
assert.equal(raw(), latest);
console.log('PASS ', FDM, 'World field re-selection, paused manual and NAV restore beyond the initial chart');

for (const worldFields of [[], ['X', 'Y', 'Z'], ['bad text'], [null], ['A', 'X--Y']])
  assert.equal(validCheckpoint({ ...saved, worldFields }), false);
for (const change of [{ v: 2 }, { route: {} }, { spawn: 'constructor' }, { map: 'sf' }, { motion: [] }])
  assert.equal(validCheckpoint({ ...saved, ...change }), false);
store.set(SAVE_KEY, '{');
assert.ok(openCruiseStore().recovered);
assert.deepEqual(openCruiseStore().latest, JSON.parse(flushed));
store.delete(SAVE_KEY + '.previous');
for (const bad of ['{', 'null', 'x'.repeat(160001), JSON.stringify({ ...saved, v: 2 })]) {
  store.set(SAVE_KEY, bad);
  assert.equal(openCruiseStore().latest, null);
  assert.equal(raw(), bad);
}
store.set(SAVE_KEY, latest);
const { getItem, setItem } = localStorage;
localStorage.setItem = () => { throw Error('quota'); };
assert.equal(recorder.save(), 'storage');
assert.equal(raw(), latest);
localStorage.setItem = setItem;
localStorage.getItem = () => { throw Error('denied'); };
assert.equal(openCruiseStore().latest, null);
assert.equal(recorder.save(), 'storage');
localStorage.getItem = getItem;
assert.equal(recorder.save(), 'saved');
source.view.reset({ x: 0, z: 0, heading: 0, altitude: 900, speed: 140 }, source.world);
assert.equal(recorder.flush(), 'ended');
assert.equal(timers.size, 0);
assert.equal(openCruiseStore().latest, null);
assert.equal(store.get(oldKey), 'untouched');
console.log('PASS  bad fields and saves, backup recovery, quota, denied storage, retry and restart cleanup');

// Simulate a free departure on the same host, with a checkpoint just
// before moving the map origin and a schema-valid but unflyable one after.
const { freeGrid } = await import('../src/maps/world/free-grid.js');
const { restoreCruise } = await import('../src/flight/long-haul-save.js');
const grid = freeGrid({lat:49.00896,lon:2.554117});
map.module = { ...map.module, utm:grid };
const early = { ...JSON.parse(first), worldFields:['LFPG'] };
Object.assign(early,grid.inv(early.x,-early.z));
grid.follow({x:8000,z:300000});
const late = { ...early, t:early.t+60000, worldFrame:grid.frame, ...grid.inv(early.x,-early.z) };
const rejected = { ...late, mass:late.fuel+1000 };
assert.ok(validCheckpoint(rejected));
for (const older of [null,early,late]) {
  store.set(SAVE_KEY, JSON.stringify(rejected));
  if (older) store.set(SAVE_KEY+'.previous',JSON.stringify(older));
  else store.delete(SAVE_KEY+'.previous');
  const slots = openCruiseStore();
  assert.ok(onMap(slots.latest,map));  // opening terrain pass
  const state = flight();
  let resetCount = 0, groundCount = 0;
  state.world.terrain = { resetOrigin:grid.resetOrigin };
  state.world.getGroundHeight = () => {
    groundCount++;
    assert.deepEqual(grid.frame,older?.worldFrame || null);
    return 0;
  };
  const note = await restoreCruise(state,slots,slots.latest,()=>{
    resetCount++;
    assert.equal(grid.frame,null);
  });
  assert.equal(note,older?'rollback':'invalid');
  assert.equal(resetCount,older?0:1);
  assert.ok(!older || groundCount>0);
  assert.deepEqual(grid.frame,older?.worldFrame || null);
  assert.equal(raw(),JSON.stringify(rejected));
  if (older) {
    assert.equal(state.view.position.x,older.x);
    assert.equal(state.view.position.z,older.z);
    assert.ok(slots.write(older));
    assert.equal(store.get(SAVE_KEY+'.previous'),JSON.stringify(older));
  }
}
console.log('PASS  rejected World frames preserve both save slots and cannot move the fallback spawn or previous grid');

// Slow World relief is allowed to finish during restore. Never send a
// position to physics on unknown terrain or use a stale tab's checkpoint.
for (const scenario of ['warm','slow','backup','missing','stale','tooLow']) {
  const primary = scenario==='backup' ? rejected : late;
  const backup = scenario==='backup' ? early : null;
  store.set(SAVE_KEY,JSON.stringify(primary));
  if (backup) store.set(SAVE_KEY+'.previous',JSON.stringify(backup));
  else store.delete(SAVE_KEY+'.previous');
  const slots=openCruiseStore(),state=flight();
  assert.ok(onMap(slots.latest,map));
  let level=scenario==='warm'?2:-1,prepares=0,resets=0;
  const start=performance.now();
  state.world.terrain={
    resetOrigin:grid.resetOrigin,levelAt:()=>level,
    async warmStart(p) {
      prepares++;
      assert.ok(p.airborne && p.resumeUntil>start && p.resumeUntil<=performance.now()+8000);
      assert.deepEqual([p.x,p.y,p.z],[early.x,early.y,early.z]);
      assert.deepEqual(grid.frame,backup?null:late.worldFrame);
      assert.ok(!state.longHaulUsed);
      await Promise.resolve();
      if(scenario==='stale')store.set(SAVE_KEY,JSON.stringify(early));
      if(scenario!=='missing')level=0;
    },
  };
  state.world.getGroundHeight=()=>scenario==='tooLow'?early.y-120:0;
  const note=await restoreCruise(state,slots,slots.latest,()=>{resets++;});
  const outcome=scenario==='backup'?'rollback':['warm','slow'].includes(scenario)?'saved':'invalid';
  assert.equal(note,outcome,scenario);
  assert.equal(resets,Number(outcome==='invalid'));
  assert.equal(!!state.longHaulUsed,outcome!=='invalid');
  assert.equal(prepares,Number(scenario!=='warm'));
  assert.equal(raw(),JSON.stringify(scenario==='stale'?early:primary));
}
console.log('PASS  pending World relief, old-grid backup, missing terrain, stale tab and physical clearance');
