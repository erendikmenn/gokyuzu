// The test pilot's head: looks at a flight and its mission, says what the hands should do (tools/missions/hands.js). It knows what a player can
// know: the instruments, the objective on the strip with its target, the terrain ahead, the other aircraft. It never touches the aircraft.
// No imports, no DOM: the same file flies in Node (rig.mjs) and in the page (page.js).
//
//   const p = createPilot({ skill: 'good' | 'clumsy', seed, spec, category })
//   const want = p.step(w, dt)   // w: look() of page.js / rig.mjs; want = { pitch, roll, yaw −1..1, lever 0..1, brake 0..1, press: ['gear', …] }
//   p.notes                      // what it did not know or could not do
//
// clumsy: decides four or five times a second on what it saw 0.3 s ago, half as firmly, aims beside the middle, now and then pushes the wrong
// way for a second.
const D = Math.PI / 180, KT = 0.514444, G = 9.80665, SLOW = 230;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrap = (d) => ((d % 360) + 540) % 360 - 180;
export const bearing = (ax, az, bx, bz) => ((Math.atan2(bx - ax, -(bz - az)) / D) + 360) % 360;
const dir = (h) => [Math.sin(h * D), -Math.cos(h * D)];
/** The stick that gives a share v (−1..1) of an axis with the law's expo: s·((1 − e) + e·s²) = v. */
export function unexpo(v, e = 0) {
  const a = Math.min(1, Math.abs(v)); let s = a;
  for (let i = 0; i < 6; i++) s -= (s * ((1 - e) + e * s * s) - a) / ((1 - e) + 3 * e * s * s || 1);
  return Math.sign(v) * clamp(s, 0, 1);
}
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The shortest way from a place and heading (deg) to another with turns of radius R (Dubins): [{ x, z, s }], s = metres flown. */
export function curve(a, b, R) {
  const T = 2 * Math.PI, mod = (v) => { const r = ((v % T) + T) % T; return r > T - 1e-6 ? 0 : r; };
  const dx = (b.x - a.x) / R, dy = -(b.z - a.z) / R, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx), A = mod((90 - a.h) * D - th), B = mod((90 - b.h) * D - th);
  const sa = Math.sin(A), sb = Math.sin(B), ca = Math.cos(A), cb = Math.cos(B), cab = Math.cos(A - B); let best = null;
  const offer = (w, p2, f) => { if (p2 < 0) return; const p = Math.sqrt(p2), [t, q] = f(p), L = t + p + q; if (!best || L < best.L) best = { w, t, p, q, L }; };
  offer('LSL', 2 + d * d - 2 * cab + 2 * d * (sa - sb), () => { const m = Math.atan2(cb - ca, d + sa - sb); return [mod(m - A), mod(B - m)]; });
  offer('RSR', 2 + d * d - 2 * cab + 2 * d * (sb - sa), () => { const m = Math.atan2(ca - cb, d - sa + sb); return [mod(A - m), mod(m - B)]; });
  offer('LSR', -2 + d * d + 2 * cab + 2 * d * (sa + sb), (p) => { const m = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); return [mod(m - A), mod(m - B)]; });
  offer('RSL', -2 + d * d + 2 * cab - 2 * d * (sa + sb), (p) => { const m = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); return [mod(A - m), mod(B - m)]; });
  let x = a.x, y = -a.z, h = (90 - a.h) * D, s = 0; const out = [{ x, z: -y, s }];
  for (const [k, len] of [[best.w[0], best.t], [0, best.p], [best.w[2], best.q]]) {
    const turn = k === 'L' ? 1 : k === 'R' ? -1 : 0, n = Math.max(1, Math.ceil(turn ? len / 0.02 : len * R / 150)), st = len / n * R;
    if (len < 1e-6) continue;
    for (let i = 0; i < n; i++) { const m = h + turn * st / R / 2; x += Math.cos(m) * st; y += Math.sin(m) * st; h += turn * st / R; s += st; out.push({ x, z: -y, s }); }
  }
  out.length_ = s; return out;
}

export const SKILLS = {
  good: { late: 0, think: 0, off: 0, slipEvery: 0, wait: 0.4, soft: 1 },
  clumsy: { late: 0.3, think: 0.22, off: 0.45, slipEvery: 28, wait: 2.5, soft: 0.5 },
};

// what each kind of aircraft can do in ordinary flying (deg, g, s); fast: the speed it is flown at when the mission says nothing (kt)
const KIND = {
  fighter: { bank: 70, g: 5, tauH: 2.2, tauG: 1.1, roll: 2.2, damp: 0.12, climb: 28, dive: -18, fast: 350, app: 155 },
  airliner: { bank: 28, g: 1.6, tauH: 6, tauG: 2.6, roll: 0.8, damp: 0.5, climb: 10, dive: -6, fast: 230, app: 140 },
};

