#!/usr/bin/env node
// Living cockpit of the F-16: the stick, the throttle, the pedals and the gear handle become nodes of their own (cut out of the
// baked mesh ck_main, with their UVs), and the pilot's hands, arms and legs of the shared crew kit (../crew) hold them.
// Runs on the shipped files (desktop and phone) and after a rebuild (by hand, order in blender/aircraft/f16/make_all.sh); a second run replaces
// the crew and changes nothing else. In the game: src/aircraft/f16/cockpit.js.
//
// usage: node tools/assets/f16/cockpit-crew.mjs [--root <repo>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Airframe } from '../lib/airframe.mjs';
import { readGlb, writeGlb, writeFileAtomic } from '../lib/glb.mjs';
import { crewBoot, crewHand, crewMaterial, crewShin, crewSleeve, crewThigh, crewUpperArm, LOOKS } from '../crew/kit.mjs';
import { lap } from './pilot.mjs';
import { addNodes, cutParts, nodeIndex, removeNodes } from './splice.mjs';

// Boxes around the parts in ck_main (game axes: x right, y up, -Z ahead, metres; blender/aircraft/f16/f16_ck_geom.py).
// Pivots: the stick bends at the top of its boot, the throttle slides, the pedals slide, the gear handle turns in its slot.
export const CONTROLS = [
  { name: 'cockpit_stick', pivot: [.300, .392, -4.770], lo: [.255, .400, -4.856], hi: [.326, .562, -4.750], faces: 712 },
  { name: 'cockpit_throttle', pivot: [-.292, .366, -4.735], lo: [-.325, .340, -4.852], hi: [-.250, .530, -4.690], faces: 732 },
  { name: 'cockpit_pedal_L', pivot: [-.120, .140, -5.535], lo: [-.170, .048, -5.646], hi: [-.070, .228, -5.490], faces: 40 },
  { name: 'cockpit_pedal_R', pivot: [.120, .140, -5.535], lo: [.070, .048, -5.646], hi: [.170, .228, -5.490], faces: 40 },
  { name: 'cockpit_gear_handle', pivot: [-.2485, .2766, -4.9585], lo: [-.258, .260, -4.963], hi: [-.203, .297, -4.890], faces: 220 },
];

// Hand on the side stick: the grip leans 12 degrees ahead and 5 inboard, 38 x 48 mm where the palm lies.
const LEAN = new THREE.Vector3(-.0879, .9765, -.1967).normalize();
export const STICK = { at: [.2936, .482, -4.784], turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), LEAN),
  shape: ([x, , z]) => (Math.hypot(x / .0195, z / .0245) - 1) * .0195 };
// Throttle head (build_throttle), side view about THROTTLE.at: ahead, up.
export const THROTTLE = { at: [-.291, .484, -4.786] };
const HEAD = [[.057, -.006], [.051, .026], [.036, .035], [.011, .033], [-.016, .025], [-.041, .013], [-.061, -.012], [-.075, -.043], [-.040, -.076],
  [.010, -.077], [.034, -.069], [.050, -.040]];
export function headShape([x, y, z]) {
  let d = Infinity, inside = false;
  const u = -z, v = y;
  for (let i = 0, j = HEAD.length - 1; i < HEAD.length; j = i++) {
    const [ax, ay] = HEAD[j], [bx, by] = HEAD[i], ex = bx - ax, ey = by - ay;
    const t = Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(u - ax - t * ex, v - ay - t * ey));
    if ((ay > v) !== (by > v) && u < ax + (v - ay) / (by - ay) * ex) inside = !inside;
  }
  const r = .012, side = Math.abs(x) - .031 + r, face = (inside ? -d : d) + r;
  return Math.hypot(Math.max(side, 0), Math.max(face, 0)) + Math.min(Math.max(side, face), 0) - r;
}

export const ARM = {
  R: { elbow: [.318, .462, -4.418], shoulder: [.205, .690, -4.290] },
  L: { elbow: [-.322, .474, -4.424], shoulder: [-.205, .690, -4.290] },
};
export const LEG = { hip: [.108, .262, -4.690], knee: [.158, .305, -5.070] };
const SOLE = [.120, .132, -5.516], TILT = 68 * Math.PI / 180;      // ball of the foot on the pedal plate

/** Knee board on the right thigh: a dark board, a clip and two printed cards in a paper that does not glow. */
function kneeBoard(a) {
  const root = a.root, m = new THREE.Matrix4(), hip = new THREE.Vector3(LEG.hip[0], LEG.hip[1], LEG.hip[2]), knee = new THREE.Vector3(...LEG.knee);
  const ahead = knee.clone().sub(hip).normalize(), up = new THREE.Vector3(-.16, 1, 0).addScaledVector(ahead, -ahead.y).normalize(), right = ahead.clone().cross(up).normalize();
  up.copy(right).cross(ahead).normalize();
  const middle = hip.clone().lerp(knee, .60).addScaledVector(up, .104);
  m.makeBasis(right, up, ahead.clone().negate()).setPosition(middle);
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  const box = (tint, [x, y, z], size, radius = 0) => {
    const g = a.constructor.prototype.box, p = new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
    g.call(a, root, 'crew', tint, p, size, { radius, quaternion: q });
  };
  box('#23272a', [0, 0, 0], [.128, .008, .186], .003);
  box('#8d8b7e', [0, .0048, .008], [.108, .0016, .152]);
  box('#3a4045', [0, .0065, -.079], [.060, .007, .018], .002);
  box('#5d6367', [0, .0105, -.079], [.040, .004, .008], .0015);
  // print: heading, two columns of lines, a ruled box
  box('#31353a', [0, .0058, -.056], [.080, .0006, .006]);
  for (let i = 0; i < 9; i++) for (const [x, w] of [[-.027, .040 - .006 * (i % 3)], [.028, .036 - .008 * ((i + 1) % 3)]]) {
    box('#55585a', [x - (.044 - w) / 2, .0058, -.040 + i * .0112], [w, .0005, .0022]);
  }
  box('#6b3a33', [.028, .0058, .072], [.040, .0006, .007]);
  // strap around the thigh
  for (const s of [-1, 1]) box('#2b3029', [s * .073, -.020, .010], [.020, .046, .030], .004);
}

