// The flight with stores (src/weapons/loaded-spec.js): the aircraft's own data stays as it was, the loaded one is heavier and slower.
import { loadedSpec } from '../src/weapons/loaded-spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { flightLoad, overweight, readLoad } from '../src/weapons/carry.js';

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
const IDLE = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, trim: 0 }, WORLD = {
  getGroundHeight: () => 0, getGroundNormal: (x, z, out) => out.set(0, 1, 0), getSurface: () => ({ type: 'runway' }), isWater: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
const LOAD = { mass: 1900, drag: 0.35, fuel: 2200 };

for (const id of ['f16', 'f4', 'kaan', 'f22', 'f35']) {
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
  check(heavy.mass.empty === spec.mass.empty + LOAD.mass, `${id}: with dry tanks the stores still weigh`);
  check(Math.abs((heavy.aero.CD0Mach.y[0] - spec.aero.CD0Mach.y[0]) * spec.wingArea - LOAD.drag) < 1e-9, `${id}: at low speed the drag area of the stores, no more`);
  check(b.vSpeeds.vr > a.vSpeeds.vr, `${id}: lifts off faster (${(a.vSpeeds.vr / 0.5144).toFixed(0)} → ${(b.vSpeeds.vr / 0.5144).toFixed(0)} kt)`);
  check(b.I.roll > a.I.roll && b.I.pitch > a.I.pitch, `${id}: slower to turn about its axes`);
  const run = (f) => { const v = f.velocity.length(); for (let i = 0; i < 600; i++) f.step(1 / 60, IDLE, WORLD); return v - f.velocity.length(); };
  const c = fly(loadedSpec(spec, { drag: 0.35 })), clean = run(a), dirty = run(c);
  check(dirty > clean, `${id}: idle for 10 s, drag alone costs more speed (${clean.toFixed(1)} → ${dirty.toFixed(1)} m/s)`);
}
// the F-4E's top Mach at 36,000 ft and 19,403 kg with its drop tanks, as docs/aircraft/f4-veri.md (section 4) gives it
const F4 = (await import('../src/aircraft/f4/spec.js')).default, FT36 = 10973, SOUND = 295.07;
for (const [text, top] of [['3:aim7,4:aim7,5:tank600,6:aim7,7:aim7', 1.85], ['1:tank370,3:aim7,4:aim7,6:aim7,7:aim7,9:tank370', 1.78], ['1:tank370,3:aim7,4:aim7,5:tank600,6:aim7,7:aim7,9:tank370', 1.61]]) {
  const load = flightLoad('f4', readLoad('f4', text)), f = createFixedWingModel(loadedSpec(F4, load), {});
  f.reset({ x: 0, z: 0, heading: 0, altitude: FT36, speed: top * SOUND }, WORLD, { mass: 19403, fuel: 3000 }); f.command('unlimitedFuel');
  for (let i = 0; i < 14400; i++) f.step(1 / 60, { ...IDLE, throttle: i < 5 ? 0.5 : 1, pitch: Math.max(-1, Math.min(1, (FT36 - f.position.y) * 0.004 - f.verticalSpeed * 0.02)) }, WORLD);
  check(Math.abs(f.mach - top) < 0.04, `f4 with ${text}: Mach ${f.mach.toFixed(2)}, ${top} expected`);
  // the weight limit counts the fuel in the tanks
  check(overweight({ mass: { typical: 20000, mtow: 20000 + load.mass + load.fuel - 10 } }, 'f4', readLoad('f4', text)) === 10, `f4 with ${text}: 10 kg too heavy, tank fuel counted`);
}
if (failed) process.exit(1);
