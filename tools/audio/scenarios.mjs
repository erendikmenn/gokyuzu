// Scripted flights for tools/audio/offline.mjs. A scenario is made for one spec and returns
//   { flight, dur, segs: [{ id, t0, t1 }], marks: [{ t, id }], at(t, dt, camera, audio) → { view } }
// `flight` has the fields the audio reads from the flight model (and getVisualState()); at() moves it. Segments are what
// tools/audio/measure.py measures (their last part, once everything has settled).
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const QUIET = { voice: 'off', chimes: false };

export function pilot(spec) {
  const heli = spec.category === 'helicopter', nE = spec.engines || 1, idle = heli ? 0.9 : spec.engine?.n1Idle ?? 0.21;
  const wheels = [0.35, 0.35, 0.35];
  const vis = { gearCompression: wheels, canopy: 0, buffet: 0, engines: [], lights: { nav: true, landing: false } };
  const f = {
    spec, resets: 1, position: { x: 0, y: 2, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 },
    airspeed: 0, ias: 0, mach: 0, verticalSpeed: 0, agl: 2, altitude: 2, aoa: 0, roll: 0, gForce: 1, onGround: true, gear: 1, gearHandleDown: true,
    flaps: 0, slats: 0, flapsIndex: 0, throttle: 0, reverser: 0, speedbrake: 0, spoilers: 0, brakes: 0, canopy: 0, fuel: 2500, warnings: {}, handlers: {},
    engines: Array.from({ length: nE }, () => ({ n1: idle, afterburner: 0, reverser: 0 })), autopilot: { on: false }, stalled: false,
    getVisualState: () => vis, on(e, cb) { (f.handlers[e] ||= []).push(cb); }, off() {}, emit(e, x) { for (const cb of f.handlers[e] || []) cb(x); },
  };
  if (heli) { f.rotorRPM = 1; f.torque = 0.3; f.collective = 0.2; }
  /** power 0..1 of the dry range, ab 0..1 */
  const power = (p, ab = 0) => { f.throttle = heli ? p : p * (ab > 0 ? 1 : 0.89) + 0.1 * ab; for (const e of f.engines) { e.n1 = idle + (1 - idle) * p; e.afterburner = ab; } };
  const air = (v, h = 1500, rho = 1) => { f.airspeed = v; f.ias = v * rho; f.mach = v / 335; f.velocity.z = -v; f.onGround = false; f.agl = f.altitude = f.position.y = h; wheels.fill(0); };
  const ground = (v = 0) => { f.airspeed = f.ias = v; f.mach = v / 340; f.velocity.z = -v; f.onGround = true; f.agl = f.altitude = f.position.y = 2; f.verticalSpeed = 0; wheels.fill(0.35); };
  return { f, vis, wheels, power, air, ground, idle, heli };
}
/** Exterior camera round the aircraft: azimuth 0 = ahead of the nose, 90 = right, 180 = behind. */
export function around(cam, f, az, d, up = 0.15) {
  const a = az * Math.PI / 180;
  cam.position.set(f.position.x + Math.sin(a) * d, f.position.y + up * d, f.position.z - Math.cos(a) * d); cam.lookAt(f.position.x, f.position.y, f.position.z); cam.updateMatrixWorld();
}
export const move = (f, dt) => { f.position.x += f.velocity.x * dt; f.position.y += f.velocity.y * dt; f.position.z += f.velocity.z * dt; };