export async function crew() {
  const a = new Airframe('interior'), look = LOOKS.flight;
  crewMaterial(a);
  const node = Object.fromEntries(CONTROLS.map((c) => [c.name, a.node(c.name, c.pivot)]));
  const hands = { R: [node.cockpit_stick, { side: 1, grip: 'stick', ...STICK }], L: [node.cockpit_throttle, { side: -1, grip: 'throttle', at: THROTTLE.at, shape: headShape }] };
  const bend = {};
  for (const [tag, [control, o]] of Object.entries(hands)) {
    const { elbow, shoulder } = ARM[tag], h = await crewHand(a, control, { tag, look, elbow, ...o });
    bend[tag] = h.bend;
    crewSleeve(a, { tag, side: o.side, look, wrist: h.wrist, elbow });
    crewUpperArm(a, a.root, { side: o.side, look, elbow, shoulder });
  }
  for (const [tag, side] of [['L', -1], ['R', 1]]) {
    const at = ([x, y, z]) => [side * x, y, z];
    crewThigh(a, a.root, { side, look, hip: at(LEG.hip), knee: at(LEG.knee) });
    const { ankle } = await crewBoot(a, node['cockpit_pedal_' + tag], { tag: 'foot_' + tag, side, look, at: at(SOLE), turn: [TILT, 0, 0] });
    crewShin(a, { tag: 'foot_' + tag, side, look, knee: at(LEG.knee), ankle });
  }
  kneeBoard(a);
  lap(a, a.root);
  return { a, bend };
}

/** Everything the crew brings: nodes named hand_*, wrist_*, sleeve_*, boot_*, and one still part for thighs, upper arms, board. */
export async function crewGlb() {
  const { a, bend } = await crew(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f16-crew-')), file = path.join(dir, 'crew.glb');
  // the hands and boots leave the controls' nodes for nodes of their own: the controls in the shipped file have a mesh already
  for (const [control, name] of [['cockpit_stick', 'hand_R'], ['cockpit_throttle', 'hand_L'], ['cockpit_pedal_L', 'boot_L'], ['cockpit_pedal_R', 'boot_R']]) {
    const from = a.nodes.get(control), to = { name, pivot: from.pivot, parent: from, groups: from.groups };
    from.groups = new Map();
    a.nodes.set(name, to);
  }
  const still = a.root, body = { name: 'crew_body', pivot: [0, 0, 0], parent: still, groups: still.groups };
  still.groups = new Map();
  a.nodes.set('crew_body', body);
  const { triangles } = await a.save(file), glb = readGlb(fs.readFileSync(file));
  fs.rmSync(dir, { recursive: true });
  return { glb, triangles, bend };
}

const CREW = /^(hand|wrist|sleeve|boot)_|^crew_body$/;
export async function livingCockpit(glb, made) {
  removeNodes(glb, (name) => CREW.test(name));
  if (nodeIndex(glb.json, 'cockpit_stick') < 0) await cutParts(glb, 'ck_main', CONTROLS);
  const below = (parent) => made.glb.json.nodes[nodeIndex(made.glb.json, parent)].children.map((i) => made.glb.json.nodes[i].name);
  const roots = [...below('interior').filter((n) => CREW.test(n)).map((n) => [n, 'interior']),
    ...CONTROLS.flatMap((c) => (made.glb.json.nodes[nodeIndex(made.glb.json, c.name)].children ? below(c.name).map((n) => [n, c.name]) : []))];
  addNodes(glb, made.glb, roots);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--root'), root = path.resolve(i > 0 ? process.argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
  const made = await crewGlb();
  console.log(`crew: ${made.triangles} triangles, wrists bend ${Object.entries(made.bend).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')} degrees`);
  for (const name of ['f16_cockpit.glb', 'f16_cockpit.phone.glb']) {
    const file = path.join(root, 'assets/aircraft/f16', name);
    if (!fs.existsSync(file)) { console.warn(`${name}: not there`); continue; }
    const before = fs.readFileSync(file), glb = readGlb(before);
    await livingCockpit(glb, made);
    const after = writeGlb(glb.json, glb.bin);
    if (!after.equals(before)) writeFileAtomic(file, after);
    console.log(`${name}: ${before.length} -> ${after.length} bytes`);
  }
}
