// A removed route approach or a turn before glide slope capture must
// not re-arm through the aircraft's own automatic gear extension.
import assert from 'node:assert/strict';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';
import { createFixedWingModel, FDM } from './fdm.mjs';
import { makeWorld } from './sim-worker-world.mjs';

const world = makeWorld('sf', 4);
const rw = findRunwayEnd(world.runways, 'KSFO 28R');
const env = { groundAt: () => 4 };
const start = {
  x: rw.x - 42000 * rw.dx, z: rw.z - 42000 * rw.dz,
  altitude: rw.elevation + 1740, speed: 147, heading: rw.course,
};
for (const id of ['a320neo', 'b737']) {
  const { default: spec } = await import('../src/aircraft/' + id + '/spec.js');
  for (const edit of ['heading', 'remove', 'clear', 'detach', 'remove-gs', 'rejoin']) {
    const f = createFixedWingModel(spec, {}), route = createRoute();
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: .5 };
    const ap = f.autopilot, step = () => f.step(1 / 30, input, world);
    try {
      f.reset(start, world);
      f.setAssist(true);
      f.setRoute(route);
      route.setPosition(start.x, start.z, start.heading);
      route.setApproach(rw, spec.category, env);
      f.step(0, input, world);
      f.command('autopilot');
      let done = false;
      const onSlope = () => ap.mode.includes('G/S');
      for (let i = 0; i < 30 * 360; i++) {
        step();
        if (edit === 'remove-gs' ? onSlope() : (ap.mode.endsWith(' APP') && f.gearHandleDown)) {
          for (let j = 0; j < 30; j++) step();
          done = true;
          break;
        }
      }
      assert.ok(done && ap.lnav && f.gearHandleDown);
      assert.equal(onSlope(), edit === 'remove-gs');
      const turning = edit === 'heading' || edit === 'rejoin';
      const before = f.heading, level = f.altitude;
      if (turning) input.roll = .62;
      else if (edit === 'detach') f.setRoute(null);
      else if (edit === 'clear') route.clear();
      else route.clearApproach();
      for (let i = 0; i < 30 * (edit === 'rejoin' ? 2 : 145); i++) {
        if (i === 420) input.roll = 0;
        step();
        assert.ok(ap.on && !f.crashed && !ap.lnav && /^HDG (CLB|DES|ALT)$/.test(ap.mode),
          [id, edit, i, ap.mode, f.altitude].join(' '));
      }
      if (edit === 'rejoin') {
        input.roll = 0;
        assert.ok(f.engageNav());
        let captured = false;
        for (let i = 0; i < 30 * 90; i++) { step(); captured ||= onSlope(); }
        assert.ok(captured && ap.lnav, 'explicit rejoin re-arms the selected approach');
      } else {
        if (turning) assert.ok(Math.abs((f.heading - before + 540) % 360 - 180) > 35);
        if (edit === 'remove-gs') assert.ok(Math.abs(ap.altitude - level) < 1, 'level at the current altitude');
        assert.ok(ap.mode === 'HDG ALT' && Math.abs(ap.altitude - f.altitude) < 3);
      }
    } finally { f.dispose?.(); }
  }
  console.log('PASS', FDM, id, 'late turn, approach removal, detachment and intentional rejoin');
}
