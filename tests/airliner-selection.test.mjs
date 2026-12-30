// Selections are made on the live Route used by the game and by its worker.
// Run in both JS and wasm to verify the host and the flight model agree.
import assert from 'node:assert/strict';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel, FDM } from './fdm.mjs';
const FT = .3048, KT = .514444;
const world = {
  getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] },
};

function testLeg(spec, { from = 16000, to = from, speed = 164, ias = 220, mach, start = 10, vector = false } = {}, test) {
  const f = createFixedWingModel(spec, {}), route = createRoute();
  try {
    f.reset({ x: 0, z: 0, altitude: from * FT, speed, heading: 0 }, world);
    f.setAssist(true);
    f.setRoute(route);
    route.setPosition(0, 0, 0);
    const wp = route.add(0, -320000, { alt: to * FT });
    if (mach) route.setSpeed(wp.id, { mach });
    else if (ias) route.setSpeed(wp.id, { ias: ias * KT });
    if (vector) Object.assign(wp, { fixedAlt: true, fixedSpd: true });
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
    f.step(0, input, world);
    f.command('autopilot');
    function run(seconds) {
      for (let i = 0; i < seconds * 30; i++) {
        f.step(1 / 30, input, world);
        assert.ok(f.autopilot.on && !f.crashed, spec.id + ' still flying');
      }
    }
    run(start);
    test(f, f.autopilot, route, wp, input, run);
  } finally {
    f.dispose?.();
  }
}

