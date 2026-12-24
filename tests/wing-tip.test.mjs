// A key press at speed does not roll an aircraft onto its wing tip while its wheels are on the ground. Q or E held for 0.3 s at 100 kt (a key takes the
// pedal to its stop in 0.33 s) put the F-16 and the KAAN on a wing; so did any press just after the touchdown. The player's pedal now fades as the turn's
// sideways g comes near the one that rolls it over (_pedalShare, src/flight/fixedwing.js). The same: taxiing below 15 kt, assisted flight, the autopilot's
// pedal, the pedal that straightens the nose after a touchdown with the crab on; and a wing tip that touches the ground is still a crash. On a phone the
// stick to the side is the pedal (src/ui/touch.js), it goes the same way. The WASM core, when it is built, rolls the same to the last bit.
// Those whose spec says gear.tipsOver have it; the airliners too: with the throttle pulled after the touchdown a pedal held for a second or two rolled an
// engine onto the runway; the NF-5 as well: with B held it went over on every second press. The F-4 rolls as with no such rule, to the last bit. An airliner
// that has landed with its thrust still on keeps the whole pedal in a cross wind (its spoilers are down, it needs it), and one that touches down drifting
// with the wind is given more. It lands with the throttle pulled and with it left, on the game's wheels (spec.contacts, tests/glb-contacts.test.mjs).
//   node tests/wing-tip.test.mjs [ids]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const IDS = (process.argv[2] || 'f16,kaan,f22,f35,nf5,f4,a320neo,b737').split(','), DEG = Math.PI / 180, KT = 0.514444, DT = 1 / 60;
const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
const core = existsSync(wasm) ? await loadFdmWasm(readFileSync(wasm)) : null;
const MODELS = [['js', (spec) => createFixedWingModel(spec)], ...(core ? [['wasm', (spec) => createWasmFixedWing(core, spec)]] : [])];
const WORLD = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const nose = (f) => ((f.heading + 540) % 360) - 180, hands = () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 });
/** The key on its way to its stop and back, as src/flight/input.js moves the pedal. */
const key = (inp, to) => { const d = (to ? 3 : 7) * DT, e = to - inp.yaw; inp.yaw = Math.abs(e) <= d ? to : inp.yaw + Math.sign(e) * d; };
const end = (f) => [f.position.x, f.position.y, f.position.z, f.heading, f.roll, f.groundSpeed, f.crashed];
const twice = {}, same = (kind, name, f) => { const v = end(f); if (kind === 'js') twice[name] = v; else assert.deepEqual(v, twice[name], `${name}: the WASM core rolls another way`); };
const TIPS = ['f16', 'kaan', 'f22', 'f35', 'nf5', 'a320neo', 'b737'];
/** The throttle to idle after a reset on the approach: the model holds the approach's power until the lever has been where it set it, as the game's lever is. */
const idle = (f, inp) => { inp.throttle = f.pendingThrottle; f.step(0, inp, WORLD); inp.throttle = 0; f.step(0, inp, WORLD); };
let presses = 0, landings = 0, others = 0;

/** Flights by hand on the runway with the pedal alone: the take-off run in a cross wind, and landings with the nose into it, the throttle pulled or left. → what became of each */
function byPedal(make, spec) {
  const out = [];
  for (const [landing, kt, side, seed, left] of [[0, 25, 1, 1], [0, 18, -1, 2], [1, 22, 1, 3], [1, 28, -1, 4], [1, 0, 1, 5], [1, 18, -1, 6, 1]]) {
    const f = make(spec), inp = hands(), crab = landing ? 0.7 * Math.asin(kt / 145) * side : 0;
    if (kt) f.setWeather({ windFromDeg: side > 0 ? 90 : 270, windKt: kt, gustKt: kt + 5, turbulence: 'light', seed });
    f.reset({ x: 0, z: 0, heading: crab, ...(landing ? { altitude: f.gearHeight + 1, speed: 145 * KT } : {}) }, WORLD, landing ? { approach: true, gearDown: true, verticalSpeed: -1.3 } : undefined); f.setAssist(false);
    if (landing) { if (left) f.step(0, inp, WORLD); else idle(f, inp); }
    for (let i = 0; i < 25 * 60 && !f.crashed; i++) {
      const e = -(0.4 * f.position.x + 2 * nose(f)); key(inp, f.onGround ? (Math.abs(e) < 2 ? (i % 240 < 20 ? 1 : 0) : Math.sign(e)) : 0);
      inp.throttle = landing ? 0 : 1; inp.pitch = !landing && f.ias > 145 * KT ? 0.5 : 0; f.step(DT, inp, WORLD);
      if (i % 60 === 0) out.push(...end(f));
    }
    out.push(...end(f));
  }
  return out;
}

