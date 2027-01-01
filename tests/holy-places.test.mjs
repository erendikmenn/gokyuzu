// Flares and display smoke rest within 3 km of the holy places of the World map (src/maps/world/holy-places.js, src/app/main.js),
// and the player is told. Run: node tests/holy-places.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { holyPlaces } from '../src/maps/world/holy-places.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { createFlareLogic } from '../src/app/flares.js';

// ---- where: whatever airport the flight's grid belongs to
const sacred = landmarkSites.filter((s) => s.sacred); assert.equal(sacred.length, 8);
for (const from of [{ lat: 21.6796, lon: 39.1565 }, { lat: 24.5534, lon: 39.7051 }, { lat: 41.2753, lon: 28.7519 }, { lat: -36.85, lon: 174.79 }]) {
  const utm = freeGrid(from), near = holyPlaces(utm), at = (lat, lon) => { const [x, n] = utm.fwd(lon, lat); return near(x, -n); };
  assert.equal(at(from.lat, from.lon), false, 'not at the airport');
  for (const s of sacred) {
    const km = 1 / 111.195, east = km / Math.cos(s.lat * Math.PI / 180);
    assert.equal(at(s.lat, s.lon), true, s.id);
    for (const [n, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      assert.equal(at(s.lat + 2.9 * n * km, s.lon + 2.9 * e * east), true, `2.9 km from ${s.id}`);
      // Mecca and Bangkok have two of them close together: leave out the points near the other one.
      const far = (o) => Math.hypot((o.lat - s.lat) / km - 3.1 * n, (o.lon - s.lon) / east - 3.1 * e) > 3.05;
      if (sacred.every((o) => o === s || far(o))) assert.equal(at(s.lat + 3.1 * n * km, s.lon + 3.1 * e * east), false, `3.1 km from ${s.id}`);
    }
  }
  assert.equal(at(24.4283, 54.4581), true, 'Al Bateen, the airport beside the Sheikh Zayed Mosque: a flight may begin inside');
  for (const [lat, lon] of [[21.5433, 39.1728], [25.2048, 55.2708], [41.0055, 28.9769], [0, 180], [89.9, 0]]) assert.equal(at(lat, lon), false);
}

// ---- what the flight does with it: these pieces of main.js, as they stand there
const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const cut = (from, to) => { const i = main.indexOf(from), j = main.indexOf(to, i); assert.ok(i >= 0 && j > i, `main.js: ${from}`); return main.slice(i, j); };
const said = [], shot = []; let near = false, asked = 0;
const world = { module: { holy: (x, z) => { assert.deepEqual([x, z], [5, 7]); asked++; return near; } } };
const S = { state: { readyAt: 1, smoke: { on: -1, colors: ['white', 'red'], emitters: [], hinted: true }, flares: { logic: createFlareLogic({ mode: 'unlimited' }), points: [], lit: true, hinted: true } }, input: { state: { flare: false }, touch: {}, setAirborne() {}, flareTaken() {} } };
const flight = new Function('S', 'activeMap', 'hud', 'flareFx', '$t', `
  const { state, input } = S, audio = { play() {} }, touchUI = { setSmoke() {}, setFlareState() {} }, flightStats = { flare() {}, smoke() {} }, SMOKE_NAMES = {}, SMOKE_COLORS = {}, aerialParams = {}, keyHintDue = () => true;
  const flareVel = { set() {} }, mmss = String, smokeSys = { update() {} }, smokeP = {}, rig = { object: { updateWorldMatrix() {} } }; let flareT = 0, smokeLit = true, smokeT = 0;
  ${cut('let holy = false', '// ---- display smoke')}
  ${cut('function cycleSmoke()', 'const SMOKE_NAMES')}
  ${cut('function updateSmoke(', '// ---- display flares (')}
  ${cut('function updateFlares(', '// display liveries (')}
  return { cycleSmoke, restart() { holyWait = 0; }, step(dt) { const fv = { position: { x: 5, z: 7 } }; checkHoly(fv, dt); updateSmoke(rig, fv, dt); updateFlares(rig, fv, dt); } };`)(
  S, () => world, { showMessage: (t) => said.push(t), setFlares() {} }, { salvo: () => shot.push(1), update() {} }, Object.assign((t) => (Array.isArray(t) ? t.join('…') : t), {}));
const HOLY = /^Kutsal yerlerin yakınında/, fly = (s) => { for (let t = 0; t < s; t += 0.05) flight.step(0.05); }, press = (on) => { S.input.state.flare = on; };

fly(1); press(true); fly(0.2); press(false); assert.equal(shot.length, 1, 'elsewhere a press is a salvo'); flight.cycleSmoke(); assert.equal(S.state.smoke.on, 0); assert.doesNotMatch(said.join(), HOLY);
said.length = 0; near = true; fly(1);
assert.equal(S.state.smoke.on, -1, 'smoke goes out on the way in'); assert.equal(said.filter((t) => HOLY.test(t)).length, 1, 'and says so once');
said.length = 0; flight.cycleSmoke(); assert.equal(S.state.smoke.on, -1); assert.match(said[0], HOLY);
said.length = 0; press(true); fly(3); assert.equal(shot.length, 1, 'no flare, however long the key is held'); assert.deepEqual(said.map((t) => HOLY.test(t)), [true], 'told once a press');
near = false; fly(3); assert.equal(shot.length, 1, 'a key held on the way out fires nothing'); press(false); fly(0.1); press(true); fly(0.1); press(false); assert.equal(shot.length, 2, 'the next press does');
flight.cycleSmoke(); assert.equal(S.state.smoke.on, 0);
flight.cycleSmoke(); flight.cycleSmoke(); assert.equal(S.state.smoke.on, -1);
asked = 0; fly(5); assert.ok(asked <= 11, 'asked twice a second, not every frame');
said.length = 0; press(true); fly(0.1); near = true; fly(2); assert.equal(shot.length, 3); assert.deepEqual(said.map((t) => HOLY.test(t)), [true], 'told once too when the key was held on the way in'); near = false; press(false); fly(1);
delete world.module.holy; fly(1); press(true); fly(0.1); press(false); assert.equal(shot.length, 4, 'a map without holy places');

// a flight that begins inside: the two hints wait, then come one after the other; an aircraft with flares alone is asked too
world.module.holy = () => near; near = true; fly(1); said.length = 0;
Object.assign(S.state.smoke, { hinted: false }); Object.assign(S.state.flares, { hinted: false, hintWait: 3 }); fly(10); assert.deepEqual(said, []);
near = false; fly(1); assert.equal(said.length, 1); assert.match(said[0], /gösteri dumanı$/); fly(3); assert.equal(said.length, 2); assert.match(said[1], /ısı fişeği/);
S.state.smoke = null; near = true; fly(1); press(true); fly(1); press(false); assert.equal(shot.length, 4); assert.match(said[2], HOLY);
near = false; flight.restart(); flight.step(0); near = true; flight.step(0); fly(0.1); press(true); fly(0.1); press(false); assert.equal(shot.length, 4, 'a resumed flight is put inside while it is held');

// the loop asks before either is drawn, a restart asks at once, and the World map answers
const loop = main.indexOf('    checkHoly(fv, effectDt);'); assert.ok(loop > 0 && loop < main.indexOf('    updateSmoke(rig, fv, effectDt);') && loop < main.indexOf('    updateFlares(rig, fv, effectDt);'));
assert.match(cut('function resetFlight()', '\n}\n'), /holyWait = 0;/);
assert.match(cut('function checkDisplayTip(', '\n}\n'), /fv\.crashed \|\| holy \|\|/, 'the display card waits too');
assert.match(readFileSync(new URL('../src/maps/world/game-map.js', import.meta.url), 'utf8'), /module: \{ utm, holy: holyPlaces\(utm\),/);
console.log('PASS flares and display smoke rest within 3 km of the holy places');