/** Steady states one after the other. rows: [id, set(P), { view, az, d }] */
function states(spec, rows, sec = 3) {
  const P = pilot(spec), { f } = P;
  let cur = -1, T = 0;
  const segs = rows.map((r) => ({ id: r[0], t0: T, t1: T += r[2]?.sec ?? sec }));      // (far away the sound needs seconds to arrive)
  return {
    flight: f, dur: T, segs,
    at(t, dt, cam, audio) {
      let i = Math.max(0, cur); while (i < rows.length - 1 && t >= segs[i].t1 - 1e-6) i++;
      const [, set, o = {}] = rows[i];
      if (t === 0) audio.setAlertPrefs(QUIET);
      if (i !== cur) {
        cur = i; f.resets++;
        Object.assign(f, { gear: 1, flaps: 0, slats: 0, speedbrake: 0, spoilers: 0, brakes: 0, aoa: 0, gForce: 1, stalled: false, reverser: 0, warnings: {}, verticalSpeed: 0 });
        P.vis.canopy = f.canopy = 0; P.vis.buffet = 0; f.position.x = f.position.z = 0;
        P.ground(); P.power(0); if (P.heli) { f.rotorRPM = 1; f.torque = 0.3; f.collective = 0.2; }
        set(P);
      }
      move(f, dt);
      if (o.view === 'cockpit') { cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' }; }
      around(cam, f, o.az ?? 150, o.d ?? 30);
      return { view: 'exterior' };
    },
  };
}
const canopy = (P, k) => { P.vis.canopy = P.f.canopy = k; };
const IN = { view: 'cockpit' };

export const SCENARIOS = {
  /** Levels and spectra of every steady state, outside and in the cockpit. */
  states(spec) {
    if (spec.category === 'helicopter') {
      const hover = (P, h = 10) => { P.air(1, h); P.f.velocity.z = 0; P.f.airspeed = P.f.ias = 0; P.power(0.7); P.f.torque = 0.65; P.f.collective = 0.6; };
      return states(spec, [
        ['ground_side', () => {}, { az: 90 }], ['hover_front', (P) => hover(P), { az: 0 }], ['hover_side', (P) => hover(P), { az: 90 }], ['hover_rear', (P) => hover(P), { az: 180 }],
        ['cruise_chase', (P) => { P.air(70, 300); P.power(0.75); P.f.torque = 0.7; }, { az: 180, d: 25 }],
        ['descent_side', (P) => { P.air(30, 200); P.f.verticalSpeed = P.f.velocity.y = -2.5; P.power(0.4); P.f.torque = 0.3; }, { az: 60 }],
        ['far_1km', (P) => hover(P, 80), { az: 90, d: 1000, sec: 8 }],
        ['ck_ground', () => {}, IN], ['ck_ground_door', (P) => canopy(P, 1), IN], ['ck_hover', (P) => hover(P), IN], ['ck_cruise', (P) => { P.air(70, 300); P.power(0.75); P.f.torque = 0.7; }, IN],
        ['ck_cruise_door', (P) => { P.air(60, 300); P.power(0.75); P.f.torque = 0.7; canopy(P, 1); }, IN], ['ck_vne', (P) => { P.air(92, 300); P.power(0.95); P.f.torque = 0.95; }, IN],
      ]);
    }
    const jet = spec.category === 'fighter', app = jet ? 75 : 70;
    const landing = (P) => { P.air(app, 150); P.power(jet ? 0.45 : 0.4); P.f.flaps = P.f.slats = 1; P.f.flapsIndex = jet ? 1 : (spec.flapDetents.length - 1); P.f.aoa = jet ? 11 : 5; P.f.verticalSpeed = P.f.velocity.y = -3.5; };
    const rows = [
      ['idle_front', () => {}, { az: 0 }], ['idle_side', () => {}, { az: 90 }], ['idle_rear', () => {}, { az: 160 }],
      ['mid_side', (P) => P.power(0.5), { az: 90 }],
      ['mil_front', (P) => P.power(1), { az: 0 }], ['mil_side', (P) => P.power(1), { az: 90 }], ['mil_rear', (P) => P.power(1), { az: 145 }],
      ...(jet ? [['ab_front', (P) => P.power(1, 1), { az: 0 }], ['ab_side', (P) => P.power(1, 1), { az: 90 }], ['ab_rear', (P) => P.power(1, 1), { az: 145 }]] : [['rev_side', (P) => { P.ground(45); P.power(0.7); P.f.reverser = 1; P.f.spoilers = 1; }, { az: 90 }]]),
      ['cruise_chase', (P) => { P.f.gear = 0; P.air(jet ? 240 : 230, 3000, 0.86); P.power(0.65); }, { az: 175, d: 28 }],
      ['approach_side', landing, { az: 60 }],
      ['far_1km', (P) => { P.f.gear = 0; P.air(1, 300); P.f.velocity.z = 0; P.power(1); }, { az: 130, d: 1000, sec: 8 }],
      ['ck_idle', () => {}, IN],
      ...(jet ? [['ck_idle_open', (P) => canopy(P, 1), IN]] : []),
      ['ck_roll_mil', (P) => { P.ground(60); P.power(1); }, IN],
      ...(jet ? [['ck_roll_ab', (P) => { P.ground(60); P.power(1, 1); }, IN]] : []),
      ['ck_climb', (P) => { P.f.gear = 0; P.air(jet ? 180 : 140, 1500, 0.93); P.power(1); }, IN],
      ['ck_cruise', (P) => { P.f.gear = 0; P.air(jet ? 240 : 230, 9000, 0.62); P.power(0.7); }, IN],
      ['ck_fast_low', (P) => { P.f.gear = 0; P.air(jet ? 290 : 175, 500, 0.98); P.power(0.95); }, IN],
      ['ck_approach', landing, IN],
      ['ck_gear_up_same', (P) => { landing(P); P.f.gear = 0; P.f.flaps = P.f.slats = 0; }, IN],
      ['ck_high_aoa', (P) => { P.f.gear = 0; P.air(jet ? 110 : 75, 2000, 0.92); P.power(0.8); P.f.aoa = jet ? 22 : 12; P.f.gForce = jet ? 3 : 1.1; P.vis.buffet = 0.6; }, IN],
      ...(jet ? [['ck_supersonic', (P) => { P.f.gear = 0; P.air(440, 9000, 0.62); P.power(1, 1); }, IN]] : [['ck_reverse', (P) => { P.ground(45); P.power(0.7); P.f.reverser = 1; P.f.spoilers = 1; P.f.brakes = 0.6; }, IN]]),
    ];
    return states(spec, rows);
  },

  /** Lever and panel movements at the model's own speeds, first in the cockpit, then the same from outside. */
  mechanics(spec) {
    const P = pilot(spec), { f, vis } = P, G = spec.gear || {}, ext = G.extendTime ?? 8, ret = G.retractTime ?? 8, jet = spec.category === 'fighter';
    const det = spec.flapDetents || [], ops = [], segs = [], marks = [];
    let T = 1;
    const op = (id, dur, fn, gap = 1.2) => { ops.push({ t0: T, t1: T + dur, fn }); segs.push({ id, t0: T - 0.3, t1: T + dur + gap }); marks.push({ t: T, id }); T += dur + gap + 0.3; };
    const half = (v) => {
      const s = (id) => `${v}_${id}`;
      if (jet) { op(s('canopy_open'), 4, (k) => canopy(P, k)); op(s('canopy_close'), 4, (k) => canopy(P, 1 - k), 2.2); }
      ops.push({ t0: T, t1: T, fn: () => { P.air(jet ? 95 : 85, 600); P.power(0.55); } });
      T += 1.5;
      op(s('gear_up'), ret, (k) => { f.gear = 1 - k; f.gearHandleDown = false; });
      if (det.length) op(s('flaps_1'), det[1].time || 5, (k) => { f.flapsIndex = 1; f.flaps = det[1].value * k; f.slats = (det[1].slats || 0) * k; });
      op(s('brake_out'), jet ? spec.speedbrakeTime ?? 1.5 : 2, (k) => { f.speedbrake = jet ? k : 1; if (!jet) f.spoilers = 0.5 * k; });
      op(s('brake_in'), jet ? spec.speedbrakeTime ?? 1.5 : 2, (k) => { f.speedbrake = jet ? 1 - k : 0; if (!jet) f.spoilers = 0.5 * (1 - k); });
      op(s('gear_down'), ext, (k) => { f.gear = k; f.gearHandleDown = true; });
      return T;
    };
    if (spec.category === 'helicopter') { for (const v of ['in', 'out']) { op(`${v}_door_open`, 0.1, (k) => canopy(P, k > 0 ? 1 : 0), 3); op(`${v}_door_close`, 0.1, () => canopy(P, 0), 3); } }
    else { half('in'); ops.push({ t0: T, t1: T, fn: () => { f.resets++; P.ground(); P.power(0); f.flaps = f.slats = f.flapsIndex = 0; } }); T += 1; half('out'); }
    const cut = segs.find((g) => g.id.startsWith('out_')).t0 - 0.6;
    return { flight: f, dur: T + 0.5, segs, marks, at(t, dt, cam, audio) {
      if (t === 0) audio.setAlertPrefs(QUIET);
      for (const o of ops) if (t >= o.t0 && !o.done) { const k = o.t1 > o.t0 ? clamp((t - o.t0) / (o.t1 - o.t0)) : 1; o.fn(k); if (k >= 1) o.done = true; }
      move(f, dt);
      if (t < cut) { cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' }; }
      around(cam, f, 100, 16); return { view: 'exterior' };
    } };
  },

  /** What only some aircraft do: burner gate, boom in the receptacle, one engine stopped at the stand, stabilator, doors in flight. */
  extras(spec) {
    const P = pilot(spec), { f, vis } = P, jet = spec.category === 'fighter', segs = [], ops = [];
    let T = 1;
    const op = (id, dur, fn) => { ops.push({ t0: T, t1: T + dur, fn }); segs.push({ id, t0: T, t1: T + dur }); T += dur + 0.6; };
    if (jet) {
      ops.push({ t0: 0, t1: 0.01, fn: () => { P.air(200, 7000, 0.7); f.gear = 0; P.power(0.7); f.throttle = 0.6; } });
      op('gate', 1.2, (k) => { f.throttle = k > 0 && k < 1 ? 0.95 : 0.6; });
      op('boom_contact', 5, (k, audio) => audio.refuel?.(true, k > 0.25));
      op('boom_release', 1.5, (k, audio) => audio.refuel?.(false));
      let shot = false; op('flare', 2, (k, audio) => { if (!shot) { shot = true; audio.play('flare'); } });
      op('aoa', 6, (k) => { f.aoa = 6 + 18 * k; });
      if (spec.id === 'f4') {      // (a jump in position is a new flight: the final comes first, long enough to be a landing)
        op('final', 5, (k) => { f.aoa = 8; f.gear = 1; P.power(0.1); P.air(80, 30 - 28 * k); });
        op('chute', 9, (k) => { f.aoa = 0; P.power(0.02); P.ground(80 - 72 * k); });
      }
    } else if (P.heli) {
      ops.push({ t0: 0, t1: 0.01, fn: () => { P.air(25, 60); P.power(0.7); f.torque = 0.6; vis.stabilator = 0.7; } });
      op('stabilator', 3, (k) => { vis.stabilator = 0.7 - 0.6 * k; P.air(15 + 25 * k, 60); });
      op('door_open', 3, (k) => canopy(P, k > 0 ? 1 : 0));
      op('door_wind', 2, () => {});
      op('door_close', 3, () => canopy(P, 0));
    } else {
      op('one_engine', 6, () => { const e = f.engines[1]; e.failed = true; e.n1 = Math.max(0.02, e.n1 - 0.002); });
      op('taxi_brake', 5, (k) => { P.ground(6 * (1 - k)); f.brakes = 0.35; });
      if (spec.id === 'a320neo') {
        op('stand', 2, () => { P.ground(0); f.brakes = 0; f.engines[1].failed = false; f.engines[1].n1 = f.engines[0].n1; f.throttle = 0; });
        op('levers', 4, (k) => { f.throttle = k; });
        op('levers_climb', 4, (k) => { f.brakes = f.gear = 0; P.air(110, 900); P.power(0.8); f.throttle = 1 - 0.12 * k; });
      }
      if (spec.id === 'b737') {
        op('climb', 3, () => { f.engines[1].failed = false; f.brakes = f.gear = 0; P.air(110, 900); P.power(0.6); });
        op('trim', 5, (k) => { f.trim = 0.3 * (Math.min(k, 0.35) + Math.max(0, k - 0.55)); });
      }
    }
    return { flight: f, dur: T + 0.5, segs, marks: segs.map((s) => ({ t: s.t0, id: s.id })), at(t, dt, cam, audio) {
      if (t === 0) audio.setAlertPrefs(QUIET);
      for (const o of ops) if (t >= o.t0 && !o.done) { const k = clamp((t - o.t0) / (o.t1 - o.t0)); o.fn(k, audio); if (k >= 1) o.done = true; }
      move(f, dt); cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' };
    } };
  },

  /** Landing seen from the cockpit: touchdown, nose, spoilers, reversers, brakes to a stop. */
  landing(spec) {
    const P = pilot(spec), { f, wheels } = P, jet = spec.category === 'fighter', v0 = jet ? 72 : 68;
    P.air(v0, 12); P.power(0.25); f.flaps = f.slats = 1; f.flapsIndex = jet ? 1 : spec.flapDetents.length - 1; f.verticalSpeed = -1.6;
    const td = 2, rev = td + 1.6;
    return { flight: f, dur: 24, segs: [{ id: 'flare', t0: 0, t1: td }, { id: 'touch', t0: td - 0.1, t1: td + 1.4 }, { id: 'roll', t0: td + 1.4, t1: 12 }, { id: 'slow', t0: 12, t1: 20 }, { id: 'stop', t0: 21, t1: 24 }], marks: [{ t: td, id: 'touchdown' }],
      at(t, dt, cam, audio) {
        if (t === 0) audio.setAlertPrefs(QUIET);
        if (t >= td && !f.onGround) { const v = f.airspeed; P.ground(v); wheels.fill(0.35); wheels[0] = 0; f.emit('touchdown', { verticalSpeed: -1.6 }); }
        if (f.onGround) {
          if (t > td + 1.2) wheels[0] = 0.3;
          if (!jet) { f.spoilers = clamp((t - td - 0.2) / 0.8); f.reverser = clamp((t - rev) / 1.8) * (1 - clamp((t - 12) / 1.8)); P.power(t > rev + 1.8 && t < 11.5 ? 0.6 : 0.05); } else P.power(0.02);
          f.brakes = t > td + 2.5 ? 0.7 : 0;
          const v = Math.max(0, v0 - Math.max(0, t - td) * (v0 / 18)); f.airspeed = f.ias = v; f.velocity.z = -v;
        } else { f.agl = Math.max(0.2, f.agl - 1.6 * dt * 3); f.verticalSpeed = -1.6; }
        move(f, dt); cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' };
      } };
  },

  /** Past a camera on the ground: approach, abeam at 6 s, away. */
  flyby(spec) {
    const P = pilot(spec), { f } = P, heli = P.heli, v = heli ? 65 : spec.category === 'fighter' ? 200 : 110, h = heli ? 60 : spec.category === 'fighter' ? 90 : 150, T = heli ? 9 : 7;
    P.air(v, h); f.gear = heli || spec.category === 'airliner' ? 1 : 0; P.power(1); if (heli) f.torque = 0.8; f.position.z = v * T;
    return { flight: f, dur: T * 2 + 3, segs: [{ id: 'in', t0: 1, t1: T - 1.5 }, { id: 'abeam', t0: T - 1.5, t1: T + 1.5 }, { id: 'out', t0: T + 1.5, t1: 2 * T + 3 }], marks: [{ t: T, id: 'abeam' }],
      at(t, dt, cam, audio) { if (t === 0) audio.setAlertPrefs(QUIET); if (t > 0) move(f, dt); cam.position.set(70, 2, 0); cam.lookAt(f.position.x, f.position.y, f.position.z); cam.updateMatrixWorld(); return { view: 'exterior' }; } };
  },

  /** Idle to full power (and burner) and back, from outside at 40 m, with the model's own spool rates. */
  runup(spec) { return runup(spec, 'exterior'); },
  runup_ck(spec) { return runup(spec, 'cockpit'); },

  /** Engine failure in the air, wind-down, relight. */
  relight(spec) {
    const P = pilot(spec), { f } = P, idle = P.idle, one = f.engines[f.engines.length - 1];
    P.air(150, 3000, 0.86); f.gear = 0; P.power(0.6); const run = one.n1, wm = 0.16;
    return { flight: f, dur: 26, segs: [{ id: 'run', t0: 0, t1: 2 }, { id: 'down', t0: 2, t1: 10 }, { id: 'light', t0: 10, t1: 20 }, { id: 'up', t0: 20, t1: 26 }], marks: [{ t: 2, id: 'flameout' }, { t: 10, id: 'relight' }],
      at(t, dt, cam, audio) {
        if (t === 0) audio.setAlertPrefs(QUIET);
        if (t >= 2 && t < 10) { one.failed = true; one.n1 += (wm - one.n1) * Math.min(1, dt * 0.6); f.warnings.engineFail = true; }
        else if (t >= 10 && t < 20) { f.failInfo = { relighting: true }; if (!f.lit) { f.lit = true; f.emit('warning', { type: 'relight', on: true }); } one.n1 = wm + (idle - wm) * (t - 10) / 10; }
        else if (t >= 20) { one.failed = false; f.failInfo = null; f.warnings.engineFail = false; one.n1 = Math.min(run, one.n1 + dt * 0.12); }
        move(f, dt); cam.position.set(f.position.x, f.position.y + 1, f.position.z - 4); cam.updateMatrixWorld(); return { view: 'cockpit' };
      } };
  },
};

function runup(spec, view) {
  const P = pilot(spec), { f, idle } = P, jet = spec.category === 'fighter', E = spec.engine || {}, acc = E.accel || [0.1, 0.3], dec = E.decel || [0.15, 0.35];
  let x = 0, ab = 0, on = 0;
  if (P.heli) f.torque = 0.25;
  return { flight: f, dur: 24, segs: [{ id: 'idle', t0: 0, t1: 3 }, { id: 'up', t0: 3, t1: 9 }, { id: 'mil', t0: 9, t1: 12 }, { id: 'ab', t0: 12, t1: 17 }, { id: 'down', t0: 17, t1: 24 }], marks: [{ t: 3, id: 'lever up' }, { t: 12, id: 'burner' }, { t: 17, id: 'idle' }],
    at(t, dt, cam, audio) {
      if (t === 0) audio.setAlertPrefs(QUIET);
      const want = t > 3 && t < 17 ? 1 : 0, d = want - x;
      x = clamp(x + (d > 0 ? Math.min(d * 3, acc[0] + acc[1] * x) : Math.max(d * 3, -(dec[0] + dec[1] * x))) * dt);
      if (jet && t > 12 && t < 17) { on += dt; if (on > (E.abDelay ?? 0.35)) ab = Math.min(1, ab + dt * (E.abRate ?? 0.9)); } else ab = Math.max(0, ab - 2.5 * dt);
      P.power(x, ab); f.throttle = want ? (jet && t > 12 ? 1 : 0.89) : 0;
      if (P.heli) { f.torque = 0.25 + 0.7 * x; f.collective = x; }
      if (view === 'cockpit') { cam.position.set(0, 3, -4); cam.updateMatrixWorld(); return { view }; }
      around(cam, f, 125, 40, 0.05); return { view };
    } };
}
