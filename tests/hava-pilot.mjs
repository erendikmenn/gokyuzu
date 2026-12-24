// The pilot of the alert force's missions (tests/missions-tr-hava.test.mjs in Node, tools/qa/air-missions.mjs in the browser): he
// knows what the screen tells him, the pointer's place and the step he is in, and flies with stick, lever and brake.
import { KT, DEG, bearing, clamp, wrap180 } from '../src/missions/util.js';

/** Off the runway: brakes while the engine comes up, rotate, wheels up. st: his memory. */
function liftOff(f, inp, st, { power = 1, climb = 14 } = {}) {
  st.t = (st.t || 0) + 1 / 60;
  inp.brake = st.t < 2 ? 1 : 0; inp.throttle = power;
  if (f.ias >= f.vSpeeds.vr) st.rot = true;
  if (st.rot) {
    const want = f.onGround ? Math.min(climb, f.tailStrikeDeg - 2.5) : climb, stick = 0.12 * (want - f.pitch) - 0.12 * f.ad.q / DEG;
    inp.pitch = f.onGround && f.pitch < want - 1 ? Math.min(1, inp.pitch + 1.8 / 60) : clamp(stick, -1, 1);
  }
  if (!f.onGround && f.agl > 60) { if (f.gearHandleDown) f.command('gear'); inp.pitch = inp.brake = 0; st.up = true; }
  return !!st.up;
}

/** Hands: towards a course over the ground, a climb rate and a speed. */
export function fly(f, inp, hdg, vs, kt, { maxBank = 60, ab = false, gain = 2.2, lean = 0 } = {}) {
  const helped = !!(f.assist && f.assist.on);      // (the assisted flight: 35° at most, a stick near its middle is a released one)
  if (helped) { maxBank = Math.min(maxBank, 34); if (Math.abs(wrap180(hdg - f.heading)) > 70) kt = Math.min(kt, 300); }
  if (f.agl < 500) maxBank = Math.min(maxBank, 25);
  const V = Math.max(80, f.airspeed || f.ias), bank = clamp(lean + wrap180(hdg - (Math.hypot(f.velocity.x, f.velocity.z) > 40 ? bearing(0, 0, f.velocity.x, f.velocity.z) : f.heading)) * gain, -maxBank, maxBank);
  inp.roll = clamp((bank - f.roll) * (helped ? 0.035 : 0.016), -0.6, 0.6);
  inp.pitch = clamp((vs - f.verticalSpeed) * 0.026 * Math.min(1, 130 / V) - (f.ad?.q || 0) * 0.5 + (Math.abs(f.roll) > 15 ? 0.12 * (1 / Math.max(0.35, Math.cos(f.roll * DEG)) - 1) : 0), -0.6, 0.9);
  const e = kt - (f.groundSpeed ?? Math.hypot(f.velocity.x, f.velocity.z)) / KT;      // (over the ground: the others are in the same wind)
  inp.integ = clamp((inp.integ || 0) + e * 0.0004, -0.4, 0.4);
  inp.throttle = clamp(0.55 + e * 0.03 + inp.integ, 0, ab ? 1 : 0.89);
  if (!!inp.air !== e < -25) { inp.air = e < -25; f.command(inp.air ? 'speedbrakeHold' : 'speedbrakeRelease'); }
}
/** To a place that moves at `v` (m/s vector), overtaking less the nearer it is. */
export function to(f, inp, p, v, { ab = false, over = 160, lag = 9, turn = null } = {}) {
  const dx = p.x - f.position.x, dy = p.y - f.position.y, dz = p.z - f.position.z, d = Math.hypot(dx, dz) || 1, vx = v ? v.x : 0, vz = v ? v.z : 0;
  const k = Math.min(over / d, 1 / lag, Math.sqrt(2.2 * d) / d), wx = vx + dx * k, wz = vz + dz * k;
  fly(f, inp, bearing(0, 0, wx, wz), clamp(dy / Math.max(6, Math.min(d / 120, 30)), -45, ab ? 120 : 45) + (v ? v.y : 0), Math.hypot(wx, wz) / KT, { ab, gain: d < 400 && v ? 1.6 : 2.2, maxBank: d < 400 && v ? 30 : 60, lean: d < 400 && turn ? Math.atan((turn.x * -v.z + turn.z * v.x) / Math.hypot(v.x, v.z) / 9.8) / DEG : 0 });
}

