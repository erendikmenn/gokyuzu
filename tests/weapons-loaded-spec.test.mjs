// The flight with stores (src/weapons/loaded-spec.js): the aircraft's own data stays as it was, the loaded one is heavier and slower.
import { loadedSpec } from '../src/weapons/loaded-spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
const IDLE = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, trim: 0 }, WORLD = {
  getGroundHeight: () => 0, getGroundNormal: (x, z, out) => out.set(0, 1, 0), getSurface: () => ({ type: 'runway' }), isWater: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
const LOAD = { mass: 1900, drag: 0.35, fuel: 2200 };

for (const id of ['f16', 'f4', 'kaan']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, before = JSON.stringify(spec);
  check(loadedSpec(spec, null) === spec && loadedSpec(spec, {}) === spec, `${id}: nothing carried, the same data`);
  const heavy = loadedSpec(spec, LOAD);
  check(JSON.stringify(spec) === before, `${id}: the aircraft's own data is untouched`);
  const fly = (s) => {
    const f = createFixedWingModel(s, {});
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 220 }, WORLD, { gearDown: false, flapIndex: 0, approach: false, throttle: 0 });
    return f;
  };
  const a = fly(spec), b = fly(heavy);
  check(Math.abs(b.mass - a.mass - LOAD.mass - LOAD.fuel) < 1, `${id}: ${Math.round(b.mass - a.mass)} kg heavier`);
  check(Math.abs(b.fuel - a.fuel - LOAD.fuel) < 1, `${id}: the tanks' fuel is there to burn`);
  check(b.I.roll > a.I.roll && b.I.pitch > a.I.pitch, `${id}: slower to turn about its axes`);
  const run = (f) => { const v = f.velocity.length(); for (let i = 0; i < 600; i++) f.step(1 / 60, IDLE, WORLD); return v - f.velocity.length(); };
  const c = fly(loadedSpec(spec, { drag: 0.35 })), clean = run(a), dirty = run(c);
  check(dirty > clean, `${id}: idle for 10 s, drag alone costs more speed (${clean.toFixed(1)} → ${dirty.toFixed(1)} m/s)`);
}
if (failed) process.exit(1);
