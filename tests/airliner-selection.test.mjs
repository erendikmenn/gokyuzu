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

function testLeg(spec, { from = 16000, to = from, speed = 164, ias = 220, mach } = {}, test) {
  const f = createFixedWingModel(spec, {}), route = createRoute();
  try {
    f.reset({ x: 0, z: 0, altitude: from * FT, speed, heading: 0 }, world);
    f.setAssist(true);
    f.setRoute(route);
    route.setPosition(0, 0, 0);
    const wp = route.add(0, -320000, { alt: to * FT });
    if (mach) route.setSpeed(wp.id, { mach });
    else if (ias) route.setSpeed(wp.id, { ias: ias * KT });
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
    f.step(0, input, world);
    f.command('autopilot');
    function run(seconds) {
      for (let i = 0; i < seconds * 30; i++) {
        f.step(1 / 30, input, world);
        assert.ok(f.autopilot.on && !f.crashed, spec.id + ' still flying');
      }
    }
    run(10);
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
}
