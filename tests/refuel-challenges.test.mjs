// The tanker and the free-flight challenges (src/missions/ff-runtime.js, with the real tracker): challenges that start by themselves
// do not keep the tanker away, and nothing flown by the virtual pilot counts for them.
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';

const ANY = "const any = new Proxy(function () {}, { get: (t, k) => (k === 'then' || typeof k === 'symbol' ? undefined : any), apply: () => any });";
const STUBS = {
  '/src/ui/challenges-panel.js': `${ANY} export function createChallengesPanel() { const p = { isOpen: false }; return new Proxy(p, { get: (t, k) => (k in t ? t[k] : any) }); }`,
  '/src/ui/share.js': "export async function prepareMission() { return null; } export async function prepareLanding() { return null; } export function missionLink() { return ''; } export function streakTag() { return ''; }",
  '/src/retention/lb.js': 'export function submitQuiet() { return Promise.resolve(null); } export async function boardTop() { return null; }',
};
nodeModule.registerHooks({ load(url, c, next) { for (const [e, source] of Object.entries(STUBS)) if (url.endsWith(e)) return { format: 'module', source, shortCircuit: true }; return next(url, c); } });
globalThis.location = { search: '?telemetry=0', pathname: '/', hostname: 'localhost', origin: 'http://localhost', href: 'http://localhost/' };
globalThis.addEventListener ??= () => {};

const { game, runways } = await import('./refuel-game.mjs');
const { createFreeFlightChallenges } = await import('../src/missions/ff-runtime.js');
const { loadChallengeSet, loadChallengeProgress } = await import('../src/missions/challenges.js');
const { useRunways } = await import('../src/missions/ist/catalog.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { scoreLanding } = await import('../src/missions/landing-score.js');
const { DEG, FPM } = await import('../src/missions/util.js');
useRunways(runways);
const set = await loadChallengeSet('ist', runways), end = runwayEnds(runways).find((r) => r.landing !== false && r.length > 2000);

async function scene(altitude) {
  const g = await game({ altitude, fuel: 0.6 }), landed = [];
  const landing = { onResult: (cb) => landed.push(cb), reset() {}, setProfile() {}, debug: () => ({ pending: null }) };
  const ffc = g.state.ffc = createFreeFlightChallenges({ state: g.state, scene: { add() {}, remove() {} }, camera: null, hud: { showMessage() {} }, landing, set, aircraft: 'f16', canToggle: () => true });
  const by = ffc.tracker.byId, still = { px: 0, py: 0, pz: 0, x: 0, y: 0, z: 0, agl: 0, ias: 0, vs: 0, hdg: 0, pitch: 0, roll: 0, dt: 1 / 60, first: false, onGround: true };
  return Object.assign(g, { ffc, climb: by['ist-tirmanis'], series: by['ist-land-series'],
    takeOff() { const on = g.world.isOnRunway; g.world.isOnRunway = () => true; g.climb.update({ ...still, t: -20, gs: 0 }); g.climb.update({ ...still, t: -15, gs: 5 }); g.world.isOnRunway = on; assert.equal(g.climb.status, 'run', 'the climb runs since the take-off roll'); },
    land() {
      const td = { x: end.x + end.dx * 380, z: end.z + end.dz * 380, heading: end.course / DEG, track: end.course / DEG, vs: -120 / FPM, roll: 0, pitch: 8, gs: 72, onRunway: true };
      const card = scoreLanding(td, { category: 'fighter', ends: runwayEnds(runways) });
      for (const f of landed) f(card, td);
    } });
}

{ // ---- called during the climb of the take-off, just below its 10,000 ft: the virtual pilot flies through them, no points
  const g = await scene(2950); g.takeOff(); g.fly(1);
  assert.ok(await g.call(), `the climb keeps the tanker away: ${g.said.at(-1)}`);
  g.fly(120, () => g.view.position.y > 3060); assert.ok(g.view.position.y > 3060, `${g.view.position.y} m`);
  g.refuel.toggle(); g.fly(2);
  assert.ok(!g.refuel.trip && !g.state.refuelUsed);
  assert.equal(g.climb.status, 'idle'); assert.equal(loadChallengeProgress('ist')['ist-tirmanis'], undefined, 'no score for a climb he did not fly');
}
{ // ---- one good landing so far: the series waits and goes on after the refuelled flight
  const g = await scene(3000); g.land();
  assert.equal(g.series.status, 'run'); assert.equal(g.series.count, 1);
  assert.ok(await g.call(), `the landing series keeps the tanker away: ${g.said.at(-1)}`);
  g.fly(2); g.refuel.toggle(); g.fly(1);
  assert.equal(g.series.count, 1); g.land(); assert.equal(g.series.count, 2);
}
for (const what of ['followed', 'emergency']) { // ---- what he chose himself still comes first
  const g = await scene(3000);
  g.fly(0.1);
  if (what === 'followed') { g.ffc.track?.('ist-tirmanis'); if (!g.ffc.tracked) Object.defineProperty(g.ffc, 'tracked', { value: 'ist-tirmanis' }); }
  else { const e = g.ffc.entries.find((x) => x.def.kind === 'emergency'); assert.ok(e, 'İstanbul has an emergency'); e.status = 'run'; }
  assert.equal(await g.call(), false, what); assert.match(g.said.at(-1), /takip ettiğin görevi/);
}
console.log('refuel-challenges ok');
process.exit(0);
