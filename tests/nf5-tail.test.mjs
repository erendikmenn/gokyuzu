// NF-5A tail clearance on take-off and landing (src/aircraft/nf5/spec.js contacts / structure.tail, the assist's
// rotation attitude, the ground law's rotation rate): scripted and assisted take-offs, normal and over-flared landings.
// The lowest points of the model (assets/aircraft/nf5/nf5.glb, blender/aircraft/nf5/geom.py: the nozzle lip at the exit
// and the stabilator tips) are followed through every step:
//   - a normal take-off (pilot or assist, a full keyboard pull at VR included) and a normal landing never put them
//     below the runway, and the model gives no tail-strike warning;
//   - whenever the model's nozzle is below the runway (an early full pull, an over-flare), the physics tail point says
//     so too (the 'tailStrike' warning): what the player sees and what the model feels agree;
//   - spec.structure.tail is the nozzle lip as seen from the static main-wheel contacts.
// With a WASM build (rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm or GK_FDM_WASM) the same take-off and
// landing replays run on the Rust core and must give the same trajectory as the JS model, bit for bit.
// Run: node tests/nf5-tail.test.mjs. No framework: prints a PASS/FAIL table, exits 1 on failure.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

const spec = (await import('../src/aircraft/nf5/spec.js')).default;
const KT = 0.514444, DEG = 180 / Math.PI, RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ELEV = 4;
const RUNWAYS = { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 45, elevation: ELEV,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -3000, headingTrue: 180 }] }] }] };
const world = { runways: RUNWAYS, getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -3050,
  getObstacleHeight: () => -Infinity, hitTest: () => null };
// the model's lowest aft points (body frame: x right, y up, z aft; geom.py CG 7.75 m aft of the pitot, 1.35 m up)
const LOW = { nozzle: new THREE.Vector3(0, -0.315, 6.61), stabL: new THREE.Vector3(-2.14, -0.403, 5.864), stabR: new THREE.Vector3(2.14, -0.403, 5.864) };

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }

const _v = new THREE.Vector3();
/** Lowest of the model's aft points above the runway (m). */
function clearance(f) {
  let c = Infinity;
  for (const p of Object.values(LOW)) { _v.copy(p).applyQuaternion(f.quaternion).add(f.position); c = Math.min(c, _v.y - ELEV); }
  return c;
}
/** Pitch-attitude stick (deg target). The pitch rate is the pilot's own (attitude change over the last frame): the
 *  replays read only what both cores publish bit for bit (position, attitude, airspeed). */
const lastPitch = new WeakMap();
function toward(f, tgt, k = 0.2, kd = 0.1) {
  const q = lastPitch.has(f) ? (f.pitch - lastPitch.get(f)) * 60 : 0;
  lastPitch.set(f, f.pitch);
  return clamp(k * (tgt - f.pitch) - kd * q, -1, 1);
}

/** Take-off from brake release at MIL then full AB; pilot(f, inp, tSinceVR) flies; ends 6 s after lift-off. */
function takeoff(make, pilot, { assist = false, mil = false } = {}) {
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0 }, world, {});
  if (assist) f.setAssist(true);
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: spec.abDetent, brake: 1 };
  f.step(0, inp, world);
  for (let i = 0; i < 720 && f.engines[0].n1 <= 0.97; i++) f.step(1 / 60, inp, world);
  inp.brake = 0; inp.throttle = mil ? spec.abDetent : 1;           // mil: military power, no afterburner
  return follow(f, inp, (f, inp, t, s) => {
    if (s.vr == null && f.ias >= f.vSpeeds.vr) s.vr = t;
    pilot(f, inp, s.vr != null ? t - s.vr : -1);
    if (s.lof == null && !f.onGround && f.agl > 0.3) s.lof = t;
    return !(s.lof != null && t > s.lof + 6);
  });
}

/** Landing from 40 m on a 3° path at VAPP: V/S pilot, flare at 10 m, attitude never above `cap` until the nose wheel is
 *  down (held at `cap` for 3 s on the main wheels), then nose down and brakes; `pull`: full aft stick for the 3 s after touchdown instead;
 *  `bank`: that bank (deg, right wing down) held all the way. */
