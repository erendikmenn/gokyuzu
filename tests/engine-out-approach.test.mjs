// A twin fighter on one engine, gear and flaps down, flown by its autopilot: from beside the localizer and under the glide path it lands on the runway,
// near its middle, as with both engines. At full dry power the F-4 (and the NF-5 while it slows) does not fly level like that: the autopilot, which
// never asked for the afterburner, sank into the ground 3-5 km before the runway. Where the localizer cannot be caught it goes around: it climbs
// with the speed it has to spare (it pulled to the stall and let go) and holds the height. The WASM core, when it is built, flies the same to the
// last bit.   node tests/engine-out-approach.test.mjs [ids]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const DEG = Math.PI / 180, KT = 0.514444, ELEV = 10, wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const MODELS = [['js', (spec) => createFixedWingModel(spec, {})], ...(core ? [['wasm', (spec) => createWasmFixedWing(core, spec, {})]] : [])];
const WORLD = { runways: { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV, ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] },
  getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050, getObstacleHeight: () => -Infinity, hitTest: () => null };
const twice = {}; let landings = 0, rounds = 0;

for (const id of (process.argv[2] || 'f4,nf5,f22,kaan').split(',')) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  for (const [kind, make] of MODELS) for (const index of [0, 1]) for (const [side, d, turn, low, lands] of [[600, 12000, 0, 0, true], [-1000, 12000, 20, 150, true], [1500, 16000, -30, 150, true], [-600, 8000, 20, 0, true], [1500, 6000, -20, 0, false]]) {
    const f = make(spec), key = `${id}, engine ${index + 1} out, ${side} m beside, ${d / 1000} km, ${low} m low`;
    f.reset({ x: side, z: d - 300, heading: turn * DEG, altitude: ELEV + d * Math.tan(3 * DEG) - low }, WORLD, { approach: true, gearDown: true }); f.failures.inject('engine', { index });
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 }; f.step(0, inp, WORLD); f.command('autopilot');
    let td = null, slow = Infinity; f.on('touchdown', () => { td ||= { x: f.position.x, z: f.position.z, fpm: f.verticalSpeed * 196.85 }; });
    for (let i = 0; i < 240 * 60 && !td && !f.crashed; i++) { f.step(1 / 60, inp, WORLD); if (f.agl > 20) slow = Math.min(slow, f.ias); }
    const saw = `${key} (${kind}): ${td ? `down at ${td.x.toFixed(0)} m beside, ${(-td.z).toFixed(0)} m along, ${td.fpm.toFixed(0)} ft/min` : `in the air at ${f.agl.toFixed(0)} m`}, slowest ${(slow / KT).toFixed(0)} kt${f.crashed ? `, ${f.crashReason}` : ''}`;
    assert.ok(!f.crashed && slow > f.vSpeeds.vs1g, saw);
    if (lands) { assert.ok(td && Math.abs(td.x) < 25 && td.z < 60 && td.z > -1500, saw); landings++; } else { assert.ok(!td && f.autopilot.on && f.agl > 800, saw); rounds++; }
    const end = [f.position.x, f.position.y, f.position.z, f.heading, f.ias, f.fuel]; if (kind === 'js') twice[key] = end; else assert.deepEqual(end, twice[key], `${key}: the WASM core flies something else`);
  }
}
console.log(`PASS on one engine the twin fighters' autopilot lands from the side and from below (${landings} times) and holds its height after a missed approach (${rounds})${core ? ', JS and WASM the same' : ' (no WASM build here)'}`);
