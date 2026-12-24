// The right pedal turns the nose right and the left one left, in every fixed-wing aircraft: by hand, with the flight assist, with
// the autopilot holding the wings level, and straight after take-off, while the direct rudder of the ground hands over to the
// flight law. The autopilot presses the same pedals to take the crab off over the runway: airliners touch down along it in a
// wind from either side, and near its middle on one engine. The WASM core, when it is built, flies the same to the last bit. Run: node tests/pedals.test.mjs [ids]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const IDS = (process.argv[2] || 'a320neo,b737,f16,f4,f22,f35,kaan,nf5').split(','), DEG = Math.PI / 180, KT = 0.514444, ELEV = 10;
const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const MODELS = [['js', (spec) => createFixedWingModel(spec, {})], ...(core ? [['wasm', (spec) => createWasmFixedWing(core, spec, {})]] : [])];
const RUNWAYS = { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };
const WORLD = { runways: RUNWAYS, getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180, path = (f) => Math.atan2(f.velocity.x, -f.velocity.z) / DEG;
const hands = (f) => ({ pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.6, brake: 0 }), run = (f, inp, secs) => { for (let i = 0; i < secs * 60; i++) f.step(1 / 60, inp, WORLD); };
/** Hands that hold a pitch attitude and the wings level (what the page can read of the model, no more). */
const fly = (f, inp, pitch, level) => { const p = f.pitch, r = f.roll, c = (v) => Math.max(-1, Math.min(1, v)); f.step(1 / 60, inp, WORLD); inp.pitch = pitch == null ? 0 : c(0.12 * (pitch - f.pitch) - 7 * (f.pitch - p)); inp.roll = level ? c(-0.05 * f.roll - 1.2 * (f.roll - r)) : 0; };
const twice = {};   // what the JS model did, for the WASM core to repeat
const same = (kind, key, v) => { if (kind === 'js') twice[key] = v; else assert.deepEqual(v, twice[key], `${key}: the WASM core flies something else`); };
let presses = 0, landings = 0, engineOut = 0;

for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, airliner = spec.category === 'airliner';
  for (const [kind, make] of MODELS) {
    for (const mode of ['by hand', 'flight assist', 'autopilot']) for (const pedal of [1, -1, 0.4, -0.4]) {
      const f = make(spec), side = Math.sign(pedal), key = `${id}, ${mode}, ${side > 0 ? 'right' : 'left'} pedal ${Math.abs(pedal)}`;
      f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: spec.spawnSpeed }, WORLD); f.setAssist(mode === 'flight assist');
      const inp = hands(f); f.pendingThrottle = null; f.step(0, inp, WORLD);
      if (mode === 'autopilot') f.command('autopilot');
      run(f, inp, 3); if (mode === 'autopilot') assert.ok(f.autopilot, `${key}: the autopilot is off`);
      const nose = f.heading, track = path(f); inp.yaw = pedal; run(f, inp, 1.5);
      const turned = side * wrap(f.heading - nose), went = side * wrap(path(f) - track), least = 4 * Math.abs(pedal); presses++;
      assert.ok(turned > least, `${key} (${kind}): the nose went ${turned.toFixed(1)}° that way in 1.5 s, at least ${least}° expected`);
      assert.ok(went > 0, `${key} (${kind}): the path bent ${went.toFixed(2)}° that way`);
      assert.ok(side * f.sideslip < -0.3 * least, `${key} (${kind}): sideslip ${f.sideslip.toFixed(1)}°, the wind has to come from the other side of the nose`);
      same(kind, key, [f.position.x, f.position.y, f.position.z, f.heading, f.sideslip, f.roll]);
    }
    // straight after take-off: the pedal goes down as the wheels leave the ground and the nose keeps going its way
    for (const side of [1, -1]) {
      const f = make(spec), key = `${id}, take-off, ${side > 0 ? 'right' : 'left'} pedal`; f.reset({ x: 0, z: 0, heading: 0 }, WORLD); f.setAssist(false);
      const inp = { ...hands(f), throttle: 1 }; f.pendingThrottle = null;
      for (let i = 0; i < 90 * 60 && !(f.agl > 3 && !f.onGround); i++) {
        fly(f, inp, f.ias < f.vSpeeds.vr ? null : 9, false); assert.ok(!f.crashed, `${key}: ${f.crashReason}`);
      }
      let last = f.heading; inp.yaw = 0.5 * side;
      for (let k = 0; k < 6; k++) {
        for (let i = 0; i < 30; i++) fly(f, inp, 9, true);
        const d = side * wrap(f.heading - last); last = f.heading;
        assert.ok(d > (k < 3 ? 0.2 : -0.6), `${key} (${kind}): ${(k * 0.5).toFixed(1)}–${(k * 0.5 + 0.5).toFixed(1)} s after it goes down the nose turns ${d.toFixed(2)}° that way`);
      }
      assert.ok(!f.crashed && side * wrap(f.heading) > 1.5, `${key} (${kind}): the nose ends ${wrap(f.heading).toFixed(1)}° off the runway`); presses++;
      same(kind, key, [f.position.x, f.position.y, f.position.z, f.heading, f.sideslip, f.roll]);
    }
    // the autopilot's own pedal: crabbed on the final, along the runway at the touchdown, in a wind from either side
    if (airliner) for (const from of [90, 270]) {
      const f = make(spec), d = 8000, key = `${id}, automatic landing, 20 kt from ${from}°`; f.setWeather({ windFromDeg: from, windKt: 20 });
      f.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 * DEG) }, WORLD, {});
      const inp = { ...hands(f), throttle: f.throttle }; f.step(0, inp, WORLD); f.command('autopilot');
      let td = null, crab = 0; f.on('touchdown', () => { td ||= { hdg: wrap(f.heading), x: f.position.x }; });
      for (let i = 0; i < 200 * 60 && !(td && f.groundSpeed < 30 * KT) && !f.crashed; i++) { f.step(1 / 60, inp, WORLD); if (f.agl > 100 && f.agl < 300) crab = wrap(f.heading); }
      const into = from === 90 ? crab : -crab;
      assert.ok(td && !f.crashed, `${key} (${kind}): ${f.crashReason ?? 'no touchdown'}`); landings++;
      assert.ok(into > 5 && Math.abs(td.hdg) < 1.5 && Math.abs(td.x) < 5, `${key} (${kind}): ${into.toFixed(1)}° into the wind on the final, ${td.hdg.toFixed(1)}° off the runway and ${td.x.toFixed(1)} m beside its middle at the touchdown`);
      same(kind, key, [td.hdg, td.x, f.position.x, f.position.z, f.heading]);
    }
    // one engine out, still air: the autopilot lands it beside the runway's middle by a few metres, not on the grass (32 and 43 m), whether
    // nobody touches the pedals or somebody presses toward the middle. A fighter's autopilot too (14 m the KAAN, 31 m the NF-5), which lets go at the touchdown
    if (spec.engines !== 1) for (const index of [0, 1]) for (const pilot of ['no pedal', 'pedal toward the middle']) {
      const f = make(spec), d = 8000, key = `${id}, automatic landing, engine ${index + 1} out, ${pilot}`;
      f.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 * DEG) }, WORLD, {}); f.failures.inject('engine', { index });
      const inp = { ...hands(f), throttle: f.throttle }; f.step(0, inp, WORLD); f.command('autopilot');
      let td = null; f.on('touchdown', () => { td ||= { hdg: wrap(f.heading), x: f.position.x }; });
      for (let i = 0; i < 200 * 60 && !(td && (!airliner || f.groundSpeed < 30 * KT)) && !f.crashed; i++) { if (pilot !== 'no pedal') inp.yaw = Math.max(-0.6, Math.min(0.6, -0.01 * f.position.x)); f.step(1 / 60, inp, WORLD); }
      assert.ok(td && !f.crashed, `${key} (${kind}): ${f.crashReason ?? 'no touchdown'}`); engineOut++;
      assert.ok(Math.abs(td.x) < 7 && Math.abs(td.hdg) < 1.5, `${key} (${kind}): ${td.x.toFixed(1)} m beside the middle and ${td.hdg.toFixed(1)}° off the runway at the touchdown`);
      same(kind, key, [td.hdg, td.x, f.position.x, f.position.z, f.heading]);
    }
  }
}
console.log(`pedals: ${IDS.length} aircraft, ${presses} presses each turn the nose their own way, ${landings} crosswind landings along the runway, ${engineOut} on one engine near its middle${core ? ', the WASM core the same' : ' (no WASM build here)'}`);