/** The whole pilot: he reads the step he is in. opts.land: home from a false alarm he lands with the assisted flight. */
export function pilot(opts = {}) {
  const st = {};
  let rockT = 0, was = null, broke = null, geared = false;
  return (f, inp, rt, t) => {
    let o = rt.objective; const duty = o && o.def.type === 'air-duty'; if (duty) o = o.cur;
    if (!o) return;
    if (o !== was) { was = o; rockT = 0; broke = null; opts.log?.(`${t.toFixed(0)} s ${o.label}`); }
    const air = rt.systems.air, c = o.def.id ? air.find(o.def.id) : null, type = o.def.type;
    if (type === 'air-scramble' || !st.up) {
      if (type === 'air-scramble' && o.left > 0) { inp.brake = 1; inp.throttle = 0.1; return; }
      if (f.onGround || !st.up) { inp.roll = clamp(-f.roll * 0.016, -0.3, 0.3); liftOff(f, inp, st); return; }
    }
    if (type === 'altitude' || type === 'air-climb') {
      const next = duty ? rt.systems.air.crafts[0] : rt.systems.air.crafts[0], h = next ? bearing(f.position.x, f.position.z, next.pos.x, next.pos.z) : f.heading;
      fly(f, inp, h, f.ias > 170 ? 70 : 20, 480, { ab: true }); return;
    }
    if (type === 'air-point' || type === 'air-lead') {
      const p = o.target; if (!p) return;                       // (its first frame)
      const d = Math.hypot(p.x - f.position.x, p.z - f.position.z);
      if (type === 'air-point' && o.wide && Math.hypot(f.velocity.x, f.velocity.z) < 175) { fly(f, inp, f.heading, 0, 300); return; }      // (too near to turn to: a little straight on first)
      if (type === 'air-point') { fly(f, inp, bearing(f.position.x, f.position.z, p.x, p.z), clamp((p.y + 60 - f.position.y) * 0.25, -60, f.ias > 160 ? 110 : 20), duty ? 400 : d > 6500 ? 640 : 380, { ab: true, maxBank: 70 }); return; }
      const gap = c.pos.distanceTo(f.position);
      fly(f, inp, bearing(f.position.x, f.position.z, p.x, p.z), clamp((p.y - f.position.y) / Math.max(20, d / 125), -9, 9), gap > 1600 ? 254 : 257, { maxBank: 22, gain: 1 }); return;
    }
    if (type === 'air-overfly') {
      const e = o.e; if (!geared) { geared = true; if (!f.gearHandleDown) f.command('gear'); }
      const along = (f.position.x - e.x) * e.dx + (f.position.z - e.z) * e.dz, ax = e.x + e.dx * (along + 1500), az = e.z + e.dz * (along + 1500);
      fly(f, inp, bearing(f.position.x, f.position.z, ax, az), clamp((e.elevation + 140 - f.position.y) * 0.12, -10, 6), 220, { maxBank: 25 }); return;
    }
    if (type === 'air-break') {
      broke ??= f.heading - 100; fly(f, inp, broke, 45, 330, { maxBank: 65, ab: false }); return;
    }
    if (type === 'air-home') {
      const h = air.home, to = bearing(f.position.x, f.position.z, h.x, h.z);
      if (o.def.land && opts.land && f.assist) { if (!f.assist.app && !f.onGround) f.assist.requestApproach(rt.world); if (f.assist.app || f.onGround) { inp.pitch = inp.roll = 0; if (f.onGround) { inp.throttle = 0; inp.brake = 1; } return; } }
      fly(f, inp, to, clamp((h.y + 900 - f.position.y) * 0.1, -25, 10), 380, { maxBank: 60 }); return;
    }
    if (type === 'air-join') { fly(f, inp, st.hdg ??= f.heading, 0, 290); return; }
    if (type === 'air-fuel') return;
    if (type === 'air-rock') {
      // slightly ahead on its left, then the wings
      const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v, l = o.def.follow ? 420 : 120, p = { x: c.pos.x + fx * 90 + fz * l, y: c.pos.y + 25, z: c.pos.z + fz * 90 - fx * l };
      to(f, inp, p, c.vel, { turn: c.acc });
      const ahead = (f.position.x - c.pos.x) * fx + (f.position.z - c.pos.z) * fz;
      if (!o.asked && ahead > -40) { rockT += 1 / 60; const want = Math.sin(rockT / 2.6 * 2 * Math.PI) > 0 ? 20 : -20; inp.roll = clamp((want - f.roll) * 0.06, -0.8, 0.8); }
      return;
    }
    // to the place he is shown; from behind and never through the aircraft
    const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v, d = c.pos.distanceTo(f.position);
    const l = o.def.left ? (o.def.left[0] + o.def.left[1]) / 2 : type === 'air-stay' ? 110 : 250, back = type === 'air-find' ? 500 : clamp(d - 700, 0, 900) - (type === 'air-place' ? (o.def.ahead[0] + o.def.ahead[1]) / 2 : 0);      // (the middle of the place he is sent to)
    to(f, inp, { x: c.pos.x - fx * back + fz * l, y: c.pos.y + 15, z: c.pos.z - fz * back - fx * l }, c.vel, { ab: d > 9000, turn: c.acc });
  };
}