for (const id of ['a320neo', 'b737']) {
  const { default: spec } = await import('../src/aircraft/' + id + '/spec.js');
  testLeg(spec, {}, (f, ap, route, wp, input, run) => {
    function adjust() {
      const start = ap.altitude;
      input.pitch = 1;
      run(10);
      input.pitch = 0;
      run(20);
      assert.ok(Math.abs(ap.altitude - start - 100) < .01);
      return ap.altitude;
    }
    const selected = adjust();
    route.setSpeed(wp.id, { ias: 230 * KT });
    run(1);
    assert.equal(ap.altitude, selected, 'a speed edit preserves the selected altitude');
    const next = route.add(0, -480000, { alt: wp.alt });
    run(1);
    assert.equal(ap.altitude, selected, 'adding the next point');
    route.setAlt(next.id, 18000 * FT);
    route.move(wp.id, 100, wp.z);
    route.setDefaultAlt(12500 * FT);
    run(60);
    assert.equal(ap.altitude, selected, 'unrelated edits');
    assert.ok(ap.mode === 'NAV ALT' && Math.abs(f.altitude - selected) < 5 * FT);
    route.setAlt(wp.id, 18000 * FT);
    run(1);
    assert.equal(ap.altitude, 18000 * FT, 'editing the active target');
    adjust();
    route.remove(wp.id);
    run(1);
    assert.equal(ap.altitude, 18000 * FT, 'a new point takes priority even with the same planned altitude');
    route.setAlt(next.id, null);
    run(1);
    assert.equal(ap.altitude, 12500 * FT, 'newly inherited default');
    route.setDefaultAlt(15500 * FT);
    run(1);
    assert.equal(ap.altitude, 15500 * FT, 'changed active default');
    adjust();
    f.command('nav');
    run(1);
    assert.equal(ap.altitude, 15500 * FT, 'explicitly re-flying the route');
  });
  console.log('PASS', FDM, id, 'selected altitude survives unrelated route edits');

  // Speed in Mach yields a different IAS at every step. That does not mean
  // the pilot edited the route again. A real speed edit must still work.
  for (const mach of [null, .72]) {
    testLeg(spec, { from: 30000, to: 35000, speed: 215, ias: null, mach }, (f, ap, route, wp, input, run) => {
      const before = ap.speed, planned = f.nav.speed;
      input.throttle -= .15;
      run(1);
      const selected = ap.speed;
      assert.ok(Math.abs(selected - (before - 9)) < .01, 'lever sets an IAS on a Mach leg');
      route.add(0, -500000, { alt: 25000 * FT });
      run(25);
      assert.ok(Math.abs(f.nav.speed - planned) > .2);
      assert.equal(ap.speed, selected, 'manual selection survives Mach conversion');
      route.setSpeed(wp.id, { mach: .75 });
      run(1);
      assert.ok(Math.abs(ap.speed - f.nav.speed) < .01 && ap.speed !== selected);
      route.setSpeed(wp.id, { ias: 248 * KT });
      run(1);
      assert.equal(ap.speed, 248 * KT);
      input.throttle += .08;
      run(1);
      assert.notEqual(ap.speed, 248 * KT);
      route.setSpeed(wp.id, {});
      run(1);
      assert.ok(f.nav.spdAuto && Math.abs(ap.speed - f.nav.speed) < .01);
    });
  }
  console.log('PASS', FDM, id, 'manual speed on automatic and explicit Mach legs');

  for (const gear of [false, true]) {
    const ias = gear ? 320 : 260;
    testLeg(spec, { from: 6800, speed: 111, ias, start: 4 }, (f, ap, route, wp, input, run) => {
      f.command(gear ? 'gear' : 'flapsDown');
      run(22);
      assert.ok((gear ? f.gear > .99 : f.flapsIndex > 0) && ap.speed / KT < ias - 5);
      input.roll = .48;
      run(2);
      input.roll = 0;
      run(26);
      assert.ok(!ap.lnav && ap.speed / KT < ias - 5, 'HDG observes the current limit');
      f.command(gear ? 'gear' : 'flapsUp');
      run(91);
      assert.ok(!ap.lnav && !f.flapsIndex && f.gear < .02);
      assert.equal(ap.speed, ias * KT, 'HDG recovers the original request');
      assert.ok(Math.abs(f.altitude - 6800 * FT) < 6 * FT);
    });
  }
  testLeg(spec, { from: 6800, speed: 111, ias: 260, start: 3 }, (f, ap, route, wp, input, run) => {
    input.throttle += .08;
    run(1);
    const manual = ap.speed;
    f.command('flapsDown');
    run(18);
    assert.ok(manual > 265 * KT && ap.speed <= f.vSpeeds.vfe - 9.9 * KT, 'display the actual limited speed');
    input.roll = .48;
    run(1);
    input.roll = 0;
    f.command('flapsUp');
    run(28);
    assert.equal(ap.speed, manual, 'retain a manual request through both the limit and the turn');
  });
  console.log('PASS', FDM, id, 'temporary flap and gear limits during the turn to HDG');

  // Simulate K over an automatic deployment. The key starts as a toggle.
  // Crossing the long-press threshold applies, then a release always stows.
  testLeg(spec, { from: 22000, to: 8000, speed: 190, ias: 200 }, (f, ap, route, wp, input, run) => {
    assert.ok(f.speedbrake > .5);
    f.command('speedbrake');
    run(.5);
    f.command('speedbrakeHold');
    f.command('speedbrakeHold');
    run(.5);
    assert.equal(f.speedbrake, 1, 'held over automatic deployment');
    f.command('speedbrakeRelease');
    f.command('speedbrakeRelease');
    run(1);
    assert.equal(f.speedbrake, 0, 'release is idempotent even during an automatic descent');
    f.command('autopilot');
    f.step(1 / 30, input, world);
    assert.ok(!ap.on && !f.speedbrake, 'no latched brake on disconnect');
    f.command('speedbrake');
    f.step(1 / 30, input, world);
    assert.equal(f.speedbrake, 1);
    f.command('speedbrakeHold');
    f.command('speedbrakeRelease');
    f.step(1 / 30, input, world);
    assert.equal(f.speedbrake, 0, 'manual release');
  });
  console.log('PASS', FDM, id, 'holding and releasing the manual speedbrake');
}

// Only both fixed constraints describe an automatic route vector. A manually
// entered waypoint and a pilot's altitude selection still command a prompt
// descent even when a distant fix leaves ample time to descend more slowly.
const {default: a350} = await import('../src/aircraft/a350/spec.js');
for (const vector of [false, true]) {
  testLeg(a350, { to: 12000, vector, start: 25 }, (f, ap, route, wp, input, run) => {
    assert.ok(ap.lnav && ap.athr && ap.altitude === wp.alt);
    const selected = ap.altitude;
    if (vector) assert.ok(f.verticalSpeed > -2, 'paced descent on an automatic leg');
    else assert.ok(f.verticalSpeed < -5, 'manual waypoint');
    input.pitch = -1;
    run(10);
    input.pitch = 0;
    run(10);
    assert.ok(Math.abs(ap.altitude - selected + 100) < .01);
    assert.ok(f.verticalSpeed < -5, 'pilot altitude select overrides vector pacing');
  });
}
console.log('PASS', FDM, 'A350 pilot descent and generated crossing constraints');
