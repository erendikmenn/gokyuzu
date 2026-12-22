// F-4E 2020 Terminator against the published figures of docs/aircraft/f4-veri.md ([K..] = its sources), flown on the
// flight model: approach and stall speeds, take-off, landing, level speed, climb, sustained and full-stick turns, roll,
// fuel flow, and the autopilot's altitude and heading capture. Every row says what the reference is: "published", "read"
// (off a chart), "derived" (computed from published numbers) or "estimate" (no figure in the document).
//   node tests/f4.test.mjs            the JS model
//   GK_FDM=wasm node tests/f4.test.mjs   the Rust core
// The handling checks shared with the other fighters are in fixedwing, assist, autopilot-energy-* and refuel-join.
import { createFixedWingModel, FDM } from './fdm.mjs';
import { isa, tasFromCas } from '../src/flight/fixedwing-atmosphere.js';

const spec = (await import('../src/aircraft/f4/spec.js')).default;
const KT = 0.514444, DEG = 180 / Math.PI, G = 9.80665, ELEV = 4, HZ = 60;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ends = [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }];
const world = {
  runways: { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV, ends }] }] },
  getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
const rows = [];
/** One figure against its reference: within ±tol (a fraction), or inside [lo, hi]. */
function figure(name, value, ref, unit, kind, digits = 0) {
  const [lo, hi] = Array.isArray(ref) ? ref : [ref.is * (1 - ref.tol), ref.is * (1 + ref.tol)];
  const say = Array.isArray(ref) ? `${lo}–${hi}` : `${ref.is} ±${Math.round(ref.tol * 100)} %`;
  rows.push({ name, ok: value >= lo && value <= hi, detail: `${value.toFixed(digits)} ${unit} (${kind}: ${say})` });
}
// room below for flights at sea level
const deep = { ...world, getGroundHeight: () => -3000 };
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const near = (is, tol) => ({ is, tol });

const input = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
const air = (o, at, opts) => { const f = createFixedWingModel(spec, {}); f.reset({ x: 0, z: 0, heading: 0, ...at }, deep, { gearDown: false, flapIndex: 0, approach: false, ...opts }); return [f, input(o)]; };
function fly(f, inp, secs, each, w = deep) {
  f.step(0, inp, w);
  for (let i = 0; i < secs * HZ && !f.crashed; i++) { if (each && each(i / HZ) === false) break; f.step(1 / HZ, inp, w); }
}
// (attitude rates from the published attitude: the Rust core has no inner state to read)
const last = new WeakMap();
const rates = (f) => { const p = last.get(f) || f, r = { q: (f.pitch - p.pitch) * HZ, p: (((f.roll - p.roll + 540) % 360) - 180) * HZ }; last.set(f, { pitch: f.pitch, roll: f.roll }); return r; };
const attitude = (f, pitch, k = 0.12) => clamp(k * (pitch - f.pitch) - 0.12 * rates(f).q, -1, 1);

