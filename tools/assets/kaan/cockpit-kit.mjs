// Common mechanical details in the non-functional KAAN cockpit trim.
import { dark } from './cabin.mjs';

export const metal = '#84949f', rubberLip = '#10151b', amber = '#e7a438';
export const graphite = '#1b242c', charcoal = '#242c34';
export const tau = 2 * Math.PI;
export const Z = [0, 0, 1], Y = [0, 1, 0];
export const solid = 'solid', alloy = 'alloy';
export const front = (x, y, z, w, h) => [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z],
  [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]];
export const top = (x, y, z, w, d) => [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2],
  [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]];
export const recessed = (x, y, z, d, along) => [x, y + (along ? d : 0), z + (along ? 0 : d)];

// The grips and the gloves on them are drawn over the middle of the consoles.
// `reach` takes them forward to where the widest view still shows both hands.
export const reach = [0, .02, -.18];
export const reached = p => p.map((v, i) => v + reach[i]);
export function onGrips(a, draw) {
  const { add, node } = a;
  a.add = (part, mat, tint, geo, opts) => add.call(a, part, mat, tint, geo.translate(...reach), opts);
  a.node = (name, pivot, parent) => node.call(a, name, reached(pivot), parent);
  try { draw(); } finally { delete a.add; delete a.node; }
}

export function screw(a, x, y, z, vertical = false, k = 1) {
  fastener(a, a.root, [x, y, z], vertical ? Y : Z, k * .77, true);
}

export function rotary(a, x, y, z, radius, angle, vertical = false) {
  const p = d => recessed(x, y, z, d * radius, vertical);
  const side = vertical ? Y : Z;
  a.rod(a.root, solid, rubberLip, p(0), p(.18), radius * 1.18, { sides: 20 });
  a.rod(a.root, alloy, metal, p(.18), p(.33), radius * 1.02, { sides: 20 });
  a.rod(a.root, solid, '#353e49', p(.33), p(1.31), radius, { endRadius: radius * .91, sides: 16 });
  a.rod(a.root, solid, '#535b63', p(1.305), p(1.41), radius * .84, { sides: 16 });
  for (let j = 0; j < 10; j++) {
    const c = Math.cos(tau * j / 10), s = Math.sin(tau * j / 10);
    const o = (f, d) => {
      const k = f * radius;
      const point = p(d);
      point[0] += k * c;
      point[vertical ? 2 : 1] += k * s;
      return point;
    };
    a.rod(a.root, solid, '#171d22', o(.986, .36), o(.91, 1.33), .063 * radius, { sides: 4, open: true });
    if (s > -.65) a.rod(a.root, solid, '#b3c1bf', o(1.34, .043), o(1.51, .043), .047 * radius, { sides: 4 });
  }
  a.ring(a.root, solid, '#252f36', p(1.411), side, .62 * radius, .039 * radius, { sides: 14, rings: 4 });
  const loc = p(1.44);
  loc[0] += radius * .439 * Math.sin(angle);
  loc[vertical ? 2 : 1] += radius * (vertical ? -.439 : .439) * Math.cos(angle);
  const scale = vertical ? [.144, .072, .811] : [.144, .811, .072];
  a.box(a.root, solid, '#e5dfcd', loc, scale.map(s => s * radius), { rotation: vertical ? [0, -angle, 0] : [0, 0, -angle] });
}

export function rocker(a, x, y, z, left, active) {
  a.rod(a.root, solid, rubberLip, [x, y, z], [x, y + .006, z], .016, { sides: 10 });
  a.rod(a.root, alloy, '#818a8b', [x, y + .005, z], [x, y + .012, z], .013, { sides: 6 });
  const tip = [x, y + .038, z + (left ? -.016 : .016)];
  a.rod(a.root, alloy, '#d1cbc0', [x, y + .01, z], tip, .0041, { endRadius: .005, sides: 8 });
  a.ellipsoid(a.root, solid, active ? '#bcc5bb' : '#565e62', tip, [.0066, .008, .007], { sides: 7, rings: 4 });
}

// Recessed socket on an arbitrary surface. Washers and sockets stay in
// their owner's rigid batch even on the moving canopy and the stick.
export function fastener(a, node, at, normal, size = 1, bright = false) {
  const length = Math.hypot(...normal);
  const n = normal.map(v => v / length);
  const l = Math.hypot(n[0], n[2]);
  const u = l ? [n[2] / l, 0, -n[0] / l] : [1, 0, 0];
  const v = [n[1] * u[2], n[2] * u[0] - n[0] * u[2], -n[1] * u[0]];
  const edge = (t, r, d) => {
    const x = Math.cos(t * tau) * r, y = Math.sin(t * tau) * r;
    return at.map((p, k) => p + size * (n[k] * d + x * u[k] + y * v[k]));
  };
  // Visible caps plus one turned bevel, without four sets of hidden cylinder backs.
  const cap = (c, r, d, m) => a.face(node, solid, c, Array.from({ length: m }, (_, i) => edge(i / m, r, d)));
  cap('#0f161c', .0076, .00044, 8);
  const steel = bright ? '#8c999c' : '#50606a';
  a.grid(node, solid, steel, 8, 1, (t, f) => edge(t, f ? .0056 : .0066, f ? .0012 : .00043), { wrapU: true });
  cap(steel, .0056, .0012, 8);
  cap(bright ? '#62696a' : '#313946', .0046, .00151, 8);
  cap('#10151b', .00243, .00182, 6);
}
