// The crew of every cockpit: hands on the controls, forearms, upper arms, legs, boots. Parts for the Node builds (functions on
// an Airframe, lib/airframe.mjs); the Blender builds read the same parts from blender/common/crew_kit.glb through
// blender/common/crew_kit.py. At run time src/aircraft/cockpit-arms.js lets the forearms and shins follow.
//
//   const look = LOOKS.flight;                                                                  // flight | army | airline
//   const R = await crewHand(a, a.nodes.get('stick'), { tag: 'R', side: 1, grip: 'stick', look, at: [x, y, z], elbow });
//   crewSleeve(a, { tag: 'R', side: 1, look, wrist: R.wrist, elbow });                          // elbow about 0.25 … 0.29 m away
//   crewUpperArm(a, a.root, { side: 1, look, elbow, shoulder });
//   crewThigh(a, a.root, { side: 1, look, hip, knee });
//   const F = await crewBoot(a, a.nodes.get('pedal_R'), { tag: 'foot_R', side: 1, look, at });  // `at`: under the ball of the foot
//   crewShin(a, { tag: 'foot_R', side: 1, look, knee, ankle: F.ankle });
//
// Positions are the game's (x right, y up, -Z ahead, metres, all controls at rest). Grips and their frames: hand.mjs.
// Colour is per vertex and there is no texture: one material 'crew' for everything. In the game batchParts()
// (src/aircraft/cockpit-parts.js) draws all of it in one call.
import * as THREE from 'three';
import { hand, GRIPS } from './hand.mjs';
import { ANKLE, boot, shin, sleeve, thigh, upperArm } from './cloth.mjs';

export { GRIPS, ANKLE };
const lin = c => new THREE.Color(c).toArray();
const glove = (back, palm, cuff) => ({ back: lin(back), palm: lin(palm), cuff: lin(cuff) });
export const LOOKS = {
  // sage green suit and gloves with grey leather palms
  flight: { suit: '#5f6b51', trim: '#4d5942', dark: '#262d24', boot: '#25282a', sock: '#2c302f', hand: glove('#4b5841', '#817f71', '#3c4634') },
  // army aviator: camouflage without the pattern of any real army, dark tan gloves
  army: { suit: '#857c62', camo: ['#857c62', '#5d6749', '#4d4233'], trim: '#776f57', dark: '#37352b', boot: '#7d6a50', sock: '#6d5d47', hand: glove('#6b6450', '#4a4539', '#5a5443') },
  // captain: dark jacket with four stripes, white cuff, bare hands
  airline: { suit: '#1f2636', legs: '#1f2534', jacket: true, stripes: 4, braid: '#c9a552', shirt: '#e4e6e6', trim: '#1b2130', dark: '#10141d', boot: '#17181a',
    hand: { skin: lin('#bd8c6b'), knuckle: lin('#ab6d54'), nail: lin('#d3a48f') } },
};
LOOKS.officer = { ...LOOKS.airline, stripes: 3 };

export function crewMaterial(a) {
  if (!a.materials.has('crew')) a.paint('crew', { rough: .84, metal: 0, fine: true });
  return 'crew';
}
const V = p => new THREE.Vector3(...p), ONE = new THREE.Vector3(1, 1, 1), AHEAD = new THREE.Vector3(0, 0, -1);
const away = (from, to) => Math.hypot(...to.map((v, k) => v - from[k]));
const aim = (from, to) => new THREE.Matrix4().compose(V(from), new THREE.Quaternion().setFromUnitVectors(AHEAD, V(to).sub(V(from)).normalize()), ONE);
const pose = (at, turn) => new THREE.Matrix4().compose(V(at), !turn ? new THREE.Quaternion() : turn.isQuaternion ? turn : new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), ONE);
const move = (p, m) => V(p).applyMatrix4(m).toArray();

function put(a, node, geometry, colour, matrix) {
  a.add(node, crewMaterial(a), (p, i) => colour[i], geometry.clone().applyMatrix4(matrix));
}
/** The one mesh of a part made by cloth.mjs. */
function whole(piece) {
  const { p, n, c, i } = piece.root.groups.get('crew'), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(i);
  return [g, Array.from({ length: c.length / 3 }, (_, k) => c.slice(3 * k, 3 * k + 3))];
}

/**
 * Puts a hand on a control and `wrist_<tag>` below it. `turn`: Euler angles or a quaternion that tilt the grip's frame. A
 * stick between the knees: turn the hand about the stick, about [0, .6, 0] for the right hand, until the arm comes from the
 * elbow without a bend at the wrist (more than 40° is reported). `shape`: distance function of a control of another size.
 */
export async function crewHand(a, control, { tag, side = 1, grip, look, at, turn, elbow, shape, triangles }) {
  const m = pose(at, turn), local = elbow && move(elbow, m.clone().invert());
  const h = await hand(grip, { side, paint: look.hand, control: shape, triangles, elbow: local }), wrist = move(h.wrist, m);
  const bend = Math.acos(Math.min(1, V(h.elbow).dot(V(h.natural)))) * 180 / Math.PI;
  if (bend > 40) console.warn(`crew: ${tag} (${grip}) bends ${bend.toFixed(0)} degrees at the wrist`);
  put(a, control, h.geometry, h.colour, m);
  a.node('wrist_' + tag, wrist, control);
  return { wrist, bend, triangles: h.triangles };
}
function limb(a, make, { tag, side, look, from, to, parent = a.root, ...rest }) {
  const node = a.node('sleeve_' + tag, from, parent);
  put(a, node, ...whole(make(look, { side, length: away(from, to), ...rest })), new THREE.Matrix4().makeTranslation(...from));   // along -Z: the game aims it
}
export const crewSleeve = (a, { elbow, wrist, ...o }) => limb(a, sleeve, { ...o, from: elbow, to: wrist });
export const crewShin = (a, { knee, ankle, ...o }) => limb(a, shin, { ...o, from: knee, to: ankle });
export function crewUpperArm(a, node, { side, look, elbow, shoulder }) {
  put(a, node, ...whole(upperArm(look, { side, length: away(elbow, shoulder) })), aim(elbow, shoulder));
}
export function crewThigh(a, node, { side, look, hip, knee }) {
  put(a, node, ...whole(thigh(look, { side, length: away(hip, knee) })), aim(hip, knee));
}
export async function crewBoot(a, pedal, { tag, side, look, at, turn }) {
  const m = pose(at, turn), ankle = move(ANKLE, m);
  put(a, pedal, ...whole(await boot(look, { side })), m);
  a.node('wrist_' + tag, ankle, pedal);
  return { ankle };
}

/** Lengths of the parts in blender/common/crew_kit.glb. */
export const LENGTH = { sleeve: .27, upper: .28, thigh: .43, shin: .40 };
/** Which hands the library holds: the gloves for the military grips, the bare hand for the airliners. */
export const LIBRARY = { flight: ['stick', 'throttle'], army: ['stick', 'twist'], airline: ['stick', 'yoke', 'lever'] };
export const parts = { sleeve, upper: upperArm, thigh, shin, boot };
export { whole };
