// Dress only the corridors and telescopic bridges already created by
// blender/airports/{build_buildings,structures}.py. Surveyed stops, bridges,
// door offsets and occupancy remain unchanged in the game metadata.
import { Part } from '../../airport-detail.mjs';
import { distance, lerp, mix } from './kit.mjs';

function pivot(points) {
  let k = points.length-2;
  while (k > 0) {
    let path = 0;
    for (let i = k-1; i < points.length-1; i++) path += distance(points[i], points[i+1]);
    if (path > 1.06*Math.max(1e-6, distance(points[k-1], points.at(-1)))) break;
    k--;
  }
  return k;
}

function cabin(j, start) {
  const end = j.c.at(-1);
  if (!j.occ || j.sh == null || !j.sp) return { xy: lerp(start, end, .62), floor: 3.8 };
  const angle = j.sh*Math.PI/180, s = Math.sin(angle), c = Math.cos(angle);
  const [x, z] = j.sp;
  const front = (end[0]-x)*s-(end[1]-z)*c > -8;
  const [back, side, floor] = j.wide ? (front ? [1.8, 3.25, 4.9] : [14, 3.35, 5.1]) : [1.5, 2.2, 3.4];
  return { xy: [x-s*back-c*(side+2.2), z+c*back-s*(side+2.2)], floor };
}

// One compressed mesh per bridge type, scaled only along the existing passage.
const panes = [[0, .56], [1, .56], [1, .15], [0, .15]];
function corridor() {
  const p = new Part('corridor');
  for (const side of [1, -1]) {
    const z = 1.34*side;
    p.quad('fac_terminal', [.02, 5.52, z], [.98, 5.52, z], [.98, 6.95, z], [.02, 6.95, z], panes);
    for (const x of [.2, .5, .8]) {
      p.quad('grey', [x-.01, 4.6, z*1.055], [x+.01, 4.6, z*1.055],
        [x+.01, 7.44, z*1.055], [x-.01, 7.44, z*1.055]);
    }
    p.quad('dark', [0, 4.58, z], [1, 4.58, z], [1, 4.83, z], [0, 4.83, z]);
  }
  p.quad('white', [0, 7.47, -1.46], [0, 7.47, 1.46], [1, 7.47, 1.46], [1, 7.47, -1.46]);
  return p;
}

function telescope(floor) {
  const p = new Part('tunnel_'+Math.round(floor*10));
  for (const [a, b, width] of [[.26, .52, 1.32], [.58, .85, 1.47]]) {
    const h0 = mix(4.6, floor, a), h1 = mix(4.6, floor, b);
    for (const side of [1, -1]) {
      const z = width*side;
      p.quad('fac_terminal', [a, h0+.87, z], [b, h1+.87, z], [b, h1+2.12, z], [a, h0+2.12, z], panes);
      const band = 1.057*z;
      p.quad('red', [b-.031, h1+.24, band], [b, h1+.24, band], [b, h1+2.38, band], [b-.031, h1+2.38, band]);
    }
    const top = width === 1.32 ? 2.81 : 3.08;
    p.quad('ivory', [a, h0+top, -width], [a, h0+top, width], [b, h1+top, width], [b, h1+top, -width]);
  }
  return p;
}

function rotunda() {
  const p = new Part('rotunda');
  const at = (i, h) => [2.35*Math.cos(i*Math.PI/6), h, 2.35*Math.sin(i*Math.PI/6)];
  for (let i = 0; i < 12; i++)
    p.quad('glass', at(i, 5.68), at(i+1, 5.68), at(i+1, 6.98), at(i, 6.98));
  p.box('dark', [0, 7.96, 0], [1.54, .31, 1.54], 0, 'xXYzZ');
  p.box('lamp', [0, 8.14, 0], [1.17, .08, 1.17], 0, 'Y');
  return p;
}

function connection() {
  // LTAC/LTBJ model each fixed link and the adjoining rotunda on separate
  // terrain anchors. A glazed vertical transfer bay closes the open seam
  // where those anchors sit at different elevations on a sloping apron.
  const p = new Part('connection');
  const at = (i, y, r) => [r*Math.cos(i*Math.PI/4), y, r*Math.sin(i*Math.PI/4)];
  for (let i = 0; i < 8; i++) {
    for (const [bottom, top, radius, mat] of [[-1.5, 4.4, 2.04, 'grey'], [4.4, 4.98, 2.59, 'white'],
      [4.98, 7.35, 2.59, 'fac_terminal'], [7.35, 7.83, 2.59, 'white']]) {
      p.quad(mat, at(i, bottom, radius), at(i+1, bottom, radius), at(i+1, top, radius), at(i, top, radius),
        mat === 'fac_terminal' ? [[0, .56], [.33, .56], [.33, .19], [0, .19]] : undefined);
    }
    p.tri('metal', [0, 7.94, 0], at(i+1, 7.83, 2.59), at(i, 7.83, 2.59));
    p.quad('dark', at(i, 4.4, 2.04), at(i+1, 4.4, 2.04), at(i+1, 4.4, 2.59), at(i, 4.4, 2.59));
  }
  return p;
}

export function bridges({ meta, add }) {
  const fixed = corridor(), joint = rotunda(), connector = connection(), arms = new Map();
  meta.jetbridges.forEach((j, index) => {
    const points = j.c, k = j.fixed ? points.length-1 : pivot(points);
    const name = 'jetbridge_'+index;
    const offset = ([x, z]) => [x-points[0][0], 0, z-points[0][1]];
    function span(part, start, end) {
      const yaw = -Math.atan2(end[1]-start[1], end[0]-start[0]);
      add(name, part, { offset: offset(start), yaw, scale: [distance(start, end), 1, 1] });
    }
    for (let i = 0; i < k; ++i)
      if (distance(points[i], points[i+1]) >= 4) span(fixed, points[i], points[i+1]);
    if (j.fixed) {
      add(name, connector, { offset: offset(points[k]) });
      return;
    }
    const start = points[k], { xy, floor } = cabin(j, start);
    add(name, joint, { offset: offset(start) });
    if (distance(start, xy) < 10) return;
    if (!arms.has(floor)) arms.set(floor, telescope(floor));
    span(arms.get(floor), start, xy);
  });
}