for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  assert.equal(!!spec.gear.tipsOver, TIPS.includes(id), `${id}: gear.tipsOver`);
  if (!spec.gear.tipsOver) {
    const flown = byPedal(MODELS[0][1], spec), free = byPedal((s) => { const f = MODELS[0][1](s); f._pedalShare = () => 1; return f; }, spec);
    assert.deepEqual(flown, free, `${id}: its pedal is weaker on the runway`);
    for (const [kind, make] of MODELS.slice(1)) assert.deepEqual(byPedal(make, spec), flown, `${id} (${kind}): rolls another way`);
    others++; continue;
  }
  for (const [kind, make] of MODELS) {
    const roll = (kt, thr = 1, assist = false) => { const f = make(spec), inp = hands(); f.reset({ x: 0, z: 0, heading: 0 }, WORLD); f.setAssist(assist); for (let i = 0; i < 90 * 60 && f.groundSpeed < kt * KT; i++) { inp.throttle = Math.min(thr, i / 120); f.step(DT, inp, WORLD); } return [f, inp]; };
    // the take-off run: one press, short to long, to either side
    for (const kt of [20, 40, 60, 80, 100, 120, 140, 160]) for (const secs of [0.3, 1, 4]) {
      const [f, inp] = roll(kt), side = secs === 1 ? -1 : 1, name = `${id}, ${side > 0 ? 'E' : 'Q'} for ${secs} s at ${kt} kt`; let went = 0;
      for (let i = 0; i < (secs + 3) * 60 && !f.crashed && f.onGround; i++) { key(inp, i < secs * 60 ? side : 0); f.step(DT, inp, WORLD); went = Math.max(went, side * nose(f)); }
      assert.ok(!f.crashed, `${name} (${kind}): ${f.crashReason}`); assert.ok(went > (secs < 1 ? 0.2 : 0.8), `${name} (${kind}): the nose only went ${went.toFixed(1)}°`); presses++; same(kind, name, f);
    }
    // straight after a calm touchdown
    for (const full of [0, 1]) for (const left of [0, 1]) for (const at of [0, 0.3, 1, 2]) for (const secs of [0.3, 1, 3]) {
      const f = make(spec), inp = hands(), name = `${id}, E for ${secs} s, ${at} s after the touchdown, throttle ${left ? 'left' : 'pulled'}${full ? ', full brake' : ''}`; let td = -1;
      f.reset({ x: 0, z: 0, heading: 0, altitude: f.gearHeight + 1, speed: 145 * KT }, WORLD, { approach: true, gearDown: true, verticalSpeed: -1.3 }); f.setAssist(false); if (left) f.step(0, inp, WORLD); else idle(f, inp);
      for (let i = 0; i < 14 * 60 && !f.crashed; i++) { if (td < 0 && f.onGround) td = i; const t = td < 0 ? -1 : (i - td) / 60; key(inp, t >= at && t < at + secs ? 1 : 0); inp.brake = full ? (t >= 0 ? 1 : 0) : t > 2 ? 0.5 : 0; f.step(DT, inp, WORLD); }
      assert.ok(td >= 0 && !f.crashed, `${name} (${kind}): ${f.crashReason || 'never touched'}`); landings++; same(kind, name, f);
    }
    // an airliner in a cross wind, steered back to the middle by Q and E alone: the thrust left on (a pedal held back put the 737 on an engine 94 times in 120), and
    // the throttle pulled but no nose into the wind, so that it drifts with it (the A320 at 15 kt twice as often as with the whole pedal; the 737 is the worse
    // for more pedal there), and one press of two seconds with the brakes full on in a light cross wind (the 737 went over in 13 of 16 when 1.5° of sideslip let go of the limit)
    if (spec.category === 'airliner') for (const [left, kt, drift, most, tap] of [[1, 20, 0, 0], [0, 20, 0, 0], ...(id === 'b737' ? [[1, 10, 0, 7, 2]] : []), ...(kind === 'js' ? [id === 'b737' ? [0, 12.5, 1, 5] : [0, 15, 1, 5]] : [])]   /* (drifting: the core takes no sideways speed) */) { let over = 0;
      for (let s = 0; s < 16; s++) { const f = make(spec), inp = hands(), side = s % 2 ? 1 : -1, V = (136 + s % 8 * 2) * KT; let td = -1, was = 0;
        f.setWeather({ windFromDeg: side > 0 ? 90 : 270, windKt: kt, gustKt: kt, turbulence: 'none', seed: 1 });
        f.reset({ x: 0, z: 0, heading: drift ? 0 : side * 0.8 * Math.asin(kt * KT / V), altitude: f.gearHeight + 1 + s % 5 * 0.4, speed: V }, WORLD, { approach: true, gearDown: true, verticalSpeed: -0.8 - s % 6 * 0.25 }); f.setAssist(false);
        if (drift) f.velocity.x = -side * kt * KT; if (left) { inp.throttle = f.pendingThrottle; f.step(0, inp, WORLD); } else idle(f, inp);
        for (let i = 0; i < 20 * 60 && !f.crashed && !(td >= 0 && f.groundSpeed < 10); i++) { if (td < 0 && f.onGround) td = i; const now = nose(f), e = -(0.15 * f.position.x + now + 0.4 * (now - was) * 60); was = now; const t = td < 0 ? -1 : (i - td) / 60; key(inp, tap ? (t >= s % 4 / 2 && t < s % 4 / 2 + tap ? (s % 3 ? 1 : -1) : 0) : td < 0 || Math.abs(e) < 1 ? 0 : Math.sign(e)); inp.brake = tap ? (t >= 0 ? 1 : 0) : t > 1 ? 0.6 : 0; f.step(DT, inp, WORLD); }
        over += f.crashed ? 1 : 0; same(kind, `${id}, ${kt} kt across, ${left} ${drift} ${s}`, f); }
      assert.ok(over <= most, `${id} (${kind}): ${kt} kt across${drift ? ', drifting' : ''}${tap ? ', one press, full brake' : ''}, throttle ${left ? 'left' : 'pulled'}: ${over} of 16 over`); }
    // it is the player's hand pedal alone, at speed alone
    { const [f, inp] = roll(9, 0.4); inp.yaw = 1; inp.throttle = 0; for (let i = 0; i < 120; i++) f.step(DT, inp, WORLD);
      if (kind === 'js') { assert.ok(f.groundSpeed < 15 * KT, `${id}: ${(f.groundSpeed / KT).toFixed(0)} kt is no taxi speed`); assert.equal(f._pedalShare(1, 14.9 * KT), 1); f.ad.r = 0.5; assert.ok(f._pedalShare(1, 100 * KT) < 0.2);
        f.apOut.active = true; f.apOut.pedal = 0.4; assert.equal(f._pedalShare(1, 100 * KT), 1); f.apOut.active = false; assert.ok(f._pedalShare(1, 100 * KT) < 0.2); f.setAssist(true); assert.equal(f._pedalShare(1, 100 * KT), 1); }
      same(kind, `${id}, taxiing`, f); }
    // taxiing into 25 kt of wind is taxiing: the ground's speed counts, not the air's
    if (kind === 'js') { const taxi = (free) => { const f = make(spec), inp = hands(); if (free) f._pedalShare = () => 1; f.setWeather({ windFromDeg: 0, windKt: 25 }); f.reset({ x: 0, z: 0, heading: 0 }, WORLD); f.setAssist(false);
        for (let i = 0; i < 25 * 60; i++) { inp.throttle = f.groundSpeed < 8 * KT ? 0.4 : 0; inp.brake = f.groundSpeed > 11 * KT ? 0.6 : 0; key(inp, i > 300 && i % 600 < 300 ? 1 : 0); f.step(DT, inp, WORLD); assert.ok(f.groundSpeed < 14.9 * KT); } return end(f); };
      assert.deepEqual(taxi(false), taxi(true), `${id}: the pedal is weaker when it taxies into the wind`); }
    // 5° across its way at 130 kt, as after a touchdown with the crab on: E takes it straight again (the F-16, the KAAN and the F-22 went over)
    if (kind === 'js') { const [f, inp] = roll(130), h = -5 * DEG; f._quat.set(0, -Math.sin(h / 2), 0, Math.cos(h / 2)); inp.throttle = 0;
      for (let i = 0; i < 6 * 60 && !f.crashed; i++) { const e = -(0.15 * f.position.x + nose(f)); key(inp, Math.abs(e) < 1 ? 0 : Math.sign(e)); f.step(DT, inp, WORLD); }
      assert.ok(!f.crashed && Math.abs(f.position.x) < 12 && Math.abs(nose(f)) < 3, `${id}, 5° across at 130 kt: ${f.crashReason || `${f.position.x.toFixed(0)} m and ${nose(f).toFixed(1)}° off`}`); }
  }
}
console.log(`PASS Q and E at speed turn the aircraft on its wheels and do not roll it over: ${presses} presses on the take-off run, ${landings} after a touchdown; ${others} others keep the whole pedal${core ? ', JS and WASM the same' : ' (no WASM build here)'}`);