export function createPilot({ skill = 'good', seed = 1, spec = {}, category = 'fighter' } = {}) {
  const S = SKILLS[skill], rnd = random(seed), K = KIND[category] || KIND.fighter, F = spec.fcs || {};
  const heliCat = category === 'helicopter';
  const notes = new Set(), out = { pitch: 0, roll: 0, yaw: 0, lever: null, brake: 0, press: [], flare: false };
  const st = { t: 0, thinkT: 0, plan: null, planAt: -1, levI: 0, iTheta: 0, iPhi: 0, iCol: null, slipT: 0, nextSlip: 0, slip: [0, 0], obj: null, objT: 0, off: [0, 0, 0], land: null, takeoff: false, side: 1, pressed: {}, wt: null, flareAt: 0, search: 0 };
  st.nextSlip = S.slipEvery ? 6 + rnd() * S.slipEvery : 1e9;
  const seen = [];                                           // what was seen: the clumsy one decides on an old look

  const press = (what, every = 1.5) => { if ((st.pressed[what] ?? -99) + every < st.t) { st.pressed[what] = st.t; out.press.push(what); } };
  const speedOf = (w) => Math.hypot(w.vx, w.vy, w.vz);
  const trackOf = (w) => (Math.hypot(w.vx, w.vz) > 3 ? (Math.atan2(w.vx, -w.vz) / D + 360) % 360 : w.hdg);
  /** The highest ground on the next `s` seconds of the way. */
  function ahead(w, s, hdg = null) {
    const v = Math.max(20, Math.hypot(w.vx, w.vz)), h = hdg == null ? trackOf(w) : hdg, [dx, dz] = dir(h); let top = -1e9;
    for (let k = 1; k <= 8; k++) { const r = v * s * k / 8; top = Math.max(top, w.ground(w.x + dx * r, w.z + dz * r)); }
    return Math.max(top, w.ground(w.x, w.z));
  }

  // ------------------------------------------------------------------------------------------------ fixed wing
  /** c: { hdg, alt | gamma, kt, bank?, g?, low?: metres over the ground that must stay, noAb? } */
  function wing(w, c, dt) {
    const V = Math.max(40, speedOf(w)), gam = Math.asin(clamp(w.vy / V, -1, 1)) / D, fighter = category === 'fighter';
    const e = c.bankIs != null ? 0 : wrap(c.hdg - trackOf(w)), bankMax = Math.min((c.bank ?? K.bank) * (S.soft < 1 ? 0.8 : 1), w.agl < 60 && !c.keepBank ? 40 : 90);
    let phi = Math.atan(V * e * D / (c.tau ?? K.tauH) / G) / D;
    phi = clamp(phi, -bankMax, bankMax);
    if (Math.abs(e) < 0.4) phi = clamp(e * 3, -4, 4);
    if (c.bankIs != null) phi = c.bankIs;
    let gd = c.gamma ?? clamp(Math.asin(clamp((c.alt - w.y) / (V * (fighter ? 2.6 : 5)), -0.7, 0.7)) / D, c.dive ?? K.dive, c.climb ?? K.climb);
    // the ground ahead: the path that clears it by `low`
    if (c.low != null && !w.onGround) {
      const vh = Math.max(30, Math.hypot(w.vx, w.vz)), [dx, dz] = dir(trackOf(w)), [cx, cz] = dir(trackOf(w) + clamp(phi, -35, 35) * 0.35);
      for (let k = 1; k <= 7; k++) {
        const r = vh * k * (fighter ? 1.3 : 3.5), top = Math.max(w.ground(w.x + dx * r, w.z + dz * r), w.ground(w.x + cx * r, w.z + cz * r));
        gd = Math.max(gd, Math.atan2(top + c.low - w.y, r) / D);
      }
      gd = Math.min(gd, fighter ? 45 : 14);
      if (gd > gam + 12) phi = clamp(phi, -45, 45);          // pull up first, then turn
    }
    // stick back / forward: load factor for the wanted turn of the path (the law carries the weight in the bank)
    const tauG = (c.tauG ?? K.tauG) / S.soft, dn = clamp(V * (gd - gam) * D / tauG / G / Math.max(0.4, Math.cos(w.roll * D)), -1.8, (c.g ?? K.g) - 1);
    const gearDown = w.gear > 0.5, nMax = gearDown ? F.nMaxFlaps ?? 3 : F.nMax ?? 5, nMin = gearDown ? F.nMinFlaps ?? 0 : F.nMin ?? -1;
    if (F.law === 'conventional') {
      // yoke against the trim: the path error and its rate, a slow integral for what the assist leaves
      st.iTheta = clamp(st.iTheta + clamp(gd - gam, -3, 3) * dt * (S.soft < 1 ? 0.01 : 0.02) * (c.slope ? 2 : 1), -0.4, 0.4);
      out.pitch = clamp(((gd - gam) * 0.085 - (w.q || 0) * 0.10) * (c.firm ? 1.6 : c.slope ? 1.5 : 0.4 + 0.6 * S.soft) + st.iTheta, -0.75, 0.75);
    } else out.pitch = dn >= 0 ? unexpo(dn / (nMax - 1), F.pitchExpo ?? 0) : unexpo(dn / Math.max(0.5, 1 - nMin), F.pitchExpo ?? 0);
    if (Math.abs(gd - gam) < 0.12 && Math.abs(w.roll) < 40 && F.law !== 'conventional') out.pitch = 0;
    // roll: a rate towards the bank
    const de = wrap(phi - w.roll), pMax = F.law === 'conventional' ? 25 : gearDown && F.rollRateGear ? F.rollRateGear : F.rollRateMax || 60;
    const want = clamp(de * K.roll * S.soft - (w.p || 0) * K.damp * S.soft, -pMax * (c.snap ?? 0.8), pMax * (c.snap ?? 0.8));
    out.roll = Math.abs(de) < 0.6 ? 0 : unexpo(want / pMax, F.rollExpo ?? 0);
    out.yaw = 0;
    throttle(w, c.kt ?? K.fast, dt, c);
  }

  /** The lever for a speed (kt indicated); the airbrake when it is far too fast. */
  function throttle(w, kt, dt, c = {}) {
    const e = kt - w.kt, fighter = category === 'fighter', mil = spec.abDetent ?? 1;
    st.levI = clamp(st.levI + clamp(e, -25, 25) * dt * 0.0022, 0.02, 0.95);
    let l = st.levI + e * (fighter ? 0.012 : 0.02) - clamp((w.ax || 0), -4, 4) * (fighter ? 0.02 : 0.05);
    const climbing = Math.asin(clamp(w.vy / Math.max(40, speedOf(w)), -1, 1)) / D;
    l += climbing * (fighter ? 0.012 : 0.03);
    out.lever = clamp(l, 0, fighter && ((c.noAb && e < 45) || e < 30) && climbing < 12 ? mil : 1);
    const brakeWanted = e < -45 || (c.brake && e < -12);
    if (fighter && !c.noBrake) { if (brakeWanted && w.speedbrake < 0.2) press('speedbrake', 2.5); else if (!brakeWanted && e > -8 && w.speedbrake > 0.5) press('speedbrake', 2.5); }
  }

  /** The way through places with headings, heights in between: legs = [{ x, z, h, y }], from where it is now. R: turn radius (m). */
  function route(w, legs, R, { stretch = 1.06, tight = 0.5 } = {}) {
    const pts = []; let a = { x: w.x, z: w.z, h: trackOf(w), y: w.y }, s0 = 0, detour = false; const marks = [];
    for (const b of legs) {
      // the gentlest arcs that still go there without a detour; where none do (a place behind it), turns of R
      const direct = Math.hypot(b.x - a.x, b.z - a.z); let c = null;
      for (let r = Math.max(direct * 3, R); r > R * tight; r *= 0.85) { const e = curve(a, b, r); if (e.length_ < direct * stretch) { c = e; break; } }
      c ||= curve(a, b, R);
      if (!marks.length) detour = c.length_ > direct * 1.5;
      for (const p of c) if (p.s > 0 || !pts.length) pts.push({ x: p.x, z: p.z, s: s0 + p.s, y: a.y + (b.y - a.y) * (c.length_ > 1 ? p.s / c.length_ : 1) });
      s0 += c.length_; marks.push(s0); a = b;
    }
    return { pts, marks, len: s0, k: 0, s: 0, off: 0, detour };
  }
  function placeOn(R, s) { const P = R.pts; let i = Math.min(R.k, P.length - 2); while (i > 0 && P[i].s > s) i--; while (i < P.length - 2 && P[i + 1].s < s) i++; const a = P[i], b = P[i + 1], u = (s - a.s) / Math.max(1e-6, b.s - a.s); return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * clamp(u, 0, 1) }; }
  /** Along a route: aims a moment ahead on it, banks for the arc to that point. c: { kt, low, bank, look (s), side: metres right of it, up } */
  function follow(w, R, c, dt) {
    const P = R.pts, V = Math.max(40, Math.hypot(w.vx, w.vz)), fighter = category === 'fighter';
    let u = 0;
    for (;; R.k++) { const a = P[R.k], b = P[R.k + 1], lx = b.x - a.x, lz = b.z - a.z; u = ((w.x - a.x) * lx + (w.z - a.z) * lz) / Math.max(1e-6, lx * lx + lz * lz); if (u < 1 || R.k >= P.length - 2) { R.s = a.s + (b.s - a.s) * u; R.off = ((w.x - a.x) * -lz + (w.z - a.z) * lx) / Math.hypot(lx, lz); break; } }
    // the arc of the way a moment ahead, and back onto it when beside it
    const T = fighter ? 0.8 : 2, om = (c.om ?? (fighter ? 0.65 : heliCat ? 0.3 : 0.16)) * (S.soft < 1 ? 0.65 : 1), hd = (m) => { const p = placeOn(R, m - 8), q = placeOn(R, m + 8); return bearing(p.x, p.z, q.x, q.z); };
    const near0 = V * T * 0.5, h0 = hd(R.s + 8), arc = wrap(hd(R.s + V * T + near0) - hd(R.s + Math.max(8, V * T - near0))) * D / (2 * near0), L = V * (fighter ? 1.5 : 6);
    const x = R.off - (c.side || 0), dx = V * Math.sin(wrap(trackOf(w) - h0) * D), lat = V * V * arc - om * om * clamp(x, -V * 1.2 / om * 0.5, V * 1.2 / om * 0.5) - 2 * om * dx;
    const phi = Math.atan(lat / G) / D, bank = (S.soft < 1 ? 0.82 : 1) * Math.max(28, Math.min(c.bank ?? (fighter ? 76 : 30), fighter ? 76 - clamp(((c.kt ?? 300) - 25 - w.kt) * 0.6, 0, 46) : 30));
    let need = -90; const low = c.low ?? 45;
    for (let k = 1; k <= 8; k++) { const r = V * k * (fighter ? 1 : 3), o = placeOn(R, R.s + r); need = Math.max(need, Math.atan2(Math.max(w.ground(o.x, o.z)) + low - w.y, r) / D); }
    const here = placeOn(R, R.s), slope = (placeOn(R, R.s + L).y - here.y) / L, y = here.y + (c.up || 0);
    let g = (Math.atan(slope) + clamp((y - w.y) / (V * (fighter ? 1.8 : 6)), -0.5, 0.5)) / D;
    g = Math.min(Math.max(clamp(g, c.dive ?? K.dive - 6, c.climb ?? K.climb), need), fighter ? 50 : 14);
    wing(w, { bankIs: clamp(phi, -bank, bank), gamma: g, kt: c.kt, low: null, tauG: c.tauG ?? (fighter ? 0.7 : undefined), noAb: c.noAb, g: c.g ?? (fighter ? 7 : undefined), brake: c.brake }, dt);
    return R.len - R.s;
  }
  /** The turn's radius; the assisted flight stops the bank at 35°: turns are planned for that (true speed is above the indicated one up high). */
  const radius = (kt, bank) => (kt * KT * (st.tas || 1)) ** 2 / (G * Math.tan((st.assist ? Math.min(bank, 31) : bank) * D));

  /** Nose on a point in the air with everything the wing gives: lift vector towards it, then pull (air combat). lead: it flies on. */
  function chase(w, p, c, dt) {
    const dx = p.x - w.x, dz = p.z - w.z, V = Math.max(60, speedOf(w)), flat = Math.hypot(dx, dz) || 1;
    // no steeper than a person's fight, and the nose down when the speed is gone: height is speed
    const slow = clamp((330 - w.kt) / 110, 0, 1), steep = (28 - 34 * slow) * (S.soft < 1 ? 0.7 : 1), dy = clamp(p.y - w.y, -flat * 0.7, flat * Math.tan(steep * D)), r = Math.hypot(dx, dy, dz) || 1;
    const hu = Math.max(1, Math.hypot(w.vx, w.vz)), fx = w.vx / V, fy = w.vy / V, fz = w.vz / V;
    const rx = -w.vz / hu, rz = w.vx / hu;                    // right of the path, level
    const ux = -fy * w.vx / hu, uy = hu / V, uz = -fy * w.vz / hu;   // up, square to the path
    const a = (dx * rx + dz * rz) / r, b = (dx * ux + dy * uy + dz * uz) / r, f = (dx * fx + dy * fy + dz * fz) / r;
    const off = Math.acos(clamp(f, -1, 1)) / D;
    // how much the path must turn: g for the angle in tau, plus the weight
    const n = V * clamp(off, 0, 60) * D / (c.tau ?? 1.1) / G, up = b / Math.max(1e-3, Math.hypot(a, b)) * n + Math.cos(Math.asin(fy)), right = a / Math.max(1e-3, Math.hypot(a, b)) * n;
    let phi = Math.atan2(right, up) / D, g = Math.hypot(right, up);
    const floor = ahead(w, 4) + (c.low ?? 250), soon = S.soft < 1 ? 9 : 6;
    g = Math.min(g, (c.g ?? 7) - slow * ((c.g ?? 7) - 1.8));   // (what the wing and the engine give at this speed)
    if (w.y < floor || (w.vy < 0 && w.y + w.vy * soon < floor)) { phi = clamp(phi, -45, 45); g = Math.max(g, 3.5 + (floor - w.y) / 200); }
    g = clamp(g, 0, c.g ?? 7);
    const de = wrap(phi - w.roll);
    if (Math.abs(de) > 70) g = Math.min(g, 1.5);
    const pMax = F.rollRateMax || 200;
    out.roll = Math.abs(de) < 1 ? 0 : unexpo(clamp(de * 2.6 * (S.soft < 1 ? 0.6 : 1) - (w.p || 0) * 0.15, -pMax * 0.9, pMax * 0.9) / pMax, F.rollExpo ?? 0);
    // the law adds the level g of the bank by itself: the stick gives the rest
    const own = clamp(Math.cos(Math.asin(fy)) * Math.cos(w.roll * D) / Math.max(Math.cos(w.roll * D) ** 2, 0.25), -1.5, 3), dn = g - own;
    out.pitch = dn >= 0 ? unexpo(clamp(dn / ((F.nMax ?? 7) - 1), 0, 1), F.pitchExpo ?? 0) : unexpo(clamp(dn / 4, -0.5, 0), F.pitchExpo ?? 0);
    out.yaw = 0;
    throttle(w, c.kt ?? 420, dt, c);
    return { off, r };
  }

  // ------------------------------------------------------------------------------------------------ helicopter
  /** c: { vn, ve: ground speed wanted (m/s, along +x / +z) | to: {x, z}, max } · alt | agl · hdg (null: as it flies) */
  function heli(w, c, dt) {
    let vx = c.vx ?? 0, vz = c.vz ?? 0;
    if (c.to) {
      const dx = c.to.x - w.x, dz = c.to.z - w.z, d = Math.hypot(dx, dz), v = Math.min(c.max ?? 60, d * 0.22, Math.sqrt(2 * 0.9 * d));
      vx = d > 0.3 ? dx / d * v : 0; vz = d > 0.3 ? dz / d * v : 0;
    }
    const h = w.hdg * D, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    const ef = (vx - w.vx) * fx + (vz - w.vz) * fz, er = (vx - w.vx) * rx + (vz - w.vz) * rz, vf = w.vx * fx + w.vz * fz;
    const wantV = Math.hypot(vx, vz), slow = wantV < 14 && Math.abs(vf) < 20;
    // attitudes: nose down to go faster, bank to slide (slow) or to turn (fast)
    st.iTheta = clamp(st.iTheta + clamp(ef, -4, 4) * dt * (slow ? 0.12 : 0.05), -10, 12);
    st.iPhi = slow ? clamp(st.iPhi + clamp(er, -3, 3) * dt * 0.12, -8, 8) : st.iPhi * (1 - dt);
    const trim = vf > 20 ? 1 : 3.5;
    let th = trim - clamp(ef * (slow ? 1.5 : 1.1), -14, 14) - st.iTheta, ph;
    const hdgWant = c.hdg != null ? c.hdg : wantV > 6 ? bearing(0, 0, vx, vz) : null;
    const he = hdgWant == null ? 0 : wrap(hdgWant - w.hdg);
    if (slow) { ph = clamp(er * 2.2, -12, 12) + st.iPhi - 2; out.yaw = hdgWant == null ? 0 : clamp(he * 0.03, -0.6, 0.6); if (Math.abs(he) < 3) out.yaw = 0; }
    else { ph = clamp(wrap((hdgWant ?? w.hdg) - trackOf(w)) * 0.9, -25, 25); out.yaw = 0; if (Math.abs(he) > 60) th = Math.max(th, 1); }
    th = clamp(th, -16, 16);
    out.pitch = clamp((th - w.pitch) * 0.12 - (w.q || 0) * 0.035, -0.9, 0.9);
    out.roll = clamp((ph - w.roll) * 0.075 - (w.p || 0) * 0.02, -0.9, 0.9);
    // collective: a climb rate for the height
    const surface = Math.max(0, w.ground(w.x, w.z));
    let y = c.alt ?? surface + (c.agl ?? 30);
    if (c.low != null) y = Math.max(y, ahead(w, 5) + c.low, ahead(w, 12) + c.low * 0.6);
    const vsMax = c.vs ?? (w.agl < 25 ? 3 : 7), vs = clamp((y - w.y) * 0.45, -Math.min(vsMax, 1 + w.agl * 0.18), vsMax);
    if (st.iCol == null) st.iCol = w.lever;
    const ev = vs - w.vy;
    st.iCol = clamp(st.iCol + clamp(ev, -3, 3) * dt * 0.05, 0.1, 0.95);
    out.lever = clamp(st.iCol + ev * 0.055 - (w.ay || 0) * 0.03, 0, 1);
  }

  // ------------------------------------------------------------------------------------------------ objectives
  const near = (w, p) => Math.hypot(p.x - w.x, p.z - w.z);
  /** To a point in the air, whatever flies. */
  function goTo(w, p, c, dt) {
    const d = near(w, p), fly = p.y ?? w.y;
    if (heliCat) { const v = (c.kt ?? 110) * KT, dx = p.x - w.x, dz = p.z - w.z, L = d || 1, s = c.stop ? Math.min(v, d * 0.22, Math.sqrt(1.8 * d)) : v; heli(w, { vx: dx / L * s, vz: dz / L * s, alt: fly, low: c.low ?? 25, vs: c.vs }, dt); return d; }
    const V = Math.max(40, speedOf(w));
    wing(w, { hdg: bearing(w.x, w.z, p.x, p.z), gamma: c.level ? undefined : clamp(Math.atan2(fly - w.y, Math.max(d, V * 2)) / D, c.dive ?? K.dive, c.climb ?? K.climb), alt: c.level ? fly : undefined, kt: c.kt, low: c.low ?? 45, bank: c.bank, g: c.g, noAb: c.noAb, tau: c.tau }, dt);
    return d;
  }

  /** The speed at which 31° of bank still takes the sharpest bend of a row of gates, with half of the shorter leg for it. */
  function bendKt(o) {
    if (st.bendOf === o) return st.bend; let v = 999;
    for (let k = 1; k < o.gates.length - 1; k++) {
      const a = o.gates[k - 1], b = o.gates[k], c = o.gates[k + 1], turn = Math.abs(wrap(bearing(b.x, b.z, c.x, c.z) - bearing(a.x, a.z, b.x, b.z)));
      if (turn > 4) v = Math.min(v, Math.sqrt(Math.min(near(a, b), near(b, c)) * 0.4 / Math.tan(Math.min(80, turn / 2) * D) * G * Math.tan(31 * D)) / KT / (st.tas || 1));
    }
    st.bendOf = o; return (st.bend = v * 0.9);
  }

  function gates(w, o, dt) {
    const i = o.index, g = o.gates[i]; if (!g) return level(w, dt);
    const ring = o.def.shape === 'ring' || g.r != null, half = (q) => (ring ? q.r : Math.min(q.hw, 60)), asked = g.kt ?? o.def.kt ?? w.startKt ?? (heliCat ? 90 : Math.min(K.fast, 330)), kt = st.assist && o.gates.length > 1 && (S.soft >= 1 || st.missed) ? Math.min(asked, Math.max(SLOW, st.missed ? 0 : bendKt(o))) : asked, V = Math.max(20, kt * KT);   // (35° of bank: as slow as the sharpest bend of the row asks for; a beginner finds that out)
    const yOf = (q) => q.y + st.off[1] * (ring ? q.r : q.hh) * 0.8, low = o.def.low ?? (heliCat ? 12 : 22), s = (w.x - g.x) * g.nx + (w.z - g.z) * g.nz, y = yOf(g);
    if (heliCat) {
      const lx = -g.nz, lz = g.nx, a = st.off[0] * half(g), d = near(w, g), lat = (w.x - g.x) * lx + (w.z - g.z) * lz;
      if (s > 0 && d > 60 && Math.abs(lat) < d) { if (!st.back || st.back.i !== i) st.back = { i, x: g.x - g.nx * 500, z: g.z - g.nz * 500 }; }   // passed it and missed: back to a point before it
      else if (s < -250) st.back = null;
      if (st.back) { goTo(w, { x: st.back.x, y: y + 20, z: st.back.z }, { kt, low: 15 }, dt); if (near(w, st.back) < 80) st.back = null; return; }
      const lead = clamp(d * 0.45, 0, V * 9), ax = g.x + lx * a - g.nx * lead, az = g.z + lz * a - g.nz * lead, use = -s > V * 2.5 && lead > V ? { x: ax, z: az } : { x: g.x + lx * a + g.nx * V, z: g.z + lz * a + g.nz * V }, L = near(w, use) || 1;
      return heli(w, { vx: (use.x - w.x) / L * V, vz: (use.z - w.z) / L * V, alt: y, low, vs: 9 }, dt);
    }
    // the way through the next gates, drawn once; again when one was missed or it is far beside it
    const done = st.way && i > st.wayTo;
    if (!st.way || done || (i >= st.wayFrom && st.way.s > st.way.marks[i - st.wayFrom] + 40) || Math.abs(st.way.off) > V * 2) {
      const legs = o.gates.slice(i, i + 12).map((q, k) => {
        // through the gate towards the next one (from the last one), as near to its own direction as the hole allows
        const own = bearing(0, 0, q.nx, q.nz), a = k ? o.gates[i + k - 1] : w, b = o.gates[i + k + 1]; let h = own;
        if (b) h = own + clamp(wrap(bearing(a.x, a.z, b.x, b.z) - own), -35, 35); return { x: q.x, z: q.z, h, y: yOf(q) };
      }), e = legs[legs.length - 1], [dx, dz] = dir(e.h);
      if (st.way && !done) st.missed = (st.missed || 0) + 1;
      legs.push({ x: e.x + dx * V * 12, z: e.z + dz * V * 12, h: e.h, y: e.y });
      st.way = route(w, legs, radius(kt, category === 'fighter' ? (S.soft < 1 ? 48 : 62) : 24)); st.wayFrom = i; st.wayTo = i + legs.length - 2;
    }
    const loop = st.way.detour && st.way.s < st.way.marks[0] - V * 7;
    follow(w, st.way, { kt, low: loop ? 110 : low, up: loop ? 60 : 0, side: st.off[0] * half(g), noAb: kt < 420 }, dt);
  }

  function bridge(w, o, dt) {
    const b = o.b, n = o.n, V = Math.max(30, speedOf(w)), kt = w.startKt ?? (heliCat ? 100 : 300), s = (w.x - b.x) * n.dx + (w.z - b.z) * n.dz;
    const a = st.off[0] * Math.min(b.half * 0.35, 250), y = (heliCat ? 30 : 36) + st.off[1] * 9, mid = { x: b.x + o.axis.dx * a, z: b.z + o.axis.dz * a };
    st.side0 ??= s > 0 ? 1 : -1;
    if (heliCat) { const p = { x: mid.x - n.dx * st.side0 * V * 3, z: mid.z - n.dz * st.side0 * V * 3 }; if (s * st.side0 < -200) st.side0 = -st.side0; return void goTo(w, { ...p, y }, { kt, low: 15 }, dt); }
    if (!st.way || st.way.s > st.way.marks[1] + 150 || Math.abs(st.way.off) > V * 3) {   // (over it or beside it: again from the other side)
      const sd = s > 0 ? 1 : -1, h = bearing(0, 0, -n.dx * sd, -n.dz * sd), run = Math.min(V * 9, Math.max(V, Math.abs(s) * 0.6)); if (st.way) st.missed = (st.missed || 0) + 1;
      st.way = route(w, [{ x: mid.x + n.dx * sd * (st.way ? V * 9 : run), z: mid.z + n.dz * sd * (st.way ? V * 9 : run), h, y }, { ...mid, h, y }, { x: mid.x - n.dx * sd * V * 9, z: mid.z - n.dz * sd * V * 9, h, y: y + 40 }], radius(kt, category === 'fighter' ? 60 : 25));
    }
    follow(w, st.way, { kt, low: 20, noAb: true }, dt);
  }

  function hover(w, o, dt) {
    const d = o.def, p = { x: d.x + st.off[0] * d.r * 0.55, z: d.z + st.off[1] * d.r * 0.55 }, r = near(w, p);
    if (!heliCat) { notes.add('hover with an aircraft that cannot'); return level(w, dt); }
    const y = d.y + (d.hmin + d.hmax) / 2 + st.off[2] * (d.hmax - d.hmin) * 0.3, high = r > 120 ? y + Math.min(40, r * 0.06) : y;
    heli(w, { to: p, max: (d.kt ?? 115) * KT, alt: high, low: r > 60 ? 15 : null, hdg: r < 40 ? w.hdg : undefined }, dt);
  }

  function pad(w, o, dt) {
    const d = o.def, p = { x: d.x + st.off[0] * d.r * 0.4, z: d.z + st.off[1] * d.r * 0.4 };
    if (!heliCat) { notes.add('pad with an aircraft that cannot'); return level(w, dt); }
    setDown(w, p, d.y, dt);
  }
  /** Down on a spot: over it, still, then straight down. */
  function setDown(w, p, y, dt) {
    const r = near(w, p), gs = Math.hypot(w.vx, w.vz), top = Math.max(y, w.ground(p.x, p.z));
    if (w.onGround && r < 12) { out.pitch = out.roll = out.yaw = 0; out.lever = 0; st.iCol = 0.3; out.brake = 0.5; return; }
    const over = r < 2.5 + st.t * 0 && gs < 1.6, h = w.y - top;
    if (over) st.down = true; if (r > 7) st.down = false;
    if (st.down) heli(w, { to: p, max: 2, alt: top - 6, vs: h < 7 ? 0.8 : 2.2, hdg: w.hdg }, dt);
    else heli(w, { to: p, max: 115 * KT, alt: top + (r > 150 ? 45 : r > 40 ? 22 : 9), low: r > 80 ? 15 : null, hdg: r < 40 ? w.hdg : undefined }, dt);
  }

  function orbit(w, o, dt) {
    const d = o.def, dx = w.x - d.x, dz = w.z - d.z, r = Math.hypot(dx, dz) || 1, sgn = d.dir === 'left' ? -1 : 1, R = (d.rIdeal ?? (d.rmin + d.rmax) / 2) + st.off[0] * (d.rmax - d.rmin) * 0.3, V = Math.max(15, heliCat ? (d.kt ?? 60) * KT : Math.hypot(w.vx, w.vz));
    const y = (d.ymin + d.ymax) / 2 + st.off[1] * (d.ymax - d.ymin) * 0.3, kt = Math.min(d.kt ?? w.startKt ?? (heliCat ? 60 : 280), heliCat ? 1e3 : Math.sqrt(G * R * Math.tan((st.assist ? 27 : S.soft < 1 ? 48 : 64) * D)) / KT / (st.assist ? st.tas : 1));   // (no faster than the circle allows, with a little bank left to correct)
    const a = bearing(d.x, d.z, w.x, w.z), h = a + sgn * (90 - clamp((R - r) / Math.max(40, R * 0.35) * 55, -80, 80));
    if (heliCat) { const [ux, uz] = dir(h + (Math.abs(r - R) < R * 0.4 ? sgn * V / R / D * 1.1 : 0)); return heli(w, { vx: ux * V, vz: uz * V, alt: y, low: 12 }, dt); }
    // on the circle: the bank of its arc, corrected by how far out it is and how fast that grows; else the way in, a tangent
    if (Math.abs(r - R) < R * 0.5 && Math.abs(wrap(h - trackOf(w))) < 70) {
      const out_ = (w.vx * dx + w.vz * dz) / r, om = st.assist ? 0.1 : S.soft < 1 ? 0.25 : 0.4, e = r - R,
        // how fast to come nearer: from outside no steeper than the straight line that touches the circle, from inside no faster than a little more bank can stop
        to = e > 0 ? -Math.min(e * om / 1.6, V * Math.sqrt(1 - (R / r) ** 2)) : Math.min(-e * om / 1.6, Math.sqrt(-2 * e)), lat = V * V / R + 1.6 * om * (out_ - to);
      return wing(w, { bankIs: sgn * clamp(Math.atan(lat / G) / D, -20, 76), alt: y, kt, low: 40, tauG: 0.9, g: 6 }, dt);
    }
    if (r > R * 1.5) { const t = Math.asin(clamp(R / r, 0, 1)) / D; return wing(w, { hdg: (bearing(w.x, w.z, d.x, d.z) - sgn * t + 360) % 360, alt: y, kt, low: 40, tau: 1.8, bank: 60 }, dt); }
    wing(w, { hdg: (h + 360) % 360, alt: y, kt, low: 40, tau: 1.6, bank: 72, g: 6 }, dt);
  }

  /** The end to land on: the target's, else the nearest allowed one that lies ahead. */
  function endFor(w, o) {
    const d = o.def, all = w.ends || [];
    if (o.targetEnd) return o.targetEnd;
    let best = null, cost = 1e12;
    for (const e of all) {
      if (d.runways && !d.runways.includes(e.name)) continue;
      if (d.airports && !d.airports.includes(e.name.split(' ')[0])) continue;
      if ((d.exclude || []).includes(e.name) || e.landing === false || e.length < (category === 'airliner' ? 1900 : 1500)) continue;
      const r = Math.hypot(e.x - w.x, e.z - w.z) + Math.abs(wrap(e.course / D - bearing(w.x, w.z, e.x, e.z))) * 60;
      if (r < cost) { cost = r; best = e; }
    }
    return best;
  }
  function land(w, o, dt) {
    const ils = w.apRunway && (w.ends || []).find((x) => x.name === w.apRunway || x.name.endsWith(` ${w.apRunway}`) && x === (w.ends || []).filter((y) => y.name.endsWith(` ${w.apRunway}`)).sort((p, q) => near(w, p) - near(w, q))[0]);
    if (ils && st.landFor === o.def && ils !== st.land && (!o.def.airports || o.def.airports.includes(ils.name.split(' ')[0])) && (!o.def.runways || o.def.runways.includes(ils.name))) { st.land = ils; st.leg = null; st.way = null; }   // (the one the autopilot is coming in to: of two side by side no other)
    const e = st.land && st.landFor === o.def ? st.land : (st.landFor = o.def, st.leg = null, st.touched = false, st.land = endFor(w, o));
    if (!e) { notes.add('no runway to land on'); return level(w, dt); }
    if (heliCat) return setDown(w, { x: e.x + e.dx * 350, z: e.z + e.dz * 350 }, e.elevation, dt);
    // a long way by airliner: the autopilot, as the briefing says; a beginner takes the last kilometres by hand, the other one lets it land
    if (category === 'airliner' && !w.rt?.mission.manual) {
      const d = near(w, e);
      if (w.ap && !(S.soft < 1 && d < 9000)) { out.pitch = out.roll = out.yaw = 0; out.lever = null; if (w.onGround && w.gs < 45) out.brake = 0.5; return; }
      if (w.ap) press('autopilot', 3); else if (d > 30000 && !w.onGround && st.t - (st.apAt ?? -9) > 6) { st.apAt = st.t; press('autopilot', 3); }
    }
    approach(w, e, dt);
  }
  function approach(w, e, dt) {
    const crs = e.course / D, along = (w.x - e.x) * e.dx + (w.z - e.z) * e.dz, xt = -(w.x - e.x) * e.dz + (w.z - e.z) * e.dx;   // xt > 0: right of the line
    const d = -along, fighter = category === 'fighter', gs = e.gsTan ?? Math.tan(3 * D), h = w.y - e.elevation, V = Math.max(45, speedOf(w));
    const vapp = (w.vapp || (spec.vRef || K.app * KT) + 5 * KT) / KT + (S.off ? 6 : 0), heavyH = fighter ? 3 : 5;
    if (w.onGround || st.touched) {                            // rolled out: straight, idle, brakes
      st.touched = true; out.lever = 0; out.pitch = fighter ? 0 : -0.05; out.roll = 0; out.brake = w.gs < 60 ? 0.8 : 0.35;
      out.yaw = clamp((-xt * 0.02 - wrap(w.hdg - crs) * 0.05), -0.5, 0.5); return;
    }
    // where to join: a place on the final, far enough to slow down and to line up; the way there is drawn once
    const join = fighter ? 8500 : 14000, off = Math.abs(wrap(trackOf(w) - crs)), jk = fighter ? 260 : 210;
    if (st.leg == null) st.leg = d > 2500 && Math.abs(xt) < d * 0.12 && off < 25 ? 'final' : 'join';
    if (st.leg === 'join') {
      if (!st.way || st.way.for !== e || Math.abs(st.way.off) > V * 6) {
        const [dx, dz] = dir(crs), at = (m, up) => ({ x: e.x - dx * m, z: e.z - dz * m, h: crs, y: e.elevation + m * gs + up });
        st.way = route(w, [at(join + jk * KT * 6, 30), at(join, 10)], radius(jk, fighter ? 38 : 21)); st.way.for = e;
      }
      const left = follow(w, st.way, { kt: jk, low: 260, bank: fighter ? 55 : 27, noAb: true, climb: fighter ? 12 : 6, dive: fighter ? -9 : -4, look: fighter ? 3 : 6 }, dt);
      if (left < jk * KT * 4) { st.leg = 'final'; st.way = null; }
      return;
    }
    if (d < 1200 && h > 60 && (Math.abs(xt) > 120 || h > (d + 300) * gs + 120)) { st.leg = 'join'; st.way = null; st.again = (st.again || 0) + 1; }
    // configured on the way in
    const conf = d < (fighter ? 9000 : 11000);
    if (conf && w.kt < (spec.limits?.vle ? spec.limits.vle / KT - 12 : 240) && !w.gearDown) press('gear', 3);
    if (fighter) { if (conf && w.gearDown && w.flapIndex === 0) press('flapsDown', 3); }
    else if (spec.flapDetents) { const n = spec.landingFlapIndex ?? spec.flapDetents.length - 1, next = spec.flapDetents[Math.min(w.flapIndex + 1, spec.flapDetents.length - 1)]; if (d < 15000 && w.flapIndex < n && w.kt < (next.vfe || 1e3) / KT - 8 && (w.flapIndex < 2 || w.gearDown)) press('flapsDown', 2.5); }
    const kt = d > (fighter ? 9000 : 14000) ? (fighter ? 240 : 200) : d > (fighter ? 5000 : 8000) ? (fighter ? 195 : 170) : vapp;
    // the line: heading against the drift, more the farther beside it; the slope: height over the aim point
    const x = xt + st.off[0] * (fighter ? 6 : 8), cut = clamp(x * (d > 4000 ? 0.03 : 0.07), -25, 25);
    const drift = wrap(trackOf(w) - w.hdg); void drift;
    const aim = 300 + (fighter ? 0 : 40), ys = e.elevation + (d + aim) * gs + heavyH, err = clamp((ys - w.y) / Math.max(60, V * (fighter ? 5 : 9)), -0.06, 0.06);
    const flareH = (fighter ? 9 : 14) * (S.soft < 1 ? 1.45 : 1);
    if (h - heavyH < flareH && d < 900) {                      // flare: the sink out, power off, wings level
      const wheels = Math.max(0, h - heavyH), sink = clamp(0.35 + wheels * 0.16, 0.45, 3.4);
      wing(w, { hdg: crs - clamp(x * 0.25, -4, 4), gamma: -Math.asin(sink / V) / D, kt: vapp - 12, bank: 6, firm: true, tauG: 0.9 * (S.soft < 1 ? 0.7 : 1) }, dt);
      if (!fighter && F.law !== 'conventional') {               // a flare is an attitude: a few degrees up, a little more or less by the sink
        const up = (st.att ?? w.pitch) + 3.6 * Math.min(1, (1 - wheels / flareH) * 1.5) + clamp((-Math.max(0.6, wheels * 0.24) - w.vy) * 1.1, -1.2, 2.5);
        out.pitch = clamp((up - w.pitch) * 0.12 * S.soft ** 0.5 - (w.q || 0) * 0.014, -0.5, 0.9);
      }
      out.lever = clamp((h - heavyH) / flareH, 0, 1) * (fighter ? 0.25 : 0.2);
      if (h - heavyH < 6) out.yaw = clamp(-wrap(w.hdg - crs) * 0.09, -0.6, 0.6);
      return;
    }
    st.att = st.att == null ? w.pitch : st.att + (w.pitch - st.att) * Math.min(1, dt / 2);
    wing(w, { hdg: crs - cut, gamma: Math.atan(-gs + err) / D, kt, slope: !fighter, bank: d < 3000 ? 15 : 28, tau: 3, tauG: fighter ? 1.2 : 2.2, brake: h > (d + aim) * gs + 40, noAb: true }, dt);
  }

  /** From the runway into the air: full power, straight, rotate, gear up, then the climb `hdg`. */
  function takeoff(w, dt) {
    const fighter = category === 'fighter', vr = (w.vr || spec.vRotate || 140 * KT) / KT;
    st.heading0 ??= w.hdg; st.line ??= { x: w.x, z: w.z };
    if (heliCat) { heli(w, { to: st.line, max: 3, alt: st.y0 ??= w.y + 25, vs: 4, hdg: st.heading0 }, dt); if (w.agl > 15) st.takeoff = false; return; }
    out.lever = fighter ? (w.short ? 1 : spec.abDetent ?? 1) : 0.95; out.brake = 0; out.roll = w.onGround ? 0 : clamp(-w.roll * 0.03, -0.4, 0.4);
    const [dx, dz] = dir(st.heading0), xt = -(w.x - st.line.x) * dz + (w.z - st.line.z) * dx;
    if (w.onGround) {
      out.yaw = clamp(-xt * 0.03 - wrap(w.hdg - st.heading0) * 0.07, -0.5, 0.5);
      const want = fighter ? 10 : 9; out.pitch = w.kt > vr - 2 ? clamp((want - w.pitch) * 0.12 - (w.q || 0) * 0.10, 0, 0.8) : 0;
      return;
    }
    wing(w, { hdg: st.heading0, gamma: fighter ? 10 : 7, kt: fighter ? 300 : 180, bank: 10, noAb: true }, dt);
    out.lever = Math.max(out.lever, fighter ? spec.abDetent ?? 1 : 0.95);
    if (w.agl > 12 && w.vy > 2 && w.gearDown) press('gear', 4);
    if (w.agl > (fighter ? 60 : 250)) { if (!fighter && w.flapIndex > 0 && w.kt > 190) press('flapsUp', 3); if (fighter || w.flapIndex === 0 || w.agl > 500) { st.takeoff = false; st.levI = out.lever; } }
  }

  function level(w, dt) {
    st.hold ??= { hdg: trackOf(w), alt: w.y };
    if (heliCat) return heli(w, { ...(st.holdAt ??= { to: { x: w.x, z: w.z } }), alt: Math.max(st.hold.alt, 20), low: 20 }, dt);
    wing(w, { ...st.hold, kt: w.startKt ?? K.fast, low: 120 }, dt);
  }
  function climb(w, o, dt) {
    const min = o.def.min; st.hold ??= { hdg: trackOf(w), alt: w.y };
    if (heliCat) { const [dx, dz] = dir(st.hold.hdg), v = 65 * KT; return heli(w, { vx: dx * v, vz: dz * v, alt: min + 30, low: 30, vs: 8 }, dt); }
    const dy = min - w.y, fighter = category === 'fighter';
    wing(w, { hdg: st.hold.hdg, gamma: dy > 0 ? (fighter ? clamp(8 + dy / 60, 10, w.kt > 260 ? 32 : 14) : w.kt > 170 ? 9 : 5) : 1, kt: fighter ? 380 : 230, low: 60 }, dt);
    if (fighter && dy > 900) out.lever = 1; else if (!fighter) out.lever = Math.max(out.lever, 0.9);
  }
  function goaround(w, o, dt) { climb(w, o, dt); out.lever = category === 'fighter' ? spec.abDetent ?? 1 : 1; if (w.vy > 1.5 && w.gearDown && w.agl > 15) press('gear', 4); }
  function ditch(w, o, dt) {
    st.hold ??= { hdg: trackOf(w), alt: 0 };
    const v = (w.vapp || 140 * KT) / KT, h = w.y; if (w.gearDown) press('gear', 5);
    if (spec.flapDetents && w.flapIndex < (spec.landingFlapIndex ?? 3) && w.kt < 190) press('flapsDown', 3);
    const V = Math.max(45, speedOf(w)), sink = h < 25 ? clamp(0.6 + h * 0.12, 0.7, 3.5) : null;
    wing(w, { hdg: st.hold.hdg, gamma: sink ? -Math.asin(sink / V) / D : -clamp(2.2 + (v < w.kt ? 1 : 0), 2, 3.6), kt: v, bank: 15 }, dt);
  }

  const DO = { altitude: climb, bridge, gates, hover, pad, orbit, land, goaround, ditch };
  /** More objective types (the systems' own): (tools, w, objective, dt) → void; false: not mine now. */
  const more = {};

  const tools = { wing, chase, heli, goTo, route, follow, radius, gates, bridge, hover, pad, orbit, land, climb, throttle, setDown, approach, level, press, out, st, notes, spec, category, near, bearing, wrap, clamp, dir, trackOf, speedOf, ahead, skill: S, rnd, D, KT, G };

  function decide(w, dt) {
    const o = w.obj;
    if (o !== st.obj) {                                       // a new objective: read it, pick the (not quite right) aim
      st.obj = o; st.objT = 0; st.hold = null; st.holdAt = null; st.back = null; st.side0 = null; st.way = null; st.leg = null; st.landFor = null; st.touched = false; st.down = false; st.off = [0, 1, 2].map(() => (rnd() * 2 - 1) * S.off);
      if (w.onGround) { st.takeoff = true; st.heading0 = null; st.line = null; st.y0 = null; }
    }
    st.objT += dt; st.assist = w.assist && !heliCat; st.tas = st.assist ? clamp(speedOf(w) / Math.max(50, w.kt * KT), 1, 1.6) : 1;
    if (!o) return level(w, dt);
    if (st.takeoff && (o.cur || o).left > 0) { out.pitch = out.roll = out.yaw = 0; out.lever = 0.05; out.brake = 1; return; }   // (on alert: the brakes until the bell)
    if (st.takeoff) { takeoff(w, dt); if (/scramble/.test((o.cur || o).def.type)) out.lever = 1; return; }
    const mine = more[o.def.type];
    if (mine && mine(tools, w, o, dt) !== false) return;
    const f = DO[o.def.type];
    if (f) return f(w, o, dt);
    if (!mine) notes.add(`unknown objective ${o.def.type}`);      // (its own way has nothing to do yet: on the way to it)
    if (o.target) return void goTo(w, { x: o.target.x, y: Math.max(o.target.y ?? 0, w.ground(o.target.x, o.target.z) + 60), z: o.target.z }, {}, dt);
    level(w, dt);
  }

  return {
    skill, notes, more, tools, st, knows: (type) => !!(more[type] || DO[type]),
    step(now, dt) {
      out.press.length = 0; out.brake = 0; out.flare = false; st.t += dt;
      if (S.late) { seen.push({ ...now }); while (seen.length > 2 && seen[1].t <= now.t - S.late) seen.shift(); }
      const w = S.late ? { ...seen[0], onGround: now.onGround, obj: now.obj, sys: now.sys, gearDown: now.gearDown, flapIndex: now.flapIndex, lever: now.lever, speedbrake: now.speedbrake } : now;
      if (st.t < S.wait && !now.onGround) { out.pitch = out.roll = out.yaw = 0; out.lever = null; return out; }   // (reads the strip first)
      if (S.think) {
        // it moves its hand only now and then: between two decisions the stick stays where it was
        st.thinkT -= dt; const ld = st.lastThink ?? 0;
        if (st.thinkT <= 0) { const was = out.press.slice(); decide(w, st.t - ld); st.lastThink = st.t; st.thinkT = S.think * (0.7 + rnd() * 0.6); void was; }
        else if (now.onGround || (now.agl < 25 && !heliCat && now.obj && now.obj.def.type === 'land')) { decide(w, dt); st.lastThink = st.t; }   // (near the ground anybody looks)
      } else decide(w, dt);
      for (const k of ['pitch', 'roll', 'yaw']) if (!Number.isFinite(out[k])) { notes.add(`the pilot's own ${k} is no number (${now.obj?.def.type})`); out[k] = 0; }
      if (st.t > st.nextSlip) { st.slipT = 0.4 + rnd() * 0.8; st.slip = [(rnd() * 2 - 1) * 0.5, (rnd() * 2 - 1) * 0.7]; st.nextSlip = st.t + S.slipEvery * (0.6 + rnd() * 0.8); }
      if (st.slipT > 0) { st.slipT -= dt; if (now.agl > 80 && !now.ap) { st.kept = [out.pitch, out.roll]; return { ...out, pitch: st.slip[0], roll: st.slip[1] }; } }
      return out;
    },
  };
}
