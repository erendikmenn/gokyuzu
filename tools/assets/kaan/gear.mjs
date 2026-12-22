// The named contacts are at static wheel height, in the same frame as the model.
// Each tyre, recessed rim, spokes and studs form one rigid draw. Every leg swings
// forward about the X axis through its trunnion (see model.js) and ends up inside
// its well: nothing here may leave the outlines below on the way.
import { tyre } from '../lib/airshow-trim.mjs';
import { cut, door, level, well } from '../lib/airframe-bay.mjs';
import { doorOutlines, plain } from './skin.mjs';

const metallic = '#c1c7c8', graphite = '#40454c', white = '#e0e2dd', primer = '#a9ae5c', steel = '#7d868c';
const roof = { nose: -.2, main: .225 };
const { nose, main } = doorOutlines;
const port = outline => outline.map(([x, z]) => [-x, z]);

function bays(a) {
  const hull = a.nodes.get('airframe');
  const take = outline => {
    cut(hull, 'solid', outline, { top: roof.main });
    return cut(hull, 'skin', outline, { top: roof.main, sheet: -.5 });
  };
  const doors = [];
  for (const tail of ['L', 'R']) {
    const mirror = tail === 'L' ? port : o => o;
    for (const [name, outline] of [['nose_', mirror(nose)], ['main_', mirror(main)]]) {
      const skin = take(outline), y = level(skin);
      const hinge = [outline[0][0], y(outline[0][0], (outline[0][1] + outline[1][1]) / 2), (outline[0][1] + outline[1][1]) / 2];
      doors.push({ node: a.node('gear_door_' + name + tail, hinge), skin, outline, y, main: name === 'main_' });
    }
  }
  for (const d of doors) {
    door(a, d.node, 'skin', d.skin, d.outline, { plain, thick: .028, frames: d.main ? 5 : 4 });
    if (d.main) well(a, hull, 'solid', d.outline, d.y, { roof: roof.main });
  }
  // Both nose doors close one well.
  const [left, right] = [doors[0], doors[2]];
  well(a, hull, 'solid', [...nose.slice(0, 3), ...port(nose).slice(0, 2).reverse(), nose[3]],
    (x, z) => (x < 0 ? left : right).y(x, z), { roof: roof.nose });
}

export function landingGear(a) {
  bays(a);
  const stand = -2.35;
  for (const side of [0, -1, 1]) {
    const nose = !side;
    const suffix = nose ? 'nose' : 'main_' + (side < 0 ? 'L' : 'R');
    const x = side * 1.753, z = nose ? -5.474 : 1.089;
    const r = nose ? .314 : .455, halfWidth = nose ? .099 : .153;
    const legX = nose ? 0 : side * 1.47;
    const p = nose ? [0, -.81, -5.207] : [legX, -.70, 1.24];
    const hub = [x, stand + r, z];
    const carrier = a.node('gear_' + suffix, p);
    const pivot = nose ? a.node('gear_nose_steer', p, carrier) : carrier;
    const wheel = a.node('wheel_' + suffix, hub, pivot);
    a.node('contact_' + suffix, [x, stand, z]);
    tyre(a, wheel, hub, r, halfWidth);
    const rod = (start, end, radius, color = metallic, sides = 12) =>
      a.rod(pivot, 'solid', color, start, end, radius, { sides });
    // Points along the leg: 0 is the trunnion, 1 is axle height. `ahead` is in front of it.
    const foot = [legX, nose ? -1.66 : hub[1], z];
    const leg = (t, ahead = 0, out = 0) => [legX + out, p[1] + t * (foot[1] - p[1]), p[2] + t * (foot[2] - p[2]) - ahead];
    const paint = nose ? white : primer, wide = nose ? .19 : .085;
    // Trunnion on the hinge axis, so its ends stay put.
    rod(leg(0, 0, -wide), leg(0, 0, nose ? wide : .15), nose ? .058 : .066, steel, 14);
    rod(leg(0), leg(.62), nose ? .078 : .083, paint, 18);
    rod(leg(.62), leg(.66), nose ? .09 : .094, graphite, 18);
    rod(leg(.66), leg(1), nose ? .054 : .058, '#d9dcdc', 16);
    for (const t of [.16, .4, .56]) rod(leg(t), leg(t + .025), nose ? .088 : .093, t === .4 ? graphite : steel, 16);
    // Folding drag brace, ahead of the leg so that it goes up into the well.
    rod(leg(.55, .06), leg(.28, nose ? .3 : .27), .033, paint);
    rod(leg(.28, nose ? .3 : .27), leg(.04, nose ? .42 : .43), .038, metallic);
    rod(leg(.28, nose ? .3 : .27, -.05), leg(.28, nose ? .3 : .27, .05), .03, graphite, 10);
    rod(leg(.2, .05), leg(.34, .22), .02, '#d9dcdc', 8);
    // Torque links.
    for (const [t0, t1, d] of [[.6, .76, .16], [.93, .76, .16]]) rod(leg(t0, .05), leg(t1, d), .028, metallic, 8);
    rod(leg(.76, .16, -.045), leg(.76, .16, .045), .024, graphite, 8);
    a.cable(pivot, 'solid', '#30353c', [leg(.05, .03, -.088), leg(.35, .02, -.1), leg(.62, .05, -.098), leg(.8, .1, -.07), leg(.97, .03, -.06)], .013, { sides: 6 });
    a.cable(pivot, 'solid', '#8f5a34', [leg(.08, -.02, -.092), leg(.4, -.03, -.1), leg(.66, 0, -.1)], .009, { sides: 5 });
    if (nose) {
      rod([-halfWidth - .062, hub[1], z], [halfWidth + .062, hub[1], z], r * .12, graphite);
      for (const l of [-1, 1]) {
        rod(foot, [l * .139, -1.78, z], .044, white);
        rod([l * .139, -1.78, z], [l * .139, hub[1], z], .04, white);
      }
      rod(leg(.5, .05), leg(.5, .19), .104, graphite, 20);
      rod(leg(.5, .19), leg(.5, .215), .086, '#f2f4df', 20);
      a.node('light_landing', leg(.5, .23), carrier);
    } else {
      rod([legX - side * .075, hub[1], z], [x + side * (halfWidth + .02), hub[1], z], .052, graphite);
      // Brake stack between the leg and the rim.
      rod([legX + side * .066, hub[1], z], [x - side * .1, hub[1], z], r * .4, '#5c6166', 20);
      rod([legX + side * .072, hub[1], z], [legX + side * .088, hub[1], z], r * .47, '#8d9398', 20);
      rod(leg(.94, -.075), leg(.72, -.075), .022, '#a19a68', 8);
    }
  }
}
