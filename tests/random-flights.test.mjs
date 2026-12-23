// Random flights (seeded): every aircraft with random sticks, levers, keys, failures, weather, frame lengths, routes and assisted
// flight, over flat ground, hills with water and open sea. Whatever the player does, every number the game shows stays a number,
// the attitude stays a unit quaternion, the fuel stays in its tank and nothing goes faster than such an aircraft can; the WASM core,
// when it is built, flies the same flight to the last bit. Run: node tests/random-flights.test.mjs [ids] [flights per aircraft]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmFixedWing, createWasmHelicopter } from '../src/flight/wasm-model.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { FAILURE_KINDS } from '../src/flight/failures.js';
import { createRoute } from '../src/nav/route.js';
import { FW_ACTIONS, HE_ACTIONS, loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const IDS = (process.argv[2] || 'a320neo,b737,f16,f22,nf5,uh60,kaan,f35,f4').split(','), FLIGHTS = Number(process.argv[3] || 12), FRAMES = 2400;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), ENDS = runwayEnds(RUNWAYS);
const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hills = (x, z) => 40 * Math.sin(x / 700) + 60 * Math.cos(z / 900) + 30;
const WORLDS = [
  { runways: RUNWAYS, getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null },
  { runways: RUNWAYS, getGroundHeight: (x, z) => Math.max(0, hills(x, z)), isWater: (x, z) => hills(x, z) <= 0, isOnRunway: (x) => Math.abs(x) < 30, getObstacleHeight: (x) => (x > 2000 && x < 2060 ? 120 : -Infinity), hitTest: (x, y, z, r) => (x > 2000 - r && x < 2060 && y < 120 ? 'Test kulesi' : null) },
  { runways: RUNWAYS, getGroundHeight: () => 0, isWater: () => true, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null },
];
const DTS = [1 / 144, 1 / 60, 1 / 60, 1 / 30, 1 / 240, 0.1, 0.25, 1, 0];
const NUMS = ['airspeed', 'ias', 'mach', 'altitude', 'agl', 'heading', 'pitch', 'roll', 'verticalSpeed', 'gForce', 'aoa', 'sideslip', 'throttle', 'aileron', 'elevator', 'rudder', 'trim', 'gear', 'flaps', 'spoilers',
  'speedbrake', 'reverser', 'brakes', 'fuel', 'groundSpeed', 'mass', 'rotorRPM', 'collective', 'torque', 'buffet', 'vibration', 'stabilator', 'canopy'];
let flights = 0, frames = 0, crashes = 0;

