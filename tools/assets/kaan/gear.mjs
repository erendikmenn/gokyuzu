// Landing gear, measured on photographs of the taxiing prototype. The named contacts are at static
// wheel height, in the same frame as the model. Each tyre, recessed rim, spokes and studs form one
// rigid draw. Every leg swings forward about the X axis through its trunnion (see model.js) and ends
// up inside its well: nothing here may leave the outlines in skin.mjs on the way.
import { tyre } from '../lib/airshow-trim.mjs';
import { cut, door, level, well } from '../lib/airframe-bay.mjs';
import { along, section } from './form.mjs';
import { doorOutlines, plain } from './skin.mjs';

const alloy = '#c3c9cb', dark = '#3a4148', white = '#e4e7e6', primer = '#8d9247', steel = '#868f94', chrome = '#dfe3e4', rubber = '#1d2125';
const roof = { nose: -.168, main: .3 };
const port = outline => outline.map(([x, z]) => [-x, z]);
const belly = (x, z) => section(z, along(z, true, p => p[0] < Math.abs(x)), true, 1)[1];

function bays(a) {
  const hull = a.nodes.get('airframe');
  // No higher than the well itself: the cockpit's rear wall stands over the nose bay.
  const take = (outline, top) => {
    cut(hull, 'solid', outline, { top, sheet: -9 });
    return cut(hull, 'skin', outline, { top, sheet: -.5 });
  };
  const doors = [];
  for (const tail of ['L', 'R']) {
    const mirror = tail === 'L' ? port : o => o;
    for (const name of ['nose', 'main']) {
      const outline = mirror(doorOutlines[name]), skin = take(outline, roof[name]), y = level(skin);
      const z = (outline[0][1] + outline[1][1]) / 2, hinge = [outline[0][0], y(outline[0][0], z), z];
      doors.push({ node: a.node('gear_door_' + name + '_' + tail, hinge), skin, outline, frames: name === 'main' ? 5 : 4 });
    }
  }
  // The covers of all three slots are one part.
  const slots = a.node('gear_slots');
  const [n, m] = [doorOutlines.noseSlot, doorOutlines.mainSlot];
  for (const [outline, top] of [[n, roof.nose], [port(n), roof.nose], [m, roof.main], [port(m), roof.main]]) doors.push({ node: slots, skin: take(outline, top), outline, frames: 2 });
  for (const d of doors) door(a, d.node, 'skin', d.skin, d.outline, { plain, thick: .024, rim: '#39424a', frames: d.frames });
  // One box above each group of openings. Its foot is dark: no light shows round a closed door.
  const solid = hull.groups.get('solid'), first = solid.p.length;
  const [dn, dm] = [doorOutlines.nose, doorOutlines.main];
  const box = (x0, x1, z0, z1) => [[x1, z0], [x1, z1], [x0, z1], [x0, z0]];
  well(a, hull, 'solid', box(-dn[0][0], dn[0][0], dn[0][1], n[1][1]), belly, { roof: roof.nose });
  const main = box(m[2][0], dm[0][0], dm[0][1], m[1][1]);
  for (const outline of [main, port(main)]) well(a, hull, 'solid', outline, belly, { roof: roof.main });
  for (let i = first; i < solid.p.length; i += 3) {
    if (solid.p[i + 1] < belly(solid.p[i], solid.p[i + 2]) + .03) for (let k = 0; k < 3; k++) solid.c[i + k] *= .1;
  }
}

export function landingGear(a) {
  bays(a);
  noseLeg(a);
  for (const side of [-1, 1]) mainLeg(a, side);
}