function landing(make, cap, pull = false, bank = 0) {
  const f = make();
  const d0 = 900;
  f.reset({ x: 0, z: d0, heading: 0, altitude: ELEV + (d0 + 300) * Math.tan(3 * RAD), speed: 85 }, world, { approach: true });
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: f.throttle, brake: 0 };
  const vapp = f.vSpeeds.vapp;
  let base = f.pitch, thr = f.throttle, flare = false;
  return follow(f, inp, (f, inp, t, s) => {
    if (bank) inp.roll = clamp(0.08 * (bank - f.roll), -1, 1);   // a held bank (crosswind / untidy flare)
    if (!f.onGround && s.td == null) {
      const hgs = ELEV + Math.max(f.position.z + 300, 0) * Math.tan(3 * RAD);
      let vs = -Math.hypot(f.velocity.x, f.velocity.z) * Math.tan(3 * RAD) + clamp((hgs - f.altitude) * 0.12, -1.5, 1.5);
      if (f.agl < 10) flare = true;
      if (flare) vs = -(0.35 + f.agl / 3.5);
      const e = vs - f.verticalSpeed;
      base = clamp(base + e * 0.25 / 60, -8, cap);
      inp.pitch = toward(f, Math.min(cap, base + clamp(e * 1.2, -5, 6)), 0.12, 0.1);
      thr = clamp(thr + (vapp - f.ias) * 0.004, 0, 1);
      inp.throttle = flare && f.agl < 6 ? 0 : clamp(thr + (vapp - f.ias) * 0.05, 0, spec.abDetent);
    } else {
      if (s.td == null) s.td = t;
      inp.throttle = 0;
      // hold the landing attitude (aerodynamic braking) for 3 s, then lower the nose and brake
      if (pull && t > s.td + 3) return false;              // the over-rotation alone, not the bounce that follows
      if (t < s.td + 3) inp.pitch = pull ? 1 : toward(f, cap, 0.25, 0.3); else { inp.pitch = f.pitch > 1 ? -0.3 : 0; inp.brake = 1; }
      if (f.groundSpeed < 25 * KT) return false;
    }
    return true;
  });
}

/** Step at 60 Hz until body() returns false (≤ 120 s), with the tail clearance and the model's tail-strike warning. */
function follow(f, inp, body) {
  const s = { vr: null, lof: null, td: null, minClr: Infinity, pitchAtMin: 0, strike: false, crash: null, belowNoWarn: 0, maxPitchG: -Infinity, traj: [] };
  f.on('warning', (e) => { if (e.type === 'tailStrike' && e.on !== false) s.strike = true; });
  f.on('crash', (e) => { s.crash = e.reason; });
  let t = 0;
  for (let i = 0; i < 120 * 60; i++) {
    if (body(f, inp, t, s) === false) break;
    f.step(1 / 60, inp, world); t += 1 / 60;
    if (f.crashed) break;
    const c = clearance(f);
    if (c < s.minClr) { s.minClr = c; s.pitchAtMin = f.pitch; }
    if (c < -0.005 && !f.tailStrike) s.belowNoWarn++;
    if (s.td != null || s.lof == null) s.maxPitchG = Math.max(s.maxPitchG, f.onGround ? f.pitch : -Infinity);
    if (i % 30 === 0) s.traj.push(f.position.x, f.position.y, f.position.z, f.quaternion.x, f.quaternion.w);
  }
  s.f = f;
  return s;
}
const fmt = (s) => `nozzle/stab clearance ${s.minClr.toFixed(3)} m at ${s.pitchAtMin.toFixed(1)}°, max pitch on the wheels ${s.maxPitchG.toFixed(1)}°, tail-strike warning ${s.strike}${s.crash ? `, crash ${s.crash}` : ''}`;