// (the game lowers a fighter's flaps with its gear: without flaps means gear up)
// ---- approach: 19.2 units ("on speed") with slats and flaps, gear down [K1]; 19 units = 11.7° [K3], ≈ 0.95° a unit [K16]
{
  const table = [[13608, 136], [16329, 149], [19051, 160.5], [20865, 168]], aoa = [], vapp = [];
  const level = (mass, kt, flapIndex) => {
    const [f, inp] = air({ throttle: 0.5 }, { altitude: 300, speed: tasFromCas(kt * KT, 300) }, { mass, gearDown: flapIndex > 0, flapIndex, throttle: 0.5 });
    let I = 0.5;
    fly(f, inp, 40, () => { const e = (kt * KT - f.ias) / 60; I = clamp(I + e * 0.05, 0, 1); inp.throttle = clamp(I + e * 6, 0, 0.9); });
    return f;
  };
  for (const [mass, kt] of table) {
    const f = level(mass, kt, 1);
    aoa.push(f.aoa); vapp.push(Math.abs(f.vSpeeds.vapp / KT - kt));
  }
  figure('Approach, 13.6 / 16.3 / 19.1 / 20.9 t at 136 / 149 / 160.5 / 168 kt: lowest AoA', Math.min(...aoa), [10.9, 12.9], '°', 'published, 19.2 units ≈ 11.9°', 1);
  figure('  … highest AoA', Math.max(...aoa), [10.9, 12.9], '°', 'published, 19.2 units ≈ 11.9°', 1);
  figure('  … the game\'s VAPP against the table, largest difference', Math.max(...vapp), [0, 4.5], 'kt', 'published', 1);
  figure('Approach without flaps, 16.3 t at 159 kt: AoA', level(16329, 159, 0).aoa, [10.9, 13.3], '°', 'read, 19.2 units ≈ 11.9°', 1);
  const f = level(16329, 149, 1);
  const thrust = f.engines.reduce((n, e) => n + e.thrust, 0);
  figure('Approach drag coefficient, gear and flaps down', thrust * Math.cos(f.aoa / DEG) / (0.6125 * f.ias ** 2 * spec.wingArea), near(0.242, 0.12), '', 'published [K3], α 11.7°', 3);
}
// ---- 1 g stall: the lowest speed at which level flight can be held with idle thrust
for (const [flapIndex, ref, how] of [[1, 130, 'derived: approach CL × the slatted wing\'s CL(24°) / CL(12°) [K1][K2]'], [0, 137, 'derived: less the flaps\' ΔCL']]) {
  const h0 = 3000, [f, inp] = air({}, { altitude: h0, speed: tasFromCas(170 * KT, h0) }, { mass: 16329, gearDown: flapIndex > 0, flapIndex, throttle: 0 });
  let low = Infinity, base = f.pitch;
  fly(f, inp, 120, (t) => {
    const e = clamp((h0 - f.altitude) * 0.1, -3, 3) - f.verticalSpeed;
    base = clamp(base + e * 0.3 / 60, -5, 30); inp.pitch = attitude(f, base + clamp(e, -3, 3));
    if (t > 3 && (f.stalled || Math.abs(f.altitude - h0) > 15)) return false;
    low = Math.min(low, f.ias / KT);
  });
  figure(`1 g stall, ${flapIndex ? 'slats and flaps' : 'slats only'}, 16.3 t`, low, near(ref, 0.07), 'kt', how);
}
// ---- take-off, MAX, no wind
{
  const run = (mass) => {
    const f = createFixedWingModel(spec, {}); f.reset({ x: 0, z: 0, heading: 0 }, world, { mass });
    const inp = input({ throttle: spec.abDetent, brake: 1 }), r = {};
    fly(f, inp, 12, () => f.engines[0].n1 <= 0.97, world);
    inp.brake = 0; inp.throttle = 1; const z0 = f.position.z;
    let pull = false;
    fly(f, inp, 60, () => {
      if (!pull && f.ias >= f.vSpeeds.vr) pull = true;
      if (pull) inp.pitch = f.onGround && f.pitch < 10 ? Math.min(1, inp.pitch + 0.03) : attitude(f, 12, 0.2);     // 10–12° [K1]
      if (!r.roll && !f.onGround && f.agl > 0.3) { r.roll = z0 - f.position.z; r.off = f.ias / KT; }
      if (f.agl > 15.24) { r.over = z0 - f.position.z; return false; }
    }, world);
    return r;
  };
  // the T.O. pulls the stick right back early: the speed at which the nose wheel then leaves the runway
  const nose = (mass) => {
    const f = createFixedWingModel(spec, {}); f.reset({ x: 0, z: 0, heading: 0 }, world, { mass });
    let v = 0; const p0 = f.pitch, inp = input({ throttle: 1 });
    fly(f, inp, 40, (t) => { if (f.ias > 80 * KT) inp.pitch = 1; if (f.pitch > p0 + 1) { v = f.ias / KT; return false; } }, world);
    return v;
  };
  const a = run(19051), b = run(21243);
  figure('Take-off run, MAX, 19.1 t', a.roll, near(533, 0.12), 'm', 'published [K1]');
  figure('  … over 15 m', a.over, near(808, 0.15), 'm', 'published [K1]');
  figure('Take-off run, MAX, 21.2 t', b.roll, near(759, 0.25), 'm', 'published, F-4J without slats [K5]');
  figure('  … over 15 m', b.over, near(1122, 0.2), 'm', 'published, F-4J without slats [K5]');
  figure('Nose wheel off, full aft stick, 19.1 t', nose(19051), near(125, 0.05), 'kt', 'derived: 112 kt at 33 % MAC, 131 at 27 %, here 29 % [K1]');
  figure('Lift-off, 19.1 t', a.off, near(157, 0.05), 'kt', 'derived: 148 kt at 33 % MAC, 162 at 27 %, here 29 % [K1]');
}
// ---- landing roll, 16.1 t, brakes on the main wheels. No drag chute in the game: 884 m [K5] does not say whether one was
// used; the 2020's plate gives 1,120 m for the landing [K9]
{
  // touched down at the approach speed, without a flare, as the crews do [K1]; both brakes once the nose wheel is down
  const v0 = 149 * Math.sqrt(16102 / 16329) * KT, f = createFixedWingModel(spec, {}), inp = input({});
  f.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 3, speed: v0 }, world, { mass: 16102, approach: true, throttle: 0 }); f.pendingThrottle = null;
  let at = null, v = 0, sink = 0;
  f.on('touchdown', (e) => { if (at === null) { at = f.position.z; v = f.ias / KT; sink = -e.verticalSpeed; } });
  fly(f, inp, 60, () => { if (at !== null) { inp.brake = f.pitch < 1 ? 1 : 0; if (f.groundSpeed < 0.5) return false; } }, world);
  figure(`Landing roll, 16.1 t, from ${v.toFixed(0)} kt (${(sink * 196.85).toFixed(0)} ft/min)`, at - f.position.z, [750, 1120], 'm', 'published: 884 m, F-4J [K5]; 1,120 m, plate [K9]');
}
// ---- level speed and climb
{
  const top = (altitude, mach, throttle, secs) => {
    const [f, inp] = air({ throttle }, { altitude, speed: mach * isa(altitude).a }, { mass: 19403, throttle });
    let last = f.mach;
    fly(f, inp, secs, (t) => { if (t > 5 && Math.round(t * HZ) % 600 === 0) { if (Math.abs(f.mach - last) < 0.0015) return false; last = f.mach; } });
    return f.mach;
  };
  figure('Level speed, 11 km, MAX, 19.4 t', top(11000, 1.3, 1, 500), near(2.04, 0.04), 'Mach', 'read [K1]', 2);
  figure('Level speed, sea level, MAX', top(150, 0.95, 1, 200), [1.0, 1.12], 'Mach', 'read [K1]: M1.0–1.1', 2);
  figure('Level speed, sea level, MIL', top(150, 0.92, spec.abDetent, 200), [0.93, 0.99], 'Mach', 'read [K1]: M0.95–0.98', 2);
  // specific excess power in level flight at 18,778 kg
  let best = 0;
  for (const m of [0.55, 0.6, 0.65, 0.7, 0.75]) {     // (it gains M0.25 until the afterburners have lit)
    const [f, inp] = air({ throttle: 1 }, { altitude: 60, speed: m * isa(60).a }, { mass: 18778, throttle: 1 });
    let e0 = 0; const E = () => f.altitude + (f.velocity.x ** 2 + f.velocity.y ** 2 + f.velocity.z ** 2) / 2 / G;
    fly(f, inp, 7, (t) => { if (Math.abs(t - 6) < 0.5 / HZ) e0 = E(); });
    best = Math.max(best, E() - e0);
  }
  figure('Climb rate, sea level, MAX, 18.8 t', best, near(209.6, 0.06), 'm/s', 'published [K5]');
  const [f, inp] = air({ throttle: 1 }, { altitude: 10, speed: 0.85 * isa(0).a }, { mass: 21243, throttle: 1 });
  const at = {};
  fly(f, inp, 120, (t) => {
    // the climb schedule: M0.9, by the pitch attitude
    inp.pitch = attitude(f, clamp(38 + (f.mach - 0.9) * 400, 5, 55), 0.06);
    for (const h of [6096, 9144]) if (!at[h] && f.altitude > h) at[h] = t / 60;
    return !at[9144];
  });
  figure('Time to 6,096 m, MAX, 21.2 t', at[6096], near(0.62, 0.15), 'min', 'published [K5]', 2);
  figure('Time to 9,144 m', at[9144], near(1.10, 0.15), 'min', 'published [K5]', 2);
}
// ---- turns
{
  /** A level turn flown at load factor n for 4 s: the excess power over its last 2 s (m/s) and the mean n. */
  const turn = (mach, altitude, n) => {
    const [f, inp] = air({ throttle: 1 }, { altitude, speed: mach * isa(altitude).a }, { mass: 19403, throttle: 1 });
    const E = () => f.altitude + (f.velocity.x ** 2 + f.velocity.y ** 2 + f.velocity.z ** 2) / 2 / G;
    let I = 0, e0 = 0, sum = 0, k = 0;
    fly(f, inp, 7, (t) => {
      const bank = Math.acos(Math.min(1, 1 / n)) * DEG, e = clamp(t / 2, 0, 1) * (n - 1) + 1 - f.gForce;
      inp.roll = clamp(0.05 * (bank - f.roll) - 0.02 * rates(f).p, -1, 1);
      if (Math.abs(bank - f.roll) < 15) { I = clamp(I + e * 0.012, 0, 1); inp.pitch = clamp(I + e * 0.08, 0, 1); }
      if (t >= 5) { if (!k) e0 = E(); sum += f.gForce; k++; }
    });
    return { ps: (E() - e0) / (k / HZ), n: sum / k, v: f.airspeed };
  };
  for (const [mach, h, n, rate] of [[0.8, 0, 7.3, 14.8], [0.89, 3048, 5.9, 11.2], [0.85, 6096, 4.2, 8.5], [0.93, 10668, 2.3, 4.2]]) {
    const a = turn(mach, h, n * 0.88), b = turn(mach, h, n * 1.02);
    const held = a.n + (b.n - a.n) * a.ps / (a.ps - b.ps), V = mach * isa(h).a;
    figure(`Sustained turn, ${h === 0 ? 'sea level' : `${h.toLocaleString('en')} m`}, M${mach}`, held, near(n, 0.08), 'g', 'read [K1]', 2);
    figure('  … turn rate', G * Math.sqrt(held * held - 1) / V * DEG, near(rate, 0.1), '°/s', 'read [K1]', 1);
  }
  const pull = (mach, altitude, mass) => {
    const [f, inp] = air({ throttle: 1 }, { altitude, speed: mach * isa(altitude).a }, { mass, throttle: 1 });
    let sum = 0, k = 0; fly(f, inp, 4.5, (t) => { inp.pitch = Math.min(1, t / 0.7); if (t > 2.5) { sum += f.gForce; k++; } }); return sum / k;
  };
  figure('Full aft stick, M2, 15,240 m', pull(2, 15240, 19403), near(3.5, 0.15), 'g', 'published [K1]', 2);
  figure('Full aft stick, M1.5, 11,000 m', pull(1.5, 11000, 19403), near(5, 0.15), 'g', 'published [K1]', 2);
  figure('Full aft stick, M0.85, 1,000 m, 19.1 t: the limit', pull(0.85, 1000, 19051), near(7.6, 0.06), 'g', 'read [K1], structural limit', 2);
}
// ---- roll rate (no figure in the document)
{
  const [f, inp] = air({ throttle: 0.8 }, { altitude: 3000, speed: tasFromCas(400 * KT, 3000) }, { throttle: 0.8 });
  let most = 0; fly(f, inp, 2.5, () => { inp.roll = 1; most = Math.max(most, rates(f).p); });
  figure('Roll rate, full stick, 400 kt', most, [170, 225], '°/s', 'derived from Clδa / Clp [K3]');
}
// ---- fuel flow (idle: published; MIL and MAX: the document has no SFC)
{
  const flow = (throttle, secs) => {
    const f = createFixedWingModel(spec, {}); f.reset({ x: 0, z: 0, heading: 0 }, world, {}); const inp = input({ throttle, brake: 1 });
    let m0 = 0; fly(f, inp, secs, (t) => { if (Math.abs(t - secs + 4) < 0.5 / HZ) m0 = f.fuel; }, world); return (m0 - f.fuel) / 4 * 3600;
  };
  figure('Fuel flow at idle, per engine', flow(0, 12) / 2, [363, 680], 'kg/h', 'published [K16]');
  figure('Fuel flow, MIL, static, both engines', flow(spec.abDetent, 14), near(8000, 0.15), 'kg/h', 'estimate: 0.84 lb/lbf/h, installed thrust');
  figure('Fuel flow, MAX, static, both engines', flow(1, 14), near(31900, 0.15), 'kg/h', 'estimate: 1.965 lb/lbf/h; MAX ≈ 4 × the MIL gauge [K16]');
}
// ---- autopilot: altitude and heading together, reached and held
for (const [from, to, turn] of [[1500, 6000, 120], [7000, 2500, -150]]) {
  const [f, inp] = air({ throttle: 0.6 }, { altitude: from, speed: tasFromCas(330 * KT, from), heading: 0 }, { throttle: 0.6 });
  fly(f, inp, 2); f.command('autopilot');
  f.autopilot.altitude = to; f.autopilot.heading = (turn + 360) % 360;
  let reached = null, alt = 0, hdg = 0, bank = 0, g = 1;
  const off = () => Math.abs(((f.heading - turn + 540) % 360) - 180);
  fly(f, inp, 330, (t) => {
    if (reached === null && Math.abs(f.altitude - to) < 20 && off() < 2) reached = t;
    if (reached !== null && t > reached + 15) { alt = Math.max(alt, Math.abs(f.altitude - to)); hdg = Math.max(hdg, off()); }
    bank = Math.max(bank, Math.abs(f.roll)); g = Math.max(g, f.gForce);
  });
  check(`Autopilot ${from.toLocaleString('en')} → ${to.toLocaleString('en')} m and ${Math.abs(turn)}° ${turn > 0 ? 'right' : 'left'}: reached, then held for the rest of 330 s`,
    reached !== null && reached < 200 && alt < 12 && hdg < 1 && f.autopilot.on, `${reached?.toFixed(0)} s, then within ${alt.toFixed(1)} m and ${hdg.toFixed(2)}°, bank ≤ ${bank.toFixed(0)}°, ${g.toFixed(1)} g`);
}

const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.detail}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(`${rows.length - bad}/${rows.length} passed (${FDM})`);
process.exit(bad ? 1 : 0);
