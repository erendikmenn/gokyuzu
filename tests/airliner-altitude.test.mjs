// Run with both node and GK_FDM=wasm. All heights are geometric, in metres
// inside the game and in feet on the instruments.
import assert from 'node:assert/strict';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel, FDM } from './fdm.mjs';

const FT = .3048, KT = .514444;
const world = {
  getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] },
};

function fly(spec, { from, tas, to, knots, mach, seconds, rate, change, check, turnAt = Infinity, holdSeconds = 45 }) {
  const f = createFixedWingModel(spec, {});
  const route = createRoute();
  try {
    f.reset({ x: 0, z: 0, altitude: from, speed: tas, heading: 0 }, world);
    f.setAssist(true);
    f.setRoute(route);
    route.setPosition(0, 0, 0);
    const point = route.add(0, -350000, { alt: to });
    if (knots) route.setSpeed(point.id, { ias: knots * KT });
    if (mach) route.setSpeed(point.id, { mach });
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
    f.step(0, input, world);
    f.command('autopilot');
    let maxFt = 0, maxVs = 0;
    for (let i = 0; i < seconds * rate; i++) {
      if (i % rate === 0) change?.(f, i / rate, input, route, point);
      const hdg = i / rate >= turnAt;
      input.roll = hdg && i / rate < turnAt + 7 ? .53 : 0;
      f.step(1 / rate, input, world);
      assert.ok(!f.crashed && f.autopilot.on && f.autopilot.lnav === !hdg, spec.id + ' lateral mode');
      check?.(f, i / rate);
      const hold = hdg ? 'HDG ALT' : 'NAV ALT';
      if (f.autopilot.mode === hold) {
        assert.ok(Math.abs(f.altitude - f.autopilot.altitude) < 26 * FT && Math.abs(f.velocity.y) < 1.65,
          'announced ALT near the target at low vertical speed');
      }
      if (i >= (seconds - holdSeconds) * rate) {
        assert.equal(f.autopilot.mode, hold);
        assert.ok(Math.abs(f.autopilot.altitude - to) < .05, 'held selected altitude target');
        maxFt = Math.max(maxFt, Math.abs(f.altitude - to) / FT);
        maxVs = Math.max(maxVs, Math.abs(f.velocity.y) * 60 / FT);
      }
    }
    assert.ok(maxFt < 10 && maxVs < 40, `${spec.id} ended ${maxFt.toFixed(1)} ft off target at ${maxVs.toFixed(0)} ft/min`);
  } finally {
    f.dispose?.();
  }
}

