// The F-35A's published figures (sources in src/aircraft/f35/spec.js) against the flight model. The acceleration, the top
// speeds, the roll and the pulls are flown; sustained turn, approach speed and range follow from the model's own force
// balance. Not checked: the Mach 1.2 dash without afterburner [B] (the model stops at Mach 1.01).
import assert from 'node:assert/strict';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { casFromTas, isa, tasFromCas } from '../src/flight/fixedwing-atmosphere.js';
import spec from '../src/aircraft/f35/spec.js';

const KT = .514444, G = 9.80665, DEG = 180 / Math.PI, dt = 1 / 60;
const world = {
  runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
const input = o => ({ pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0, ...o });
function start(altitude, speed, options) {
  const f = createFixedWingModel(spec, { contacts: spec.contacts });
  f.reset({ x: 0, z: 0, heading: 0, altitude, speed }, world, { throttle: 1, ...options });
  return f;
}
function fly(f, inp, seconds, each = () => {}) {
  for (let t = dt; t < seconds; t += dt) {
    f.step(dt, inp, world);
    if (each(t) === false) break;
  }
  return f;
}
const report = [];
function within(what, value, low, high, source) {
  assert.ok(value >= low && value <= high, `${what}: ${value} outside ${low}…${high} (${source})`);
  report.push(`${what} ${value.toFixed(2)} (${source})`);
}

// Two AIM-120 (about 160 kg each) on top of the flown weight; two 2,000 lb bombs more for the acceleration.
const fighting = spec.mass.typical + 320, loaded = fighting + 1850;
const p = spec.published;

{ // Mach 0.8 → 1.2 at 30,000 ft
  const f = start(9144, .77 * isa(9144).a, { mass: loaded });
  let from, to;
  fly(f, input(), 150, t => {
    if (!from && f.mach >= .8) from = t;
    if (f.mach >= 1.2) { to = t; return false; }
  });
  assert.ok(Math.abs(f.altitude - 9144) < 60);
  within('Mach 0.8 to 1.2 at 30,000 ft, s', to - from, p.transonicSeconds * .92, p.transonicSeconds * 1.08, 'published 63.9');
}

{ // sustained turn: the load factor at which drag takes all of the thrust
  const h = 4572, M = .8, air = isa(h), f = start(h, M * air.a, { mass: fighting });
  fly(f, input(), 3);
  f.pp.limits(h, M, air.sigma);
  const q = .5 * air.rho * (M * air.a) ** 2 * spec.wingArea, thrust = f.pp.st.twet;
  let n = 1;
  for (; n < 9; n += .01) {
    const CL = n * f.mass * G / q, alpha = f.fcs.st.alphaForCL(CL);
    const CD = f.aero.drag({ ...f._aeroSt, alpha, beta: 0, CL, M, phiGE: 1, gear: 0, spoilers: 0, speedbrake: 0 }, {});
    if (thrust * Math.cos(alpha) < CD * q) break;
  }
  within('Sustained g at Mach 0.8, 15,000 ft', n, p.sustainedG - .2, p.sustainedG + .3, 'published 4.6');
}

function top(altitude, throttle, mach) {
  const f = start(altitude, mach * isa(altitude).a, { throttle });
  let last = f.mach, at = 0;
  fly(f, input({ throttle }), 600, t => {
    if (t - at < 10) return;
    if (Math.abs(f.mach - last) < .002) return false;
    [last, at] = [f.mach, t];
  });
  return f;
}
within('Top Mach at 12 km', top(12000, 1, 1.4).mach, p.maxMach - .03, p.maxMach + .08, 'published 1.6');
const low = top(300, 1, .95);
within('Top speed at sea level, KCAS', casFromTas(low.airspeed, low.altitude) / KT, 640, p.maxKcas + 10, 'limit 700');
within('Mach at 30,000 ft without afterburner', top(9144, spec.abDetent, .8).mach, .96, 1.1, 'specified ≥ 0.96');
assert.equal(Math.round(spec.limits.vmo / KT), p.maxKcas);
assert.equal(spec.limits.mmo, p.maxMach);

{ // on speed: gear and flaps down, 13° of angle of attack (the report gives no weight: taken with under 40 % of the fuel)
  const f = start(300, 80, { mass: 16700, gearDown: true, flapIndex: spec.landingFlapIndex, throttle: .5 });
  fly(f, input({ throttle: .5 }), 1);
  const speed = Math.sqrt(2 * f.mass * G / (isa(0).rho * spec.wingArea * f.aero.CL(13 / DEG, f.lp))) / KT;
  within('Approach speed at 13°, KCAS', speed, p.onSpeedKcas - 6, p.onSpeedKcas + 6, 'published about 152');
}

{ // ceiling: still climbing at 50,000 ft
  const f = start(p.serviceCeiling, 1.2 * isa(p.serviceCeiling).a, { throttle: 1 });
  fly(f, input(), 3);
  const climb = (f.pp.st.thrust - f.ad.qbar * spec.wingArea * f.cd.CD) * f.airspeed / (f.mass * G);
  assert.ok(climb > 2.5, 'climb rate at 50,000 ft: ' + climb);
}

{ // cruise on the internal fuel, 10 % kept
  const h = 10668, M = .8, V = M * isa(h).a, q = .5 * isa(h).rho * V * V * spec.wingArea;
  const f = fly(start(h, V, { throttle: .6 }), input({ throttle: .6 }), 1), empty = spec.mass.empty + 250;
  let m = empty + spec.mass.fuelCapacity, range = 0;
  while (m > empty + .1 * spec.mass.fuelCapacity) {
    const CL = m * G / q, alpha = f.fcs.st.alphaForCL(CL);
    const drag = q * f.aero.drag({ ...f._aeroSt, alpha, beta: 0, CL, M, phiGE: 1, gear: 0, spoilers: 0, speedbrake: 0 }, {});
    m -= drag * spec.engine.tsfc * (1 + spec.engine.tsfcMach * M) * 10;
    range += V * .01;
  }
  within('Range, km', range, p.rangeKm, p.rangeKm * 1.4, 'published over 2,200');
}

{ // limits of the control laws: 9 g, 50°, 3 g with the gear down, 200 °/s
  const v = kt => tasFromCas(kt * KT, 3000);
  let g = 0;
  const fast = start(3000, v(480));
  fly(fast, input({ pitch: 1 }), 4, () => { g = Math.max(g, fast.gForce); });
  within('Full aft at 480 KCAS, g', g, 8.5, 9.4, 'published 9');
  let alpha = 0;
  const slow = start(3000, v(180));
  fly(slow, input({ pitch: 1 }), 6, () => { alpha = Math.max(alpha, slow.aoa); });
  within('Full aft at 180 KCAS, degrees', alpha, 45, 51.5, 'published 50');
  g = 0;
  const gear = start(3000, v(260), { gearDown: true });
  fly(gear, input({ pitch: 1 }), 3, () => { g = Math.max(g, gear.gForce); });
  within('Full aft with the gear down, g', g, 2.2, 3.3, 'published 3');
  let roll = 0;
  const rolling = start(3000, v(400));
  fly(rolling, input({ roll: 1 }), 2, () => { roll = Math.max(roll, Math.abs(rolling.ad.p) * DEG); });
  within('Full stick roll, degrees per second', roll, 180, 215, 'published around 200');
}
console.log('PASS F-35A flight model against published figures\n  ' + report.join('\n  '));