const stand = -2.35;
function parts(a, suffix, trunnion, hub, r, halfWidth) {
  const carrier = a.node('gear_' + suffix, trunnion);
  const pivot = suffix === 'nose' ? a.node('gear_nose_steer', trunnion, carrier) : carrier;
  const wheel = a.node('wheel_' + suffix, hub, pivot);
  a.node('contact_' + suffix, [hub[0], stand, hub[2]]);
  tyre(a, wheel, hub, r, halfWidth);
  const draw = part => ({
    rod: (p, q, radius, color = alloy, sides = 12, opts = {}) => a.rod(part, 'solid', color, p, q, radius, { sides, ...opts }),
    box: (color, center, size, opts = {}) => a.box(part, 'solid', color, center, size, { radius: .006, ...opts }),
    hose: (points, radius = .011, color = rubber) => a.cable(part, 'solid', color, points, radius, { sides: 6 }),
  });
  return { carrier, ...draw(pivot), fixed: draw(carrier) };
}
// Two plates and their pin: a torque link folding aft.
function scissor({ rod, box }, top, knee, foot, w) {
  for (const s of [-1, 1]) {
    rod([top[0] + s * w, top[1], top[2]], [knee[0] + s * w * .35, knee[1], knee[2]], .017, alloy, 8);
    rod([foot[0] + s * w, foot[1], foot[2]], [knee[0] + s * w * .35, knee[1], knee[2]], .017, alloy, 8);
  }
  rod([knee[0] - w * .9, knee[1], knee[2]], [knee[0] + w * .9, knee[1], knee[2]], .02, dark, 8);
  for (const p of [top, foot]) rod([p[0] - w * 1.25, p[1], p[2]], [p[0] + w * 1.25, p[1], p[2]], .021, steel, 8);
}

function noseLeg(a) {
  const r = .32, half = .122, hub = [0, stand + r, -5.22], top = [0, -.6, -5.09];
  const leg = parts(a, 'nose', top, hub, r, half), { rod, box, hose, fixed } = leg;
  const at = y => [0, y, top[2] - .13 * (top[1] - y) / (top[1] - hub[1])];
  // Fixed upper part: trunnion, a wide dark casting, the steering unit and the drag brace.
  fixed.rod([-.2, top[1], top[2]], [.2, top[1], top[2]], .05, steel, 14);
  fixed.rod(at(-.6), at(-1.3), .078, '#6f7068', 18);
  for (const s of [-1, 1]) {
    fixed.box(dark, [s * .066, -.98, -5.1], [.03, .72, .15]);
    fixed.rod([s * .066, -1.32, -5.17], [s * .035, -.93, -5.5], .024, alloy, 8);
    fixed.rod([s * .078, -1.355, -5.06], [s * .135, -1.355, -5.06], .052, '#d5dadb', 14);
    fixed.rod([s * .13, -1.355, -5.06], [s * .15, -1.355, -5.06], .026, dark, 10);
    fixed.hose([[s * .06, -.93, -5.01], [s * .095, -1.1, -4.985], [s * .1, -1.27, -4.985], [s * .06, -1.36, -5.0]]);
    fixed.hose([[s * .05, -1.27, -5.2], [s * .085, -1.37, -5.27], [s * .07, -1.47, -5.255], [s * .05, -1.5, -5.18]], .009);
  }
  fixed.box(dark, [0, -1.335, -5.1], [.165, .15, .205], { radius: .02 });
  fixed.rod([-.06, -1.22, -5.19], [.06, -1.22, -5.19], .03, steel, 10);
  fixed.rod([-.045, -.96, -5.47], [.045, -.96, -5.47], .026, dark, 10);
  // Landing and taxi lamps on the front of the steering unit.
  for (const [y, size] of [[-1.31, .052], [-1.43, .04]]) {
    fixed.rod([0, y, -5.18], [0, y, -5.245], size, dark, 16, { endRadius: size * 1.12 });
    fixed.rod([0, y, -5.245], [0, y, -5.252], size, '#f4f6ee', 16);
  }
  a.node('light_landing', [0, -1.31, -5.27], leg.carrier);
  // Turning part: cuff, piston, arched fork.
  rod(at(-1.42), at(-1.47), .078, white, 18);
  rod(at(-1.47), at(-1.5), .066, dark, 18);
  rod(at(-1.5), at(-1.63), .049, chrome, 16);
  scissor(leg, [0, -1.46, -5.04], [0, -1.56, -4.885], [0, -1.66, -5.06], .03);
  box(white, [0, -1.655, -5.165], [.24, .07, .1], { radius: .025 });
  for (const s of [-1, 1]) {
    rod([s * .1, -1.64, -5.165], [s * .15, -1.7, -5.17], .044, white, 10);
    box(white, [s * .157, -1.86, -5.195], [.036, .37, .088], { radius: .012, rotation: [.13, 0, 0] });
    rod([s * .135, hub[1], hub[2]], [s * .182, hub[1], hub[2]], .047, white, 14);
    rod([s * .182, hub[1], hub[2]], [s * .19, hub[1], hub[2]], .026, dark, 10);
    box('#a5632f', [s * .177, -1.79, -5.185], [.006, .1, .02], { radius: .002, rotation: [.13, 0, 0] });
  }
  rod([-.14, hub[1], hub[2]], [.14, hub[1], hub[2]], .03, dark);
}