for (const id of ['a320neo', 'b737']) {
  const { default: spec } = await import('../src/aircraft/' + id + '/spec.js');
  // VLS is based on the reference lift curve. The simulated pitch controller
  // loses authority earlier at altitude. A very low requested speed used to
  // produce a recurring height loss of up to several thousand feet.
  for (const [from, feet, tas, mach, turnAt] of [
    [22000, 35000, 195], [35000, 35000, 191, .60],
    [21000, 39000, 195, .60], [22000, 39000, 195, null, 55],
  ]) {
    // the A320 has the published rate of climb and needs up to 20 minutes for the last of these
    let limited = false;
    const settled = id === 'a320neo' ? 1200 : 910;
    fly(spec, { from: from * FT, tas, to: feet * FT, knots: mach ? null : 160, mach, turnAt,
      seconds: settled + 340, rate: 30, holdSeconds: 240,
      check(f, t) {
        if (t > settled) {
          const goal = f.autopilot.speed;
          if (goal > f.vSpeeds.vls + 6 * KT) limited = true;
          assert.ok(!f.warnings.overspeed && !f.stalled && !f.flapsIndex && f.gear === 0);
          assert.ok(goal <= f.vSpeeds.vmo && f.mach < spec.limits.mmo);
          assert.ok(Math.abs(f.altitude / FT - feet) < 12, id + ' stays level at the selected altitude');
        }
      } });
    assert.ok(limited);
  }
  console.log('PASS', FDM, id, 'low IAS and Mach requests through high climbs, level flight and a turn to HDG');

  // Let the aircraft stabilise on a low Mach request before commanding
  // a 90 degree turn. Checking heading as well as height catches a frozen
  // bank controller that merely flies straight through the test.
  for (const [feet, tas, mass, rate] of [[35000, 214, 72000, 30], [39000, 227, 65000, 60]]) {
    const aircraft = createFixedWingModel(spec, {});
    try {
      const plan = createRoute(), alt = feet * FT;
      aircraft.reset({ x: 0, z: 0, altitude: alt, speed: tas, heading: 0 }, world, { mass });
      aircraft.setAssist(true);
      aircraft.setRoute(plan);
      plan.setPosition(0, 0, 0);
      const point = plan.add(0, -320000, { alt });
      plan.setSpeed(point.id, { mach: .60 });
      const controls = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
      aircraft.step(0, controls, world);
      aircraft.command('autopilot');
      for (let i = 0; i < 270 * rate; i++) {
        const t = i / rate;
        controls.roll = t >= 70 && t < 88 ? .85 : 0;
        aircraft.step(1 / rate, controls, world);
        if (t < 70) continue;
        assert.ok(aircraft.autopilot.on && !aircraft.autopilot.lnav && !aircraft.warnings.overspeed);
        assert.ok(Math.abs(aircraft.altitude - alt) < 12 * FT, 'retains altitude throughout the turn');
      }
      assert.ok(Math.abs(aircraft.heading - 92) < 2, 'completes the turn');
      assert.equal(plan.byId(point.id).mach, .60, 'the route retains the original request');
    } finally { aircraft.dispose?.(); }
  }
  console.log('PASS', FDM, id, 'high slow turn completes without losing height');

  // A constant 330 kt request meets a decreasing Mach limit. At 31,173 ft
  // the old pitch controller waited for speed that A/THR was forbidden to deliver.
  fly(spec, { from: 8200, tas: 215, to: 36000 * FT, knots: 330, seconds: 780, rate: 60,
    check(f, t) {
      if (t > 700) assert.ok(f.autopilot.speed / KT < 275 && Math.abs(f.ias - f.autopilot.speed) < KT);
    } });
  // Leaving the route laterally must not abandon the commanded height.
  // Keep the speed limits and descent assistance in HDG until overridden.
  fly(spec, { from: 8200, tas: 215, to: 36000 * FT, knots: 330, seconds: 780, rate: 60, turnAt: 19,
    check(f, t) {
      if (t > 700) assert.ok(f.autopilot.speed / KT < 275 && Math.abs(f.ias - f.autopilot.speed) < KT);
    } });
  let hdgDrag = false;
  fly(spec, { from: 8800, tas: 218, to: 2900, knots: 195, seconds: 810, rate: 60, turnAt: 19,
    check(f, t) {
      if (t > 80 && f.speedbrake > .1) hdgDrag = true;
      assert.equal(f.brakes, 0);
      if (t >= 780) assert.ok(Math.abs(f.altitude - 2900) < FT && f.speedbrake === 0);
    } });
  assert.ok(hdgDrag, 'a turn must not interrupt the automatic descent');
  // A temporary constraint must not permanently rewrite the pilot's
  // setting. A later movement of the lever becomes the new request.
  let reduced;
  fly(spec, { from: 6100, tas: 207, to: 6100, knots: 315, seconds: 280, rate: 30, turnAt: 8,
    change(f, t, input) {
      if (t === 25 || t === 84) f.command('gear');
      if (t === 143) input.throttle -= .1;
    },
    check(f, t) {
      if (t > 65 && t < 80) assert.ok(f.gear > .99 && f.autopilot.speed / KT < 311);
      if (t > 110 && t < 141) assert.ok(Math.abs(f.autopilot.speed / KT - 315) < .01);
      if (t === 146) reduced = f.autopilot.speed;
      if (t > 146) assert.ok(reduced / KT < 305 && f.autopilot.speed === reduced);
    } });
  console.log('PASS', FDM, id, 'altitude and speed limits across a switch to HDG');

  // A configuration change during the leg can also lower the attainable speed.
  fly(spec, { from: 450, tas: 115, to: 6400, seconds: 850, rate: 30,
    change(f, t) { if (t === 18) f.command('gear'); },
    check(f, t) { if (t > 50) assert.ok(f.gear > .99 && f.autopilot.speed <= f.vSpeeds.vle - 9.9 * KT); } });
  // A deliberate pilot override must not be overwritten by the managed target.
  let chosen;
  fly(spec, { from: 2400, tas: 130, to: 2400, seconds: 200, rate: 60,
    change(f, t, input) { if (t === 12) input.throttle -= .1; },
    check(f, t) {
      if (t === 14) chosen = f.autopilot.speed;
      if (t > 14) assert.ok(chosen < 241 * KT && f.autopilot.speed === chosen, 'manual speed retained');
    } });
  console.log('PASS', FDM, id, 'altitude capture, changing limits, hold and manual override');

  // An idle, slow descent used to remain over 4,000 ft high at 780 seconds.
  let usedDrag = false, lastDrag = 0;
  fly(spec, { from: 8800, tas: 218, to: 2900, knots: 195, seconds: 810, rate: 60,
    check(f, t) {
      if (f.speedbrake > .1) {
        usedDrag = true;
        lastDrag = t;
        assert.ok(f.altitude > 2900 && f.flapsIndex === 0 && f.gear < .02 && f.throttle < .25);
      }
      assert.equal(f.brakes, 0, 'airborne deceleration never applies the wheel brakes');
      if (t >= 780) assert.ok(Math.abs(f.altitude - 2900) < FT && f.speedbrake === 0);
    } });
  assert.ok(usedDrag && lastDrag < 760, id + ' used and stowed automatic spoilers');
  console.log('PASS', FDM, id, 'managed descent, speedbrake release and level-off');

  // A pilot command stows the automatic brake. Subsequent selections stay
  // manual, including after the autopilot is disconnected.
  const f = createFixedWingModel(spec, {});
  try {
    f.reset({ x: 0, z: 0, altitude: 6400, speed: 190, heading: 0 }, world);
    const route = createRoute();
    f.setRoute(route);
    route.setPosition(0, 0, 0);
    const wp = route.add(0, -150000, { alt: 1900 });
    route.setSpeed(wp.id, { ias: 200 * KT });
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
    f.step(0, input, world);
    const run = n => { for (let i = 0; i < n; i++) f.step(1 / 30, input, world); };
    f.command('autopilot');
    run(120);
    assert.ok(f.speedbrake > .8);
    f.command('speedbrake');
    run(300);
    assert.equal(f.speedbrake, 0);
    f.command('speedbrake');
    run(60);
    f.command('autopilot');
    run(60);
    assert.equal(f.autopilot.on, false);
    assert.equal(f.speedbrake, 1);
    f.command('speedbrake');
    run(60);
    assert.equal(f.speedbrake, 0);
    assert.ok(!f.crashed);
  } finally { f.dispose?.(); }
  console.log('PASS', FDM, id, 'manual speedbrake takeover');
}