for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', keys = heli ? HE_ACTIONS : FW_ACTIONS;
  const vMax = heli ? 160 : 1.35 * Math.max(spec.limits.mmo * 340, spec.limits.vmo * 2.2);   // m/s over the ground: beyond any dive
  for (let seed = 1; seed <= FLIGHTS; seed++) {
    const r = rng(seed * 31 + id.length * 7 + id.charCodeAt(1)), pick = (a) => a[Math.floor(r() * a.length)], world = pick(WORLDS), log = [];
    const js = (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: seed }), ms = [js];
    if (core) ms.push((heli ? createWasmHelicopter : createWasmFixedWing)(core, spec, { failureSeed: seed }));
    let i = 0; const where = () => `${id}, flight ${seed}, frame ${i} (last: ${log.slice(-5).join(' | ')})`;
    const all = (what, f) => { log.push(what); for (const m of ms) { try { f(m); } catch (e) { e.message = `${where()}: ${e.message}`; throw e; } } };
    const place = () => { const s = { x: r() * 3000 - 1500, z: r() * 3000 - 1500, heading: r() * 6.283 }; if (r() < 0.7) { s.altitude = 150 + r() * 5000; if (r() < 0.8) s.speed = (heli ? 60 : spec.spawnSpeed) * (0.3 + r()); } return s; };
    const weather = () => (r() < 0.5 ? { windFromDeg: r() * 360, windKt: r() * 45, gustKt: r() * 60, turbulence: pick(['none', 'light', 'moderate', 'severe']), oatDevC: r() * 50 - 25, seed: Math.floor(r() * 1e6) }
      : { windFromDeg: 200, windKt: 10, clouds: { kind: pick(['firtina', 'yagmur']), seed: Math.floor(r() * 99), keepClear: [] } });
    const again = () => { const s = place(); all('reset', (m) => m.reset(s, world)); };
    if (r() < 0.4) { const w = weather(); all('weather', (m) => m.setWeather(w)); }
    again();
    const inputs = ms.map((m) => ({ pitch: 0, roll: 0, yaw: 0, throttle: m.pendingThrottle ?? 0.6, brake: 0 })), a = inputs[0]; for (const m of ms) m.pendingThrottle = null;
    let dt = 1 / 60; flights++;
    for (; i < FRAMES; i++) {
      frames++;
      if (r() < 0.02) { a.pitch = r() < 0.4 ? 0 : r() * 2 - 1; a.roll = r() < 0.4 ? 0 : r() * 2 - 1; a.yaw = r() < 0.6 ? 0 : r() * 2 - 1; a.brake = r() < 0.7 ? 0 : r(); }
      if (r() < 0.01) a.throttle = pick([0, 1, r(), r(), 0.9]);
      if (r() < 0.02) dt = pick(DTS);
      const e = r();
      if (e < 0.012) { const k = pick(keys), f = pick([1, 0.1, 0.5]); if (k !== 'unlimitedFuel') all(k, (m) => m.command(k, f)); }
      else if (e < 0.0145) { const k = pick(FAILURE_KINDS), o = pick([{}, { index: 1 }, { restartable: true }, { delay: 3 }]); all(`failure ${k}`, (m) => m.failures.inject(k, { ...o })); }
      else if (e < 0.015) all('repaired', (m) => m.failures.clear());
      else if (e < 0.0165) { const on = r() < 0.7; all(`assist ${on}`, (m) => m.setAssist(on)); }
      else if (e < 0.0173) { const w = r() < 0.3 ? null : weather(); all('weather', (m) => m.setWeather(w)); }
      else if (e < 0.0178) again();
      else if (e > 0.991) {
        const k = pick(['new', 'new', 'add', 'remove', 'move', 'approach', 'direct', 'fly', 'alt', 'land', 'off']), v = [r(), r(), r(), r()], R = 200 + v[2] * 30000, x = js.position.x + (v[0] - 0.5) * R, z = js.position.z + (v[1] - 0.5) * R;
        all(`route ${k}`, (m) => {
          const rt = m.route, w = rt && rt.user[Math.floor(v[3] * rt.user.length)];
          if (k === 'new') { const q = createRoute(); q.add(x, z); q.add(x + v[3] * 9000, z); m.setRoute(q); m.engageNav(); } else if (k === 'off') m.setRoute(null); else if (k === 'fly') m.engageNav();
          else if (k === 'land') { if (m.assist) m.assist.requestApproach(); } else if (!rt) return;
          else if (k === 'add') rt.add(x, z); else if (k === 'approach') rt.setApproach(ENDS[Math.floor(v[3] * ENDS.length)], spec.category, null);
          else if (w && k === 'remove') rt.remove(w.id); else if (w && k === 'move') rt.move(w.id, x, z); else if (w && k === 'direct') rt.directTo(w.id); else if (w && k === 'alt') rt.setAlt(w.id, v[2] < 0.3 ? null : v[0] * 9000);
        });
      }
      for (let k = 1; k < ms.length; k++) Object.assign(inputs[k], a);
      all('', (m) => { m.step(dt, inputs[ms.indexOf(m)], world); m.getVisualState(); }); log.pop();
      for (const k of NUMS) if (typeof js[k] === 'number') assert.ok(Number.isFinite(js[k]), `${where()}: ${k} is ${js[k]}`);
      for (const p of ['position', 'velocity', 'quaternion', 'angularVelocity']) for (const c of ['x', 'y', 'z', 'w']) if (js[p][c] !== undefined) assert.ok(Number.isFinite(js[p][c]), `${where()}: ${p}.${c} is ${js[p][c]}`);
      const q = js.quaternion; assert.ok(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-6, `${where()}: the attitude is no rotation`);
      assert.ok(js.fuel >= 0 && js.fuel <= (spec.mass.fuelCapacity ?? spec.mass.fuel) + 1e-6, `${where()}: fuel ${js.fuel}`);
      assert.ok(js.velocity.length() < vMax, `${where()}: ${js.velocity.length().toExponential(2)} m/s`); assert.notEqual(js.crashReason, 'Sayısal hata', where());
      if (ms[1]) {
        for (const k of NUMS) if (typeof js[k] === 'number') assert.ok(Object.is(js[k], ms[1][k]), `${where()}: ${k} JS ${js[k]}, WASM ${ms[1][k]}`);
        for (const p of ['position', 'velocity', 'quaternion']) for (const c of ['x', 'y', 'z']) assert.ok(Object.is(js[p][c], ms[1][p][c]), `${where()}: ${p}.${c} JS ${js[p][c]}, WASM ${ms[1][p][c]}`);
        assert.equal(a.throttle, inputs[1].throttle, `${where()}: the lever`);
      }
      if (js.crashed) { crashes++; if (r() < 0.4) break; again(); }
    }
    for (const m of ms) if (m.dispose) m.dispose();
  }
}
console.log(`random flights: ${flights} flights, ${frames} frames, ${crashes} crashes: every number finite and possible${core ? ', JS = WASM' : ' (no WASM build: JS alone)'}`);
