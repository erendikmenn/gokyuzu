// Engines and the small parts of the outside: antennas, lights, sensor windows.
import { along, cowlEnd, engine, section, sides } from './form.mjs';

const tau = 2 * Math.PI, petals = 12;
// F110 family nozzle at its dry (small) setting; the rig opens it (model.js, nozzle.open).
export const nozzle = { hinge: 6.5, exit: 7.31, front: .585, lip: .408 };
// Burnt titanium: every petal has its own tone, none is clean.
const metal = ['#8b8a89', '#767574', '#96938f', '#827f7c', '#8c8b8b', '#706e6d'];

function exhaust(a, s) {
  const mat = 'steel', x = s * engine.x, y = engine.y, tail = s < 0 ? 1 : 2;
  const body = a.nodes.get('airframe');
  a.node('engine_' + tail, [x, y, 5.2]);
  a.node('nozzle_' + tail, [x, y, nozzle.exit]);
  const flaps = a.node('petals_' + tail, [x, y, nozzle.hinge]);
  const point = (z, r, angle) => [x + r * Math.cos(angle), y + r * Math.sin(angle), z];
  const band = (part, tint, line, n = 48, reverse = false) => {
    for (let i = 1; i < line.length; i++) {
      const [z0, r0] = line[i - 1], [z1, r1] = line[i];
      a.grid(part, mat, tint, n, 1, (u, v) => point(v ? z1 : z0, v ? r1 : r0, u * tau), { reverse, wrapU: true });
    }
  };
  // Dark seal between the toothed cowl and the nozzle, with its actuator fittings.
  band(body, '#2c2826', [[cowlEnd - .25, .55], [6.38, .57], [6.47, .578]]);
  for (let i = 0; i < petals; i++) {
    const q = (i + .5) / petals * tau;
    a.rod(body, mat, '#4a443e', point(6.2, .575, q), point(6.46, .588, q), .017, { sides: 6 });
  }
  // The bright double ring that carries the outer flaps.
  band(body, '#b9b1a4', [[6.462, .578], [6.466, .598], [6.49, .6], [6.494, .586]]);
  band(body, '#d5cec0', [[6.5, .586], [6.504, .602], [6.528, .602], [6.532, .588]]);
  // Tailpipe, seen through the open end: liner, spray bars and the turbine's exit.
  band(body, '#3a322d', [[6.56, .45], [5.7, .46], [5.0, .45]], 32);
  const face = z => Array.from({ length: 24 }, (_, i) => point(z, .455, i / 24 * tau));
  a.face(body, mat, '#0d0b0b', face(5.02));
  for (const [z, r, tube, tint] of [[5.2, .36, .018, '#5b4a3f'], [5.2, .2, .018, '#4c3f37'], [6.2, .447, .01, '#6b5546']]) {
    a.ring(body, mat, tint, [x, y, z], [0, 0, 1], r, tube, { sides: 28, rings: 5 });
  }
  for (let i = 0; i < 8; i++) a.rod(body, mat, '#4a3d35', point(5.21, .08, i / 8 * tau), point(5.21, .44, i / 8 * tau), .011, { sides: 5 });

  // Outer flaps with a recessed seal between each pair, and the divergent flaps inside them.
  const d = tau / petals, line = [[0, 0], [.34, .012], [.72, .012], [1, 0]];
  const outer = (v, q, lift = 0) => point(nozzle.hinge + .012 + v * (nozzle.exit - nozzle.hinge - .012), nozzle.front + (nozzle.lip - nozzle.front) * v ** 1.12 + lift, q);
  const heat = (tint, k) => ([, , z]) => { const u = (z - nozzle.hinge) / .81; return tint.map((c, i) => c * k * (1 - .34 * u ** 3 + [.04, .01, .01][i] * u)); };
  for (let i = 0; i < petals; i++) {
    const q = i * d + (s > 0 ? .11 : -.11), tint = linear(metal[(i * 5 + tail) % metal.length]);
    const w = .43 * d;
    a.grid(flaps, mat, heat(tint, 1), 4, 5, (u, v) => outer(v, q + (2 * u - 1) * w, .009 + .006 * (1 - (2 * u - 1) ** 2)));
    a.grid(flaps, mat, heat(tint, .42), 1, 3, (u, v) => outer(v, q + d / 2 + (2 * u - 1) * .1 * d, .001));
    for (const e of [-1, 1]) a.grid(flaps, mat, '#2a2522', 1, 3, (u, v) => outer(v, q + e * w, .009 * (1 - u)), { reverse: e < 0 });
    // Lip and the small slot near the end of each flap.
    a.grid(flaps, mat, '#8f8a84', 4, 1, (u, v) => outer(1, q + (u - .5) * d, .013 - .034 * v), { reverse: true });
    a.quad(flaps, mat, '#171413', [outer(.86, q - .13 * d, .0165), outer(.86, q - .07 * d, .0165), outer(.985, q - .07 * d, .0165), outer(.985, q - .13 * d, .0165)]);
    // Inside: the divergent flap from the lip to the throat, then the convergent one back to the liner.
    const walls = [[nozzle.exit - .004, .39], [7.1, .366], [6.93, .356], [6.74, .39], [6.54, .452]];
    for (const [o, wide, t, lift] of [[0, .47, i % 2 ? '#3d3732' : '#48403a', 0], [.5, .1, '#211d1b', -.005]]) for (let k = 1; k < walls.length; k++) {
      const [z0, r0] = walls[k - 1], [z1, r1] = walls[k];
      a.grid(flaps, mat, ([, , z]) => linear(t).map(c => c * (1 - .5 * (nozzle.exit - z) / .77)), o ? 1 : 4, 1,
        (u, v) => point(v ? z1 : z0, (v ? r1 : r0) + lift, q + (o + (2 * u - 1) * wide) * d));
    }
  }
}
const linear = hex => { const n = parseInt(hex.slice(1), 16); return [16, 8, 0].map(k => { const c = (n >> k & 255) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); };

function trim(a) {
  const part = a.nodes.get('airframe');
  // White antenna housing behind the canopy: a low box with raked ends on a thin foot.
  const spine = z => section(z, 0, false, 1)[1];
  const slab = (color, [z0, z1, w, y], [Z0, Z1, W, Y]) => {
    const low = [[-w, z0], [w, z0], [w, z1], [-w, z1]].map(([x, z]) => [x, section(z, along(z, false, p => p[0] < Math.abs(x)), false, 1)[1] + y, z]);
    const high = [[-W, Z0], [W, Z0], [W, Z1], [-W, Z1]].map(([x, z]) => [x, spine(z) + Y, z]);
    for (let i = 0; i < 4; i++) a.quad(part, 'solid', color, [low[i], low[(i + 1) % 4], high[(i + 1) % 4], high[i]], { reverse: true });
    a.face(part, 'solid', color, high, { reverse: true });
  };
  slab('#b3bfc8', [-4.62, -4.08, .15, -.012], [-4.6, -4.1, .13, .008]);
  slab('#eef1f2', [-4.57, -4.13, .105, -.004], [-4.47, -4.18, .072, .1]);
  // Anti-collision lights: a low red lens on the spine and one under the belly.
  for (const [name, z, lower] of [['top', -1.9, false], ['bottom', -2.6, true]]) {
    const [, y] = section(z, 0, lower, 1), s = lower ? -1 : 1;
    a.node('light_beacon_' + name, [0, y + .07 * s, z]);
    a.ellipsoid(part, 'solid', '#8b959c', [0, y, z], [.075, .018, .1], { sides: 12, rings: 5 });
    a.ellipsoid(part, 'solid', '#c23040', [0, y + .015 * s, z], [.042, .038, .06], { sides: 12, rings: 6 });
  }
  // Tail light on top of the parachute housing.
  a.node('light_tail', [0, .075, 7.17]);
  a.ellipsoid(part, 'solid', '#f0ead8', [0, .068, 7.13], [.032, .026, .05], { sides: 10, rings: 5 });
  for (const s of sides) {
    // Blade antenna low on the nose, as on the prototype.
    const t = .78, [x, y, z] = section(-9.13, t, true, s);
    const root = [[x - s * .01, y + .075, z + .07], [x - s * .01, y - .085, z + .005], [x - s * .01, y - .075, z - .105], [x - s * .01, y + .03, z - .06]];
    const tip = root.map(([px, py, pz]) => [px + s * .05, y + (py - y) * .75, z + (pz - z) * .7]);
    for (let i = 0; i < 4; i++) a.quad(part, 'solid', '#23292e', [root[i], root[(i + 1) % 4], tip[(i + 1) % 4], tip[i]], { reverse: s < 0 });
    a.face(part, 'solid', '#2f363c', tip, { reverse: s < 0 });
    // Sensor window under the wing root, the drain masts and the static dischargers.
    for (const dz of [1.4, 3.1]) {
      const [mx, my] = section(dz, .3, true, s);
      a.rod(part, 'solid', '#59636b', [mx, my + .01, dz], [mx, my - .07, dz + .05], .011, { endRadius: .008, sides: 6 });
    }
  }
}

export function finish(a) {
  a.paint('steel', { rough: .36, metal: .68 });
  for (const s of sides) exhaust(a, s);
  trim(a);
}
