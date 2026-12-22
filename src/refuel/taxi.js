// Ground handling of the tanker: a taxi line with rounded corners and the pedal / thrust / brake inputs that make the
// flight model roll along it. The main wheels are steered onto the line (pure pursuit), with the nose wheel inputs a
// pilot would give; nothing is moved by hand.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** Rounded polyline sampled every ~2 m: { x, z, s (distance), v (speed limit) } arrays and its length. */
export function taxiLine(points, { radius = 34, vMax = 10, ay = 1.0, decel = 0.55 } = {}) {
  const P = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.5);
  const x = [P[0].x], z = [P[0].z], cap = [vMax];
  const line = (ax, az, bx, bz, v) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2));
    for (let i = 1; i <= n; i++) { x.push(ax + (bx - ax) * i / n); z.push(az + (bz - az) * i / n); cap.push(v); }
  };
  let cx = P[0].x, cz = P[0].z;
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1];
    const la = Math.hypot(b.x - a.x, b.z - a.z), lb = Math.hypot(c.x - b.x, c.z - b.z);
    const ux = (b.x - a.x) / la, uz = (b.z - a.z) / la, wx = (c.x - b.x) / lb, wz = (c.z - b.z) / lb;
    const turn = Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz), half = Math.tan(Math.abs(turn) / 2);
    if (Math.abs(turn) < 0.02) { line(cx, cz, b.x, b.z, vMax); cx = b.x; cz = b.z; continue; }
    const cut = Math.min(radius * half, la * (i > 1 ? 0.5 : 0.98), lb * (i < P.length - 2 ? 0.5 : 0.7)), R = cut / half;
    const sx = b.x - ux * cut, sz = b.z - uz * cut;
    line(cx, cz, sx, sz, vMax);
    const v = Math.min(vMax, Math.sqrt(ay * R)), side = Math.sign(turn);
    const ox = sx - uz * side * R, oz = sz + ux * side * R;      // the arc's centre, right of the travel for a right turn
    const n = Math.max(3, Math.ceil(R * Math.abs(turn) / 2));
    for (let k = 1; k <= n; k++) {
      const t = turn * k / n, rx = sx - ox, rz = sz - oz;
      x.push(ox + rx * Math.cos(t) - rz * Math.sin(t)); z.push(oz + rx * Math.sin(t) + rz * Math.cos(t)); cap.push(v);
    }
    cx = x[x.length - 1]; cz = z[z.length - 1];
  }
  const e = P[P.length - 1];
  line(cx, cz, e.x, e.z, vMax);
  const n = x.length, s = [0], v = cap.slice();
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
  v[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * decel * (s[i + 1] - s[i])));
  return { x, z, s, v, length: s[n - 1], n };
}

/**
 * Follows a taxi line with a FixedWingModel: step(m, dt, inp) writes yaw / throttle / brake into inp and returns the
 * distance to go. wheelbase and mainZ (the main wheels aft of the model's origin) in metres.
 */
export function createTaxi(line, { wheelbase, mainZ, steerMax, steerPedal }) {
  let k = 0, hold = 0;
  return {
    line,
    get index() { return k; },
    step(m, dt, inp) {
      const h = m.heading * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h);
      const px = m.position.x - fx * mainZ, pz = m.position.z - fz * mainZ;
      while (k + 1 < line.n && Math.hypot(line.x[k + 1] - px, line.z[k + 1] - pz) <= Math.hypot(line.x[k] - px, line.z[k] - pz)) k++;
      const speed = m.groundSpeed, look = clamp(6 + speed * 1.1, 8, 16);
      let j = k;
      while (j + 1 < line.n && line.s[j] - line.s[k] < look) j++;
      let tx = line.x[j], tz = line.z[j];
      if (j === line.n - 1) {                                   // past the end: keep the last leg's direction
        const i = Math.max(0, line.n - 4), L = Math.hypot(tx - line.x[i], tz - line.z[i]) || 1, more = look - (line.s[j] - line.s[k]);
        tx += (tx - line.x[i]) / L * more; tz += (tz - line.z[i]) / L * more;
      }
      const a = wrap(Math.atan2(tx - px, -(tz - pz)) - h), d = Math.hypot(tx - px, tz - pz);
      const steer = Math.atan2(2 * wheelbase * Math.sin(a), d);
      const full = Math.max(steerMax / (1 + (speed / 6) ** 2), steerPedal) * Math.PI / 180;
      inp.yaw = clamp(steer / full, -1, 1);
      // the point that has to stop on the stand is the model's origin; the wheels trail it
      const left = line.length - line.s[k] - mainZ;
      const want = Math.max(left > 0.35 ? 0.35 : 0, Math.min(line.v[Math.min(k + 1, line.n - 1)], Math.sqrt(Math.max(0, 2 * 0.45 * (left - 0.3)))));
      const err = want - speed;
      inp.throttle = err > 0.02 ? clamp(0.03 + err * 0.07, 0, 0.2) : 0;
      inp.brake = err < -0.2 ? clamp(-err * 0.22, 0, 0.55) : 0;
      if (left <= 0.35) { inp.brake = 0.5; inp.throttle = 0; hold += dt; } else hold = 0;
      return hold > 0.5 && speed < 0.05 ? 0 : Math.max(left, 0.01);
    },
  };
}