// ---- geometry: the tail point is the model's nozzle lip seen from the static main-wheel contacts
const mains = spec.contacts.filter((c) => c.kind === 'main');
const zm = mains.reduce((a, c) => a + c.position.z, 0) / mains.length;
const yG = Math.min(...spec.contacts.map((c) => c.position.y));
const lipDeg = Math.atan2(LOW.nozzle.y - yG, LOW.nozzle.z - zm) * DEG;
check('spec.structure.tail: the nozzle lip (z, angle from the main-wheel contacts)',
  Math.abs(spec.structure.tail.z - LOW.nozzle.z) < 0.02 && Math.abs(spec.structure.tail.strikeDeg - lipDeg) < 0.3,
  `tail z ${spec.structure.tail.z} / ${spec.structure.tail.strikeDeg}°, nozzle lip ${LOW.nozzle.z} / ${lipDeg.toFixed(2)}°`);
const js = () => createFixedWingModel(spec, {});
const a = js().setAssist(true);
// the stabilator tips: tail-strike points of their own (structure.tailTips), at their angle from the main wheels
const tipDeg = Math.atan2(LOW.stabR.y - yG, LOW.stabR.z - zm) * DEG;
const TT = spec.structure.tailTips;
check('spec.structure.tailTips: the stabilator tip undersides (x, z, angle from the main-wheel contacts)',
  TT && Math.abs(TT.x - LOW.stabR.x) < 0.02 && Math.abs(TT.z - LOW.stabR.z) < 0.02 && Math.abs(TT.strikeDeg - tipDeg) < 0.1,
  `tips ±${TT?.x} z ${TT?.z} / ${TT?.strikeDeg}°, model ±${LOW.stabR.x} z ${LOW.stabR.z} / ${tipDeg.toFixed(2)}°`);
check('assist rotation attitude ≥ 2.5° below the tail strike', a.rotPitch <= spec.structure.tail.strikeDeg - 2.5 + 1e-9, `${a.rotPitch.toFixed(1)}° (tail ${spec.structure.tail.strikeDeg}°)`);

// ---- take-offs
const T = {
  'pilot: 8° attitude at VR': (f, inp, tr) => { if (tr >= 0) inp.pitch = toward(f, 8); },
  'pilot: 12° attitude at VR (straight through)': (f, inp, tr) => { if (tr >= 0) inp.pitch = toward(f, 12); },
  'keyboard: full aft stick for 3 s at VR': (f, inp, tr) => { if (tr >= 0) inp.pitch = tr < 3 ? 1 : toward(f, 12); },
};
for (const [name, p] of Object.entries(T)) {
  const s = takeoff(js, p);
  check(`take-off, ${name}: tail clear, no tail-strike warning`, s.lof != null && !s.crash && s.minClr > 0.03 && !s.strike, fmt(s));
}
const kb = takeoff(js, (f, inp, tr) => { inp.pitch = f.ias > 100 * KT ? 1 : 0; }, { assist: true });
check('take-off with the assist, full aft stick held from 100 kt: tail clear', kb.lof != null && !kb.crash && kb.minClr > 0.05 && !kb.strike, fmt(kb));
const milKb = takeoff(js, T['keyboard: full aft stick for 3 s at VR'], { mil: true });
check('take-off at MIL, full aft stick for 3 s at VR (no assist): any nozzle contact is warned, no crash',
  milKb.lof != null && !milKb.crash && milKb.belowNoWarn === 0 && (milKb.minClr > 0 || milKb.strike), `${fmt(milKb)}, steps below the runway without the warning ${milKb.belowNoWarn}`);
const milAs = takeoff(js, (f, inp) => { inp.pitch = f.ias > 100 * KT ? 1 : 0; }, { assist: true, mil: true });
check('take-off at MIL with the assist, full aft stick held from 100 kt: tail clear', milAs.lof != null && !milAs.crash && milAs.minClr > 0.05 && !milAs.strike, fmt(milAs));
const early = takeoff(js, (f, inp) => { if (f.ias > 120 * KT) inp.pitch = 1; });
check('take-off, full aft stick from 120 kt (no assist, below VR): the nozzle touches and the model says so',
  early.minClr < 0 && early.strike && early.belowNoWarn === 0, `${fmt(early)}, steps below the runway without the warning ${early.belowNoWarn}`);

