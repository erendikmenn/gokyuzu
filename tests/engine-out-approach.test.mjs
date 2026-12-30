// A twin fighter on one engine, gear and flaps down, flown by its autopilot: from beside the localizer and under the glide path it lands on the runway,
// near its middle, as with both engines. At full dry power the F-4 (and the NF-5 while it slows) does not fly level like that: the autopilot, which
// never asked for the afterburner, sank into the ground 3-5 km before the runway. Where the localizer cannot be caught it goes around: it climbs
// with the speed it has to spare (it pulled to the stall and let go) and holds the height. From far off the runway's course it turns no steeper than
// its wing carries at that speed: in a 45° bank the KAAN and the F-4 turned into the ground and the F-22's autopilot let go. The WASM core, when it is built, flies the same to the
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
  for (const [kind, make] of MODELS) for (const index of [0, 1]) for (const [side, d, turn, low, lands] of [[600, 12000, 0, 0, true], [600, 12000, 20, 0, true], [-1000, 12000, 20, 150, true], [1500, 16000, -30, 150, true], [-600, 8000, 20, 0, true], [1500, 6000, -20, 0, false],
    [-1200, 13000, -60, 0, true], [1200, 13000, 60, 0, true], [-1200, 5000, -60, 0, false], [1200, 5000, 60, 0, false]]) {
    const f = make(spec), key = `${id}, engine ${index + 1} out, ${side} m beside, ${d / 1000} km, ${turn}° off, ${low} m low`;
    f.reset({ x: side, z: d - 300, heading: turn * DEG, altitude: ELEV + d * Math.tan(3 * DEG) - low }, WORLD, { approach: true, gearDown: true }); f.failures.inject('engine', { index });
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 }; f.step(0, inp, WORLD); f.command('autopilot');
    let td = null, slow = Infinity; f.on('touchdown', () => { td ||= { x: f.position.x, z: f.position.z, fpm: f.verticalSpeed * 196.85 }; });
    for (let i = 0; i < 240 * 60 && !td && !f.crashed; i++) { f.step(1 / 60, inp, WORLD); if (f.agl > 20) slow = Math.min(slow, f.ias); }
    const saw = `${key} (${kind}): ${td ? `down at ${td.x.toFixed(0)} m beside, ${(-td.z).toFixed(0)} m along, ${td.fpm.toFixed(0)} ft/min` : `in the air at ${f.agl.toFixed(0)} m`}, slowest ${(slow / KT).toFixed(0)} kt${f.crashed ? `, ${f.crashReason}` : ''}`;
    assert.ok(!f.crashed && slow > f.vSpeeds.vs1g, saw);
    if (lands) { assert.ok(td && Math.abs(td.x) < 25 && td.z < 60 && td.z > -1500, saw); landings++; } else { assert.ok(!td && f.autopilot.on && f.agl > (d > 5000 ? 800 : 250), saw); rounds++; }
    const end = [f.position.x, f.position.y, f.position.z, f.heading, f.ias, f.fuel]; if (kind === 'js') twice[key] = end; else assert.deepEqual(end, twice[key], `${key}: the WASM core flies something else`);
  }
}
// With all its engines the bank is the one of before (held up at 8 km in a wider turn the KAAN and the F-35 slowed until the autopilot let go), and a climb
// asked for at a slow speed keeps the nose under 24° (at 30° it lets go: every fighter but the F-4 did).
const HIGH = { ...WORLD, runways: { airports: [] }, getGroundHeight: () => 0, isOnRunway: () => false }; let slow = 0;
for (const [id, altitude, over, heading, up] of [['f35', 8000, 1.4, 170, 0], ['kaan', 10000, 1.4, 170, 0], ['f22', 500, 1.4, 0, 4000], ['f35', 500, 1.4, 0, 4000]]) {
  if (process.argv[2] && !process.argv[2].split(',').includes(id)) continue;
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  for (const [kind, make] of MODELS) {
    const f = make(spec), clean = { flapIndex: 0, gearDown: false, approach: false }, inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, name = `${id}, ${altitude} m, ${over} times the stall speed, ${heading ? `${heading}° round` : `${up} m up`}`; let speed = 120, off = null, nose = 0, low = altitude;
    for (let k = 0; k < 5; k++) { f.reset({ x: 0, z: 0, heading: 0, altitude, speed }, HIGH, clean); inp.throttle = f.throttle; f.step(0, inp, HIGH); if (k < 4) speed *= over * f.vSpeeds.vs1g / f.ias; }
    f.command('autopilot'); f.autopilot.altitude = altitude + up; f.autopilot.heading = heading; f.on('autopilot', (e) => { if (!e.on) off = `${e.reason} at ${f.altitude.toFixed(0)} m`; });
    for (let i = 0; i < 240 * 60 && !f.crashed && !off; i++) { f.step(1 / 60, inp, HIGH); nose = Math.max(nose, f.pitch); low = Math.min(low, f.altitude); }
    const end = [f.position.x, f.position.y, f.position.z, f.heading, f.ias, f.fuel]; if (kind === 'js') twice[name] = end; else assert.deepEqual(end, twice[name], `${name}: the WASM core flies something else`);
    assert.ok(!f.crashed && !off, `${name} (${kind}): the autopilot let go (${off || f.crashReason})`); assert.ok(up ? nose < 29 : low > altitude - 1500, `${name} (${kind}): nose ${nose.toFixed(0)}°, down to ${low.toFixed(0)} m`); slow++;
  }
}
// wherever one engine's dry power does not hold the selected speed the live one's afterburner comes in little by little: given all at once below a speed it
// lit and went out every 2 s, 177 times in 5 minutes. And with no engine left nobody asks for it.
const AIR = { ...WORLD, runways: { airports: [] }, getGroundHeight: () => 0, isOnRunway: () => false }; let held = 0;
for (const id of (process.argv[2] || 'f4,nf5,f22,kaan').split(',')) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  for (const [kind, make] of MODELS) for (const [name, o] of [['gear and flaps down', { approach: true, gearDown: true }], ['clean', { flapIndex: 0, gearDown: false, approach: false }]]) for (const altitude of [600, 6000, 9000]) for (const over of [10, 20, 30]) {
    const f = make(spec); f.reset({ x: 0, z: 0, heading: 0, altitude, speed: 90 }, AIR, o); f.setAssist(false); const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 }; f.step(0, inp, AIR);
    f.reset({ x: 0, z: 0, heading: 0, altitude, speed: (f.vSpeeds.vapp + over * KT) * Math.exp(altitude / 18500) }, AIR, o); inp.throttle = f.throttle; f.failures.inject('engine', { index: 0 });
    f.step(1 / 60, inp, AIR); f.command('autopilot'); f.autopilot.speed = f.vSpeeds.vapp + over * KT; let lit = 0; f.on('afterburner', (e) => { if (e.on) lit++; });
    for (let i = 0; i < 180 * 60 && !f.crashed; i++) f.step(1 / 60, inp, AIR);
    assert.ok(!f.crashed && lit <= 6, `${id}, ${name}, ${altitude} m, VAPP + ${over} kt (${kind}): the afterburner lit ${lit} times in 3 minutes${f.crashed ? ', crashed' : ''}`); held++;
    if (over === 10) { lit = 0; f.failures.inject('engineAll'); for (let i = 0; i < 20 * 60 && !f.crashed; i++) f.step(1 / 60, inp, AIR); assert.equal(lit, 0, `${id} (${kind}): the afterburner of no engine`); }
  }
}
console.log(`PASS on one engine the twin fighters' autopilot lands from the side and from below (${landings} times) and holds its height after a missed approach (${rounds}); with all engines it keeps a slow turn and a slow climb (${slow}); the afterburner does not flicker where it holds the speed (${held})${core ? ', JS and WASM the same' : ' (no WASM build here)'}`);
