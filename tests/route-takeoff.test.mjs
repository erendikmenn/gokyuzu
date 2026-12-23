// "Rotayı uç" just after an assisted takeoff used to give back control
// immediately on some aircraft. Exercise the real route and both engines.
//   node tests/route-takeoff.test.mjs
//   GK_FDM=wasm node tests/route-takeoff.test.mjs
import assert from 'node:assert/strict';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel, FDM } from './fdm.mjs';

function takeoff(spec, field, rate) {
  const world = {
    getGroundHeight: () => field, isWater: () => false, isOnRunway: () => true,
    getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] },
  };
  const f = createFixedWingModel(spec, {});
  const name = `${spec.id} · ${rate} Hz · ${field} m`;
  try {
    const route = createRoute();
    route.setPosition(0, 0, 0);
    route.add(0, -12800, { alt: field + 1250 });
    route.add(14000, -12800, { alt: field + 1950 });
    f.setRoute(route);
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    f.setAssist(true);
    const input = { pitch: 0, roll: 0, yaw: 0, throttle: .5, brake: 1 };
    const dt = 1 / rate;
    f.step(0, input, world);
    let engaged = false;
    let nextLeg = Infinity, turnAltitude;
    for (let t = 0; t < 190 && t < nextLeg + 12; t += dt) {
      if (t > 9) { input.brake = 0; input.throttle = 1; }
      if (!engaged) {
        if (!f.onGround && f.agl > 12) input.pitch = 0;
        else if (f.ias >= f.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + 1.8 * dt);
        if (!f.onGround && f.agl > 75) {
          if (f.gearHandleDown) f.command('gear');
          f.command('autopilot');
          engaged = true;
        }
      }
      f.step(dt, input, world);
      if (route.active === 1 && nextLeg === Infinity) {
        nextLeg = t;
        turnAltitude = f.altitude;
      }
      if (f.crashed || (engaged && !f.autopilot.on)) break;
    }
    assert.ok(engaged && f.autopilot.on && f.autopilot.lnav && !f.crashed, name + ' kept the selected route');
    assert.ok(route.active === 1 && nextLeg + 12 < 190, name + ' followed the next climb target');
    assert.ok(turnAltitude > field + 75 && f.altitude > turnAltitude, name + ' climbed on both legs');
    if (spec.category === 'airliner') {
      assert.equal(f.flapsIndex, 0, name + ' retracted departure flaps');
      assert.ok(f.flaps < .01 && f.slats < .01, name + ' finished the flap and slat travel');
      assert.ok(f.autopilot.speed > 245 * .514444, name + ' released the takeoff speed limit');
    }
    f.command('autopilot');
    f.step(dt, input, world);
    assert.equal(f.autopilot.on, false, name + ' still allows manual takeover');
  } finally { f.dispose?.(); }
}

let count = 0;
for (const { id, category } of AIRCRAFT) {
  if (category === 'helicopter') continue;
  const { default: spec } = await import(`../src/aircraft/${id}/spec.js`);
  takeoff(spec, 90, 60);
  takeoff(spec, 950, 30);
  count += 2;
}
console.log(`PASS ${FDM} ${count} takeoffs, first route legs and manual takeover`);