// ---- landings
const nl = landing(js, 9);
check('landing, aerobrake toward 9° on the main wheels (≥ 8° reached): tail clear, no tail-strike warning', nl.td != null && !nl.crash && nl.maxPitchG > 8 && nl.minClr > 0.05 && !nl.strike, fmt(nl));
const hi = landing(js, 10);
check('landing, aerobrake toward 10° (≥ 9° reached; the AoA limit may hold it below 10°): tail clear', hi.td != null && !hi.crash && hi.maxPitchG > 9 && hi.minClr > 0 && !hi.strike, fmt(hi));
const of = landing(js, 9, true);
check('landing, full aft stick after touchdown (over-rotated aerobrake): nozzle on the runway ⇔ tail-strike warning', of.minClr < 0 && of.strike && of.belowNoWarn === 0 && !of.crash,
  `${fmt(of)}, steps below the runway without the warning ${of.belowNoWarn}`);
// banked: the low stabilator tip reaches the runway before the nozzle (a tip on the runway with only the nozzle point
// gave no warning: 4 steps at 6° / 10°, 22 at 4° full aft)
// (the aerobrake target is the pilot's: on one main wheel the attitude runs past it; −6°: the left tip)
for (const [bank, cap, pull] of [[6, 10, false], [-6, 10, false], [4, 9, true]]) {
  const bk = landing(js, cap, pull, bank);
  check(`landing in a ${bank}° bank, ${pull ? 'full aft stick after touchdown' : `aerobrake aimed at ${cap}°`}: a stabilator tip on the runway ⇔ tail-strike warning, no crash`,
    bk.td != null && !bk.crash && bk.minClr < 0 && bk.strike && bk.belowNoWarn === 0, `${fmt(bk)}, steps below the runway without the warning ${bk.belowNoWarn}`);
}

// ---- replay parity on the Rust core
const wasmPath = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
if (existsSync(wasmPath)) {
  const { loadFdmWasm } = await import('../rust/gokyuzu-wasm/js/fdm-wasm.mjs');
  const { createWasmFixedWing } = await import('../src/flight/wasm-model.js');
  const fdm = await loadFdmWasm(readFileSync(wasmPath));
  const wasm = () => createWasmFixedWing(fdm, spec, {});
  const same = (x, y) => x.traj.length === y.traj.length && x.traj.every((v, i) => Object.is(v, y.traj[i]));
  const runs = [
    ['take-off with the assist, full aft stick from 100 kt', (m) => takeoff(m, (f, inp) => { inp.pitch = f.ias > 100 * KT ? 1 : 0; }, { assist: true })],
    ['take-off, keyboard full aft stick for 3 s at VR', (m) => takeoff(m, T['keyboard: full aft stick for 3 s at VR'])],
    ['landing at ≤ 9°', (m) => landing(m, 9)],
    // the contact cases: the nozzle on the runway and the warning on both cores
    ['take-off, full aft stick from 120 kt (nozzle contact)', (m) => takeoff(m, (f, inp) => { if (f.ias > 120 * KT) inp.pitch = 1; })],
    ['take-off at MIL, full aft stick for 3 s at VR', (m) => takeoff(m, T['keyboard: full aft stick for 3 s at VR'], { mil: true })],
    ['landing, full aft stick after touchdown (nozzle contact)', (m) => landing(m, 9, true)],
    ['landing in a 6° bank toward 10° (stabilator tip contact)', (m) => landing(m, 10, false, 6)],
    ['landing in a 4° bank, full aft stick after touchdown', (m) => landing(m, 9, true, 4)],
  ];
  for (const [name, run] of runs) {
    const j = run(js), w = run(wasm);
    check(`WASM replay = JS: ${name}`, same(j, w) && j.strike === w.strike && w.belowNoWarn === 0,
      `JS ${j.minClr.toFixed(4)} m / WASM ${w.minClr.toFixed(4)} m, warning ${j.strike} / ${w.strike}, ${j.traj.length / 5} samples`);
  }
} else console.log(`(WASM replay parity skipped: no build at ${wasmPath})`);

let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(96)} ${r.detail}`); }
console.log(`${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);
