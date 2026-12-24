// A simple helicopter pilot for the rescue missions (tests/missions-tr-kurtarma.test.mjs): he looks at what the player
// sees (the current objective's pointer, his speed and height) and works the stick and the lever. No NAV, no knowledge of the
// systems. hands: { lag (s, how late the hands follow), keys: true (a keyboard: full or nothing, ramped), late (how much too
// late he brakes), wander (m he misses the point by), think (s before he reacts to a new task), kt, noise (a shaking hand), seed, self: he lets the
// water go himself }
import { clamp, DEG, KT, wrap180, bearing, rng } from '../src/missions/util.js';

export function heliPilot(world, hands = {}) {
  const H = { lag: 0.08, keys: false, late: 1, wander: 0, think: 0.5, kt: 90, noise: 0, seed: 1, ...hands }, dice = rng(H.seed);
  const raw = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0, viewX: 0, viewY: 0 };
  let cur = null, since = 0, asked = 0, I = 0, pitch = 0, roll = 0, yaw = 0, lever = null, r1 = 0, clock = 0, letGo = 0, again = null;
  const log = { holds: 0, crewS: 0, held: false };
  const key = (now, want, dt) => { const to = Math.abs(want) > 0.22 ? Math.sign(want) : 0; return now + clamp(to - now, -dt * 3.5, dt * 3.5); };

  function pilot(f, inp, rt) {
    const dt = 1 / 60, o = rt.objective, d = o ? o.def : null, R = rt.systems.rescue; clock += dt;
    if (o !== cur) { cur = o; since = 0; letGo = 0; }
    since += dt;
    if (lever == null) lever = f.collective;
    const p = f.position, v = f.velocity, h = f.heading * DEG, ap = f.autopilot, hold = ap.on && ap.mode === 'hover';
    if (hold && !log.held) log.holds++; log.held = hold; if (R && R.crew.active) log.crewS += dt;
    let wp = 0, wr = 0, wy = 0, vsT = 0, coll = true;
    const T = o && o.target, kind = d && d.type;
    if (T && since > H.think) {
      const wx = H.wander * Math.sin(clock * 0.23 + 1), wz = H.wander * Math.cos(clock * 0.19);
      let tx = d.x ?? T.x, tz = d.z ?? T.z;
      if (kind === 'find' && Math.hypot(d.man.x - p.x, d.man.z - p.z) < 1500) { tx = d.man.x; tz = d.man.z; }      // (he sees the smoke and turns to it)
      if (kind === 'drop') {                                                                // the first ring, then along the line of rings
        const [a, , c] = R.rings, ux = R.rdir.x, uz = R.rdir.z, al = (p.x - a.x) * ux + (p.z - a.z) * uz, L = Math.hypot(c.x - a.x, c.z - a.z), side = Math.abs((p.x - a.x) * uz - (p.z - a.z) * ux);
        if (R.ring === 0 && (al < -150 || side > 200 || ux * v.x + uz * v.z < 0)) { const q = ux * v.x + uz * v.z < 0 ? -80 : 0; tx = a.x + ux * q; tz = a.z + uz * q; } else { const q = Math.min(L + 400, al + 190); tx = a.x + ux * q; tz = a.z + uz * q; }
      }
      tx += wx; tz += wz;
      const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz), brg = bearing(0, 0, dx, dz), stop = kind !== 'drop' && kind !== 'find';
      const vF = v.x * Math.sin(h) - v.z * Math.cos(h), vR = v.x * Math.cos(h) + v.z * Math.sin(h), rel = wrap180(brg - (Math.hypot(v.x, v.z) > 14 ? Math.atan2(v.x, -v.z) / DEG : f.heading));   // (fast: by where he goes, slow: by the nose)
      if (o.close) again = o;      // (told he stands too near: up, and down on the mark itself)
      const ready = f.onGround && !o.close && (kind === 'board' || kind === 'pad' && dist < d.r);
      const need = kind === 'drop' ? 66 * KT : H.kt * KT, vMax = stop ? Math.min(need, Math.max(1.2, Math.sqrt(2 * 0.75 * H.late * Math.max(0, dist - 6)) * (dist < 80 ? 0.75 : 1))) : need;
      // height: over the ground ahead on the way, then the task's own
      let y = T.y;
      if (kind === 'fill') y = 5; else if (kind === 'hoist') y = d.y + d.aim + 1; else if (stop) y = d.y + 12; else if (kind === 'find') y = 140 + d.y;
      if (dist > 350 && kind !== 'drop') { const k = 700 / Math.max(700, dist); let top = -1e9; for (let i = 0; i <= 6; i++) top = Math.max(top, world.getGroundHeight(p.x + dx * k * i / 6, p.z + dz * k * i / 6)); y = Math.max(y + Math.min(70, dist * 0.06), top + 60); }
      if (kind === 'drop') { const V = Math.hypot(v.x, v.z) || 1; for (let i = 1; i <= 5; i++) y = Math.max(y, world.getGroundHeight(p.x + v.x / V * 60 * i, p.z + v.z / V * 60 * i) + 32); }   // (he sees the slope)
      if (!hold && stop && !(f.assist && f.assist.on) && !f.onGround && dist < 45 && Math.hypot(v.x, v.z) < 7 && clock > asked) { asked = clock + 4; f.command('autopilot'); }   // (told so: the hold by its key)
      const atWork = hold && dist < (d.r || 0) + 60 && stop, landing = (kind === 'pad' || kind === 'board') && dist < (again === o ? 7 : d.r * 0.75) && Math.hypot(vF, vR) < 3 && p.y - d.y < 45;
      if (hold && !atWork) { letGo += dt; wp = -1; coll = false; }                      // away: stick forward until the hold lets go
      else if (ready) { vsT = null; }
      else if (atWork && !landing) { coll = false; }                                       // hands off: hold and crew do it
      else {
        const vT = landing ? 0 : vMax, fF = vT * Math.cos(rel * DEG), fR = vT * Math.sin(rel * DEG);
        if (vF > 16 || (vMax > 16 && Math.abs(rel) < 100)) {
          wp = (clamp(2 - (vMax * Math.max(0.35, Math.cos(rel * DEG)) - vF) * 1.1, -11, 13) - f.pitch) * 0.12 - (f.angularVelocity ? f.angularVelocity.x * 0.8 : 0);
          wr = (clamp(rel * 1.1, -28, 28) - f.roll) * 0.05;
          wy = 0;
        } else {
          wp = (clamp(3 - (fF - vF) * 1.6, -9, 12) - f.pitch) * 0.12 - (f.angularVelocity ? f.angularVelocity.x * 0.8 : 0);
          wr = (clamp((fR - vR) * 2.2, -14, 14) - f.roll) * 0.05;
          wy = dist > 40 ? clamp(rel * 0.03, -0.5, 0.5) : 0;
        }
        vsT = landing ? -clamp((f.agl - 1) * 0.3, 0.45, 1.6) : clamp((y - p.y) * 0.25, -Math.min(8, 2.5 + dist * 0.012), 7);
        if (landing && hold) { wp = 0; wr = 0; }
      }
    } else { wp = (2 - f.pitch) * 0.08; wr = -f.roll * 0.04; if (hold) { wp = 0; wr = 0; coll = false; } if (f.onGround) vsT = null; }
    if (H.noise) { r1 += (dice() - 0.5) * 0.4; r1 *= 0.96; wr += r1 * H.noise; wp += r1 * H.noise * 0.6; }
    const g = 1 - Math.exp(-dt / H.lag);
    pitch += (clamp(wp, -1, 1) - pitch) * g; roll += (clamp(wr, -1, 1) - roll) * g; yaw += (wy - yaw) * g;
    if (H.keys) { raw.pitch = key(raw.pitch, pitch * 1.6, dt); raw.roll = key(raw.roll, roll * 1.6, dt); raw.yaw = key(raw.yaw, yaw * 2, dt) * 1; } else { raw.pitch = pitch; raw.roll = roll; raw.yaw = yaw; }
    raw.throttle = inp.throttle;
    if (!coll) { I = 0; lever = f.collective; }                                           // (the hold drives the lever)
    else if (vsT == null) { raw.throttle = Math.max(0, inp.throttle - dt * 0.5); lever = raw.throttle; }
    else if (hold && vsT < 0) { raw.throttle = Math.max(0, inp.throttle - dt * (H.keys ? 0.3 : 0.05)); lever = raw.throttle; I = 0; }   // (landing out of the hold: lever down, it does the rest)
    else {
      const e = vsT - f.verticalSpeed;
      I = clamp(I + e * 0.003 * (H.keys ? 0.5 : 1), -0.5, 0.5);
      const G = Math.hypot(v.x, v.z) < 12 ? 0.5 : 1, want = clamp(f.collective + (e * 0.012 + I * 0.02) * G, 0.05, 0.97);
      raw.throttle = H.keys ? (Math.abs(want - inp.throttle) > 0.012 ? clamp(inp.throttle + Math.sign(want - inp.throttle) * dt * 0.28, 0, 1) : inp.throttle) : want;
    }
    if (H.self && kind === 'drop' && R.tank.litres > 100 && !R.tank.dropping) {              // over the first ring of the front: G
      const b = R.rings[1], along = (p.x - b.x) * R.rdir.x + (p.z - b.z) * R.rdir.z;
      if (along > -45 && along < 40 && Math.abs((p.x - b.x) * R.rdir.z - (p.z - b.z) * R.rdir.x) < 14) R.drop();
    }
    inp.pitch = raw.pitch; inp.roll = raw.roll; inp.yaw = raw.yaw; inp.throttle = raw.throttle; inp.brake = 0;
  }
  pilot.log = log;
  return pilot;
}