/** A beginner's hands: late, uneven, and he sways about where he wants to be. */
export function clumsy(fly, seed = 1) {
  const o = { pitch: 0, roll: 0, throttle: 0 }, k = 1 - Math.exp(-1 / 60 / 0.22);
  return (f, inp, rt, t) => {
    fly(f, inp, rt, t);
    if (f.onGround) { o.pitch = inp.pitch; o.roll = inp.roll; o.throttle = inp.throttle; return; }
    if (f.assist && f.assist.app) { inp.throttle = o.throttle; return; }      // (the assisted landing: he lets go, as it says; more power would be a go-around)
    o.pitch += (inp.pitch + 0.035 * Math.sin(t * 0.9 + seed) - o.pitch) * k; o.roll += (inp.roll + 0.05 * Math.sin(t * 0.63 + seed * 2.1) - o.roll) * k;
    o.throttle += (inp.throttle + 0.10 * Math.sin(t * 0.37 + seed * 3.3) - o.throttle) * k * 0.5;
    inp.pitch = o.pitch; inp.roll = o.roll; inp.throttle = clamp(o.throttle, 0, 1);
  };
}

/** Somebody's very first flights: he does what he decided half a second ago, every now and then he looks at something else and holds
 *  the stick as it is, he is too fast or too slow for a while, pulls and rolls more than he should, and judges a distance by eye: an
 *  eighth of it wrong, now too near, now too far. */
export function novice(fly, seed = 1) {
  const LAG = 28, Q = Array.from({ length: LAG }, () => ({ pitch: 0, roll: 0, throttle: 0.8 })), last = { pitch: 0, roll: 0, throttle: 0.8 }, want = { throttle: 0.8 };
  let eye = null, i = 0, away = 0, next = 6, r = (seed * 7919) % 233280; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  return (f, inp, rt, t) => {
    const o = rt.objective, id = o && (o.cur || o).def.id, c = id && rt.systems.air.find(id), d = c ? Math.min(2500, c.pos.distanceTo(f.position)) : 0, e = d * 0.13 + (d ? 12 : 0);
    if (!eye) { eye = Object.create(f); Object.defineProperty(eye, 'position', { value: { x: 0, y: 0, z: 0 } }); eye.command = (x) => f.command(x); }
    eye.position.x = f.position.x + e * Math.sin(t * 0.13 + seed * 1.7); eye.position.y = f.position.y + e * 0.25 * Math.sin(t * 0.21 + seed); eye.position.z = f.position.z + e * Math.cos(t * 0.11 + seed * 2.3);
    inp.throttle = want.throttle; fly(eye, inp, rt, t); want.throttle = inp.throttle;
    const q = Q[i]; i = (i + 1) % LAG; const now = { ...q }; q.pitch = inp.pitch; q.roll = inp.roll; q.throttle = inp.throttle;
    if (f.assist && f.assist.app) { inp.throttle = last.throttle; return; }      // (the assisted landing: as above)
    if (f.onGround || f.position.y < 400) return;
    if (away > 0) away -= 1 / 60; else if ((next -= 1 / 60) <= 0) { away = 1 + 2 * rnd(); next = 5 + 9 * rnd(); }
    if (away <= 0) { const k = 1 - Math.exp(-1 / 60 / 0.18); last.pitch += (now.pitch * 1.15 + 0.05 * Math.sin(t * 0.8 + seed) - last.pitch) * k; last.roll += (now.roll * 1.15 + 0.08 * Math.sin(t * 0.57 + seed * 2) - last.roll) * k; last.throttle += (now.throttle + 0.22 * Math.sin(t * 0.21 + seed * 3) - last.throttle) * k * 0.4; }
    else { last.pitch *= 0.97; last.roll *= 0.97; }
    inp.pitch = clamp(last.pitch, -1, 1); inp.roll = clamp(last.roll, -1, 1); inp.throttle = clamp(last.throttle, 0, 1);
  };
}