function mainLeg(a, s) {
  const r = .43, half = .163, x = s * 1.16, hub = [s * 1.52, stand + r, 1.19], top = [x, -.6, 1.29];
  const leg = parts(a, 'main_' + (s < 0 ? 'L' : 'R'), top, hub, r, half), { rod, box, hose } = leg;
  const at = (y, out = 0, aft = 0) => [x + s * out, y, top[2] - .05 * (top[1] - y) / (top[1] - hub[1]) + aft];
  rod([x - s * .16, top[1], top[2]], [x + s * .13, top[1], top[2]], .062, steel, 14);
  // Primed barrel with its lugs, then the bare piston and the axle forging.
  rod(at(-.6), at(-1.5), .088, primer, 20);
  for (const [y, h, c] of [[-.99, .03, '#747a3b'], [-1.2, .05, '#7f8540'], [-1.46, .07, steel]]) rod(at(y), at(y - h), .098, c, 20);
  rod(at(-1.52), at(-1.8), .06, chrome, 18);
  box(steel, at(-1.86, .01), [.15, .2, .17], { radius: .035 });
  rod([x + s * .02, hub[1], hub[2]], [hub[0] + s * (half + .015), hub[1], hub[2]], .05, dark, 14);
  // Brake stack and its housing between the leg and the rim.
  rod([x + s * .115, hub[1], hub[2]], [x + s * .215, hub[1], hub[2]], r * .46, '#5b6166', 24);
  rod([x + s * .1, hub[1], hub[2]], [x + s * .12, hub[1], hub[2]], r * .5, '#8c9398', 24);
  for (let i = 0; i < 6; i++) {
    const q = i / 6 * 2 * Math.PI + .3, p = [0, r * .33 * Math.cos(q), r * .33 * Math.sin(q)];
    rod([x + s * .075, hub[1] + p[1], hub[2] + p[2]], [x + s * .105, hub[1] + p[1], hub[2] + p[2]], .03, '#a9b0b3', 10);
  }
  // The broad brace that runs forward and inboard from the bottom of the barrel.
  const joint = [x - s * .02, -1.5, 1.17], hull = [s * .79, -.93, .7];
  const along2 = t => joint.map((v, i) => v + t * (hull[i] - v));
  rod(joint, along2(.52), .046, alloy, 12);
  rod(along2(.5), along2(1), .036, '#d3d8da', 12);
  for (const [t, w] of [[.03, .062], [.5, .058], [.56, .05]]) rod(along2(t), along2(t + .05), w, steel, 14);
  rod(along2(.12).map((v, i) => i === 1 ? v + .06 : v), along2(.72).map((v, i) => i === 1 ? v + .07 : v), .016, rubber, 7);
  box('#c4cf4a', [x - s * .005, -1.44, 1.155], [.1, .16, .12], { radius: .02, rotation: [-.5, 0, 0] });
  // Downlock actuator, torque link and the brake lines that loop behind the leg.
  rod(at(-1.02, -.05, -.09), along2(.6), .02, chrome, 8);
  scissor(leg, at(-1.5, 0, .09), [x, -1.7, 1.69], at(-1.86, 0, .1), .042);
  for (const [o, k] of [[-.05, .0], [.055, .035]]) {
    hose([at(-1.0, o, .1), at(-1.3, o * 1.2, .12), at(-1.48, o, .24 + k), at(-1.6, o, .37 + k), at(-1.77, o, .36 + k), at(-1.88, o, .2), at(-1.92, .09, .06)], .012);
  }
  hose([at(-.98, .092), at(-1.25, .1, -.01), at(-1.5, .1), at(-1.74, .09, .02)], .009, '#8f5a34');
  // Dark lip of the opening round the leg and the brace.
  box('#14181b', [x, belly(1.16, 1.27) - .003, 1.275], [.25, .004, .27], { radius: 0 });
  box('#14181b', [hull[0] + s * .012, belly(.79, .72) - .003, .73], [.14, .004, .19], { radius: 0 });
}
