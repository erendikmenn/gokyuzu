// How somebody on foot comes to a helicopter whose rotor turns: from the front, where the pilot sees him, round the nose and
// never round the tail, to the cabin door on his own side (NWCG, CASA and the CAA of New Zealand say the same). No three.js.
const DEG = Math.PI / 180;
export const DOOR = { x: 1.35, z: -0.1, floor: -0.93 };   // the right cabin door from the centre of gravity: outside its sill; the cabin floor (the left one is its mirror)
const BESIDE = { a: 67, d: 10.7 };                        // where one turns in to the door: ahead of the side, outside the disc (its radius is 8.2 m)
export const STAND = 20.5;                                // m: where they wait for him to come down

/** How near one may come at `a` degrees from the nose (0 ahead, 180 behind): the tail rotor turns 9.7 m behind. */
const near = (a) => { a = Math.abs(a); return a < 75 ? BESIDE.d : a < 100 ? BESIDE.d + (a - 75) / 25 * 4.3 : 15 + (Math.min(a, 180) - 100) / 80 * 4.5; };

/** He would lie under the blades, or by the tail rotor, of a helicopter that stands at (hx, hz). */
export function underRotor(x, z, hx, hz, hdg) {
  const s = Math.sin(hdg * DEG), c = Math.cos(hdg * DEG), dx = x - hx, dz = z - hz;
  return Math.hypot(dx, dz) < Math.max(13, near(Math.atan2(dx * c + dz * s, dx * s - dz * c) / DEG));
}

/** A way as points: way.p[0..way.n-1] { x, z }, way.len m, way.side 1 the right door, -1 the left. */
export const createWay = () => ({ p: Array.from({ length: 14 }, () => ({ x: 0, z: 0 })), n: 0, len: 0, side: 1, a: 0, d: 0 });

/** From (x, z) to the door of a helicopter at (hx, hz), nose hdg. side: keep this one (0: the nearer). */
export function wayTo(way, x, z, hx, hz, hdg, side = 0) {
  const s = Math.sin(hdg * DEG), c = Math.cos(hdg * DEG), dx = x - hx, dz = z - hz, right = dx * c + dz * s, ahead = dx * s - dz * c;
  const a0 = Math.atan2(right, ahead) / DEG, d0 = Math.hypot(right, ahead), k = side || (right >= 0 ? 1 : -1), P = way.p;
  let n = 0, len = 0;
  const put = (r, f) => { const q = P[n++]; q.x = hx + r * c + f * s; q.z = hz + r * s - f * c; if (n > 1) len += Math.hypot(q.x - P[n - 2].x, q.z - P[n - 2].z); };
  put(right, ahead);
  const turn = k * BESIDE.a - a0, m = Math.abs(a0) <= 75 && Math.abs(turn) < 140 ? 1 : Math.min(10, Math.max(1, Math.ceil(Math.abs(turn) / 18)));
  if (m > 1 && d0 < near(a0)) put(Math.sin(a0 * DEG) * near(a0), Math.cos(a0 * DEG) * near(a0));      // (too near the tail: first straight away from it)
  for (let i = 1; i <= m; i++) { const q = i / m, a = a0 + turn * q, d = i === m ? BESIDE.d : Math.max(near(a), d0 + (BESIDE.d - d0) * q); put(Math.sin(a * DEG) * d, Math.cos(a * DEG) * d); }
  put(k * (DOOR.x + 0.4), -DOOR.z);
  way.n = n; way.len = len; way.side = k; way.a = a0; way.d = d0;
  return way;
}

/** The place d metres along it, and the way it goes there (out.a: rotation.y of one who looks along it). */
export function along(way, d, out) {
  const P = way.p;
  for (let i = 0; i < way.n - 1; i++) {
    const a = P[i], b = P[i + 1], x = b.x - a.x, z = b.z - a.z, L = Math.hypot(x, z);
    if (d <= L || i === way.n - 2) { const q = L > 0 ? Math.max(0, Math.min(1, d / L)) : 1; out.x = a.x + x * q; out.z = a.z + z * q; if (L > 1e-6) out.a = Math.atan2(-x, -z); return out; }
    d -= L;
  }
  return out;
}
