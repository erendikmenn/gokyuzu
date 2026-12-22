#!/usr/bin/env node
// Finishes the outside of the shipped F-16 where it ended in flat faces: the intake becomes a duct that bends up to the fan, the
// parachute housing gets its rounded cap, the missiles their nozzles, the speedbrakes their ribbed inner side; the pilot seen
// through the canopy is the one of the cockpit (shared crew kit, pilot.mjs) with the hands on stick and throttle.
// Runs on the shipped files and after a rebuild (by hand, order in blender/aircraft/f16/make_all.sh); a file that has the parts
// is left alone (the rings of the duct are read from the plain one).
// Shapes after openly licensed photographs; what they do not show is an estimate. On flickr.com/photos/: intake and fan
// mark233/8442193892, 6891405049 (CC BY 2.0), hyku/469083768 (CC BY-SA 2.0), 39955793@N07/31919536074 (public domain); nozzle
// thescang/9714678418 (public domain; the engine there is an F100, the Turkish aircraft's F110 has similar flaps).
//
// usage: node tools/assets/f16/exterior.mjs [--root <repo>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { crewHand, crewMaterial, crewSleeve, crewThigh, crewUpperArm, LOOKS } from '../crew/kit.mjs';
import { Airframe } from '../lib/airframe.mjs';
import { decodePrimitive, replaceGeometry } from '../lib/draco-edit.mjs';
import { readGlb, writeGlb, writeFileAtomic } from '../lib/glb.mjs';
import { ARM, LEG, STICK, THROTTLE, headShape } from './cockpit-crew.mjs';
import { ERROR, lighten } from './lighten.mjs';
import { head, SHOULDER, torso } from './pilot.mjs';
import { addNodes, matName, nodeIndex, removeNodes, sweep } from './splice.mjs';

const D = 'gear_detail', FLAP = 'trim_petal', OURS = /^trim_/, REPLACED = /^(intake_duct|pilot_(body|helmet)_\w+)$/, tau = 2 * Math.PI, EYE = [0, .915, -4.475];
const rgb = (c) => new THREE.Color(c).toArray(), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- intake: the rings of the shipped duct go on, bent up and rounded, to the face of the fan
const DUCT = { fan: -1.29, y: -.020, r: .405 };
async function rings(glb) {
  const g = await decodePrimitive(glb.json, glb.bin, glb.json.meshes[glb.json.nodes[nodeIndex(glb.json, 'intake_duct')].mesh].primitives[0]), P = g.attributes.POSITION.array, rows = new Map();
  for (let i = 0; i < P.length; i += 3) { const k = Math.round(P[i + 2] * 20); if (!rows.has(k)) rows.set(k, []); rows.get(k).push([P[i], P[i + 1], P[i + 2]]); }
  return [...rows.values()].filter((r) => r.length > 12).map((r) => {
    const lo = [0, 1].map((k) => Math.min(...r.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...r.map((p) => p[k]))), c = [0, (lo[1] + hi[1]) / 2], z = r.reduce((s, p) => s + p[2], 0) / r.length;
    const sorted = r.map((p) => [Math.atan2(p[0], p[1] - c[1]), Math.hypot(p[0], p[1] - c[1])]).sort((a, b) => a[0] - b[0]);
    const radius = (a) => {                                             // where a ray from the middle meets the outline
      const n = sorted.length; let j = sorted.findIndex((q) => q[0] >= a); if (j < 0) j = 0;
      const p = sorted[(j - 1 + n) % n], q = sorted[j], A = [p[1] * Math.sin(p[0]), p[1] * Math.cos(p[0])], B = [q[1] * Math.sin(q[0]), q[1] * Math.cos(q[0])], d = [Math.sin(a), Math.cos(a)];
      const det = d[0] * (A[1] - B[1]) - d[1] * (A[0] - B[0]);
      return Math.abs(det) < 1e-9 ? q[1] : (A[0] * (A[1] - B[1]) - A[1] * (A[0] - B[0])) / det;
    };
    return { z, y: c[1], radius };
  }).sort((a, b) => a.z - b.z);
}
export const ductRing = (list) => {
  const last = list.at(-1), n = 9;
  return [...list, ...Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, k = smooth(0, 1, t); return { z: last.z + t * (DUCT.fan - last.z), y: last.y + k * (DUCT.y - last.y), radius: (a) => last.radius(a) + k * (DUCT.r - last.radius(a)) }; })];
};
function intake(a, node, list) {
  const all = ductRing(list), sides = 48, z0 = all[0].z, lip = rgb('#8f979b'), paint = rgb('#d5d9d8');
  const at = (r, k, s = 1) => { const q = -Math.PI + k * tau; return [Math.sin(q) * r.radius(q) * s, r.y + Math.cos(q) * r.radius(q) * s, r.z]; };
  // the light falls off along the duct (there is no light inside it in the game)
  const light = (z, up) => (.035 + .80 * Math.exp(-(z - z0) / .62)) * (1 - .35 * Math.max(0, up));
  a.grid(node, D, ([x, y, z], i) => { const r = all[Math.floor(i / (sides + 1))], k = light(z, (y - r.y) / .4), c = smooth(.18, .30, z - z0); return lip.map((v, q) => (v + c * (paint[q] - v)) * k); },
    sides, all.length - 1, (u, v, i, j) => at(all[j], u), { wrapU: true });
  // vane that stiffens the mouth, joints of the duct's sections
  const [front, back] = [all[1], all[2]], floor = (r) => r.y - r.radius(Math.PI) + .004, roof = (r) => r.y + r.radius(0) - .004;
  a.box(node, D, ([, , z]) => rgb('#a7aeb1').map((v) => v * light(z, 0) * 1.1), [0, (floor(front) + roof(front)) / 2, (front.z + back.z) / 2], [.016, roof(front) - floor(front) + .02, .20], { radius: .006 });
  for (const j of [2, 4, 6]) if (all[j]) a.grid(node, D, (p) => rgb('#6b7173').map((v) => v * light(p[2], 0)), sides, 1, (u, v) => { const p = at(all[j], u, .996); return [p[0], p[1], p[2] + (v - .5) * .014]; }, { wrapU: true });
  // fan: fixed vanes, hub, blades behind
  const f = DUCT, c = (r, k, z) => [Math.sin(k) * r, f.y + Math.cos(k) * r, z], dim = (h, k) => rgb(h).map((v) => v * k);
  a.rod(node, D, dim('#0c0d0f', .5), [0, f.y, f.fan + .16], [0, f.y, f.fan + .17], f.r * 1.02, { sides: 36 });
  for (let i = 0; i < 20; i++) {
    const k = tau * i / 20, p = c(.120, k, f.fan - .02), q = c(f.r, k, f.fan - .02), mid = p.map((v, n) => (v + q[n]) / 2), x = new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).normalize(), z = new THREE.Vector3(0, 0, 1);
    a.box(node, D, dim('#aeb4b8', .20), mid, [f.r - .12, .006, .085], { quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)) });
  }
  for (let i = 0; i < 32; i++) {
    const k = tau * (i + .5) / 32, p = c(.13, k, f.fan + .09), q = c(f.r, k, f.fan + .09), x = new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).normalize(), z = new THREE.Vector3(0, 0, 1).applyAxisAngle(x, .85);
    a.box(node, D, dim('#7f868b', .16), p.map((v, n) => (v + q[n]) / 2), [f.r - .13, .006, .075], { quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)) });
  }
  a.ellipsoid(node, D, dim('#9aa1a6', .22), [0, f.y, f.fan - .03], [.125, .125, .19], { sides: 24, rings: 12 });
}

/** Takes the faces out of the skin that stood in the duct: the end of the cut for the mouth, and the walls of the old nose well. */
async function open(glb) {
  const { json, bin } = glb;
  const primitive = json.meshes[json.nodes[nodeIndex(json, 'fuselage')].mesh].primitives.find((p) => matName(json, p) === 'skin');
  const g = await decodePrimitive(json, bin, primitive), P = g.attributes.POSITION.array, index = [], at = (i) => new THREE.Vector3().fromArray(P, 3 * i), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  for (let t = 0; t < g.index.length; t += 3) {
    const v = [0, 1, 2].map((k) => at(g.index[t + k])), all = (f) => v.every(f), n = c.crossVectors(a.subVectors(v[1], v[0]), b.subVectors(v[2], v[0])).normalize();
    const mouth = Math.abs(n.z) > .99 && all((p) => Math.abs(p.z + 4.11) < .012 && Math.abs(p.x) < .70 && p.y > -.90 && p.y < -.30);
    const well = (Math.abs(n.x) > .99 || Math.abs(n.z) > .99 || n.y < -.9) && all((p) => Math.abs(p.x) < .262 && p.z > -3.445 && p.z < -2.265 && p.y > -1.02) && !(n.y < -.9 && v[0].y < -.80);
    if (!mouth && !well) index.push(...g.index.slice(t, t + 3));
  }
  const gone = (g.index.length - index.length) / 3;
  await replaceGeometry(glb, [{ primitive, geometry: { ...g, index: new g.index.constructor(index) } }]);
  return gone;
}

// ---- parachute housing at the root of the fin, missile nozzles, launcher ends
const HOUSING = { z: 5.240, y: .939, rx: .132, ry: .211 }, MISSILE = { x: 4.815, y: -.022, z: 2.385, r: .0635 };
function ends(a, node) {
  const h = HOUSING, profile = [[1.0, -.012, '#3c4145'], [1.012, .004, '#5b6266'], [1.0, .012, '#23272a'], [.985, .020, '#5b6266'], [.95, .046, '#5b6266'], [.86, .070, '#565d61'], [.66, .086, '#50575b'], [.36, .093, '#4b5256'], [.001, .095, '#4b5256']], n = 36;
  a.grid(node, D, (_, i) => rgb(profile[Math.floor(i / (n + 1))][2]), n, profile.length - 1, (u, v, i, j) => { const [s, dz] = profile[j], k = u * tau, c = Math.cos(k), q = Math.sin(k), e = .8;
    return [Math.sign(c) * Math.abs(c) ** e * h.rx * s, h.y + Math.sign(q) * Math.abs(q) ** e * h.ry * s, h.z + dz]; }, { wrapU: true });
  for (const [x, y] of [[-.07, .13], [.07, .13], [-.07, -.13], [.07, -.13]]) a.rod(node, D, '#8d9498', [x, h.y + y, h.z + .060], [x, h.y + y, h.z + .078], .011, { sides: 8 });
  a.box(node, D, '#24282b', [0, h.y, h.z + .092], [.070, .012, .010]);
  for (const s of [-1, 1]) {
    const m = MISSILE, x = s * m.x;
    a.ring(node, D, '#6d7276', [x, m.y, m.z], [0, 0, 1], m.r - .012, .010, { sides: 24, rings: 8 });
    a.rod(node, D, '#0d0e10', [x, m.y, m.z + .001], [x, m.y, m.z + .004], m.r - .016, { sides: 20 });
    a.ring(node, D, '#3b3f43', [x, m.y, m.z + .004], [0, 0, 1], .024, .006, { sides: 16, rings: 6 });
    a.box(node, D, '#25282b', [s * 4.678, 0, 2.3655], [.070, .150, .006]);
    a.box(node, D, '#7e8589', [s * 4.678, .030, 2.370], [.034, .034, .010], { radius: .003 });
  }
}

// ---- one petal of the nozzle with all that turns with it: outer flap, the seal in the gap beside it, inner flap with its seal.
// Frame: hinge at 0, x across, y out of the axis, z aft; `turn` brings it into the axes of the petals of the file.
const PETAL = { n: 14, r: .566, slope: .126 / .67, outer: .605, inner: .672 };
function petal(a, node, turn) {
  const half = Math.PI / PETAL.n, V = new THREE.Vector3(), put = (p) => V.set(...p).applyQuaternion(turn).toArray(), N = 'nozzle_petal';
  const at = (k, r, z) => put([Math.sin(k) * r, Math.cos(k) * r - PETAL.r, z]), out = (z) => PETAL.r - PETAL.slope * z;
  const grain = (u, v, s) => .5 + .5 * Math.sin(u * 37 * s + 1.7 * Math.sin(v * 5 + u * 11)) * Math.cos(u * 83 * s + 2.1);
  const mix = (p, q, t) => p.map((x, k) => x + t * (q[k] - x)), [iron, warm, blue, pale, soot, seal] = ['#4c4743', '#5d4f42', '#474a55', '#aaa598', '#2a2725', '#7d7871'].map(rgb);
  // outer flap: wide at the hinge, narrower aft, its edges turned in
  const wide = (v) => half * (.955 - .15 * v), sect = [[-1, -.020], [-1, -.005], [-.93, 0], [-.5, .003], [-.06, .0045], [0, .007], [.06, .0045], [.5, .003], [.93, 0], [1, -.005], [1, -.020]], m = sect.length - 1, rows = 10;
  a.grid(node, N, (_, i) => { const u = (i % (m + 1)) / m, v = Math.floor(i / (m + 1)) / rows, g = grain(u, v, 1); return mix(mix(iron, blue, .55 * (1 - smooth(0, .30, v))), warm, .75 * smooth(.35, .95, v)).map((x) => x * (.80 + .34 * g) * (u < .12 || u > .88 ? .62 : 1)); },
    m, rows, (u, v, i, j) => { const [x, h] = sect[i], z = .004 + (PETAL.outer - .004) * v; return at(x * wide(v), out(z) + h, z); }, { reverse: true });
  a.grid(node, N, soot, m, 1, (u, v, i) => { const [x, h] = sect[i], z = PETAL.outer; return at(x * wide(1), out(z) + h - v * .016, z); }, { reverse: true });
  // seal in the gap to the next flap, with the ribs of its springs
  a.grid(node, N, (_, i) => seal.map((x) => x * (.50 + .30 * (Math.floor(i / 3) % 2))), 2, 16, (u, v) => { const z = .02 + (PETAL.outer + .012) * v; return at(half + (u - .5) * .20, out(z) - .017 - (u === .5 ? 0 : .003), z); }, { reverse: true });
  for (let k = 0; k < 9; k++) { const z = .30 + k * .036, t = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -half); a.box(node, N, seal, at(half, out(z) - .013, z), [.052, .009, .012], { quaternion: turn.clone().multiply(t) }); }
  // inner side: convergent part, throat, divergent flap; pale coat with soot along the flow
  const line = [[-.085, .446], [-.03, .424], [.04, .400], [.10, .392], [.18, .394], [.30, .401], [.42, .409], [.54, .417], [PETAL.inner, .4255]], n = 14;
  a.grid(node, N, (_, i) => { const u = (i % (n + 1)) / n, j = Math.floor(i / (n + 1)), z = line[j][0], g = grain(u, z * 1.6, .8), t = smooth(.02, .26, z); return mix(soot, pale, t * (.38 + .55 * g) * (.72 + .28 * smooth(.2, .6, z))).map((x) => x * (Math.abs(u - .5) > .42 ? .55 : 1)); },
    n, line.length - 1, (u, v, i, j) => at((u - .5) * 2 * half * .985, line[j][1] - .0035 * Math.sin(Math.PI * u), line[j][0]));
  a.grid(node, N, (_, i) => mix(soot, pale, .30 + .22 * (Math.floor(i / 4) % 2)), 3, 12, (u, v) => { const z = .11 + (PETAL.inner - .012 - .11) * v; return at(half + (u - .5) * .22, .3925 + (z - .11) * .0585 - (u > .1 && u < .9 ? .0065 : .005), z); });
  // end of the inner flap, and what lies between it and the outer one
  a.grid(node, N, mix(soot, pale, .35), 6, 1, (u, v) => at((u - .5) * 2 * half * .985, .4255 + v * .014, PETAL.inner));
  a.grid(node, N, (_, i) => mix(soot, seal, .5), 6, 1, (u, v) => { const z = PETAL.inner - v * (PETAL.inner - PETAL.outer + .02); return at((u - .5) * 2 * half * .985, .4395 + v * .001, z); });
}
/** Behind the petals: rings of the liner, spokes and ring of the flame holder (dark, the burner lights them). */
function burner(a, node) {
  const y = -.015, p = (r, k, z) => [Math.sin(k) * r, y + Math.cos(k) * r, z];
  for (let k = 0; k < 7; k++) a.ring(node, D, k % 2 ? '#2b2725' : '#3a3431', [0, y, 5.03 - k * .105], [0, 0, 1], .441, .007, { sides: 40, rings: 6 });
  for (let k = 0; k < 16; k++) { const q = tau * k / 16; a.rod(node, D, '#3d3632', p(.13, q, 4.545), p(.42, q, 4.585), .0085, { sides: 6 }); }
}

// ---- inner side of a speedbrake half, in its own axes (hinge at z = 0, `down` = the side that faces the other half)
function brakeInside(a, node, p, down) {
  const at = (x, h, z) => [p[0] + x, p[1] + down * (.0935 + h), p[2] + z], box = (x, h, z, size, c) => a.box(node, D, c, at(x, h, z), size), white = '#dcdeda', pan = '#aab0ae';
  box(-.005, .001, .455, [.350, .003, .86], pan);
  for (const x of [-.165, -.060, .050, .155]) box(x, .008, .455, [.022, .016, .86], white);
  for (const z of [.035, .24, .45, .66, .875]) box(-.005, .007, z, [.350, .014, .026], white);
  for (const z of [.135, .345, .555, .765]) for (const x of [-.112, -.005, .102]) a.ellipsoid(node, D, '#15171a', at(x, .0025, z), [.030, .002, .055], { sides: 12, rings: 4 });
  for (const x of [-.020, .010]) box(x, .030, .150, [.008, .056, .090], '#8b9195');
  a.rod(node, D, '#8b9195', at(-.028, .044, .150), at(.018, .044, .150), .010, { sides: 10 });
}

// ---- deck behind the seat, under the glass: it was open down to the belly. Its fittings are estimates.
function deck(a, node) {
  const [z0, z1] = [-4.075, -3.505], y = (z) => .575 + .135 * (z - z0) / (z1 - z0), wide = (z) => .338 - .035 * smooth(.35, 1, (z - z0) / (z1 - z0)), black = '#1b1d1f', grey = '#3a3f42';
  a.grid(node, D, black, 4, 6, (u, v) => { const z = z0 + v * (z1 - z0); return [(u - .5) * 2 * wide(z), y(z), z]; }, { reverse: true });
  a.grid(node, D, black, 4, 1, (u, v) => [(u - .5) * 2 * wide(z0), y(z0) - .42 * v, z0], { reverse: true });
  for (const s of [-1, 1]) {
    a.grid(node, D, black, 1, 6, (u, v) => { const z = z0 + v * (z1 - z0); return [s * (wide(z) + .012 * u), y(z) + .085 * u, z]; }, { reverse: s > 0 });
    a.box(node, D, grey, [s * .205, y(-3.90) + .040, -3.90], [.150, .078, .200], { radius: .008 });
    a.box(node, D, '#4b5154', [s * .205, y(-3.90) + .082, -3.90], [.120, .008, .160], { radius: .002 });
    a.cable(node, D, '#101113', [[s * .205, y(-3.80) + .030, -3.80], [s * .200, y(-3.72) + .040, -3.72], [s * .150, y(-3.62) + .018, -3.64], [s * .080, y(-3.56) + .012, -3.56]], .010, { sides: 8, steps: 16 });
    a.rod(node, D, '#7b8286', [s * .085, y(-4.05) + .02, -4.05], [s * .085, y(-3.62) + .030, -3.62], .009, { sides: 8 });
  }
  a.rod(node, D, '#8d9498', [0, y(-4.02) + .035, -4.02], [0, y(-3.76) + .045, -3.76], .030, { sides: 16 });
  a.rod(node, D, '#c6cbcd', [0, y(-3.76) + .045, -3.76], [0, y(-3.58) + .050, -3.58], .015, { sides: 12 });
  a.box(node, D, grey, [0, y(-3.56) + .035, -3.56], [.080, .070, .045], { radius: .006 });
}

export async function build(glb) {
  const a = new Airframe('trim'), look = LOOKS.flight, parents = [];
  a.paint(D, { rough: .50, metal: .08 }); a.paint('pl_visor', { rough: .1 }); a.paint('nozzle_petal', { rough: .52, metal: .45 }); crewMaterial(a);
  const part = (name, below, pivot = [0, 0, 0]) => { parents.push([name, below]); return a.node(name, pivot); };
  const body = part('trim_body', 'F16');
  intake(a, body, await rings(glb));
  ends(a, body); burner(a, body); deck(a, body);
  petal(a, part(FLAP, 'F16'), new THREE.Quaternion(...glb.json.nodes[nodeIndex(glb.json, 'nozzle_petal_00')].rotation).invert());
  for (const tag of ['L', 'R']) for (const [half, down] of [['upper', -1], ['lower', 1]]) brakeInside(a, part(`trim_brake_${tag}_${half}`, `speedbrake_${tag}_${half}`), [0, 0, 0], down);
  // pilot: one still figure and the head, which the cockpit view hides by itself
  const figure = part('trim_pilot', 'pilot'), helmet = part('trim_head', 'pilot_helmet');
  torso(a, figure); head(a, helmet, EYE);
  const own = new Airframe('hands'); crewMaterial(own);
  for (const [tag, side, o] of [['R', 1, { grip: 'stick', ...STICK }], ['L', -1, { grip: 'throttle', at: THROTTLE.at, shape: headShape }]]) {
    const elbow = ARM[tag].elbow, h = await crewHand(own, own.root, { tag, side, look, elbow, triangles: 700, ...o });
    crewSleeve(own, { tag, side, look, wrist: h.wrist, elbow });
    crewUpperArm(own, own.root, { side, look, elbow, shoulder: SHOULDER(side) });
    crewThigh(own, own.root, { side, look, hip: [side * LEG.hip[0], LEG.hip[1], LEG.hip[2]], knee: [side * LEG.knee[0], LEG.knee[1], LEG.knee[2]] });
  }
  // the sleeves are built along -Z and aimed by the game: here they are aimed once
  const to = { p: [], n: [], c: [], uv: [], i: [] }, v = new THREE.Vector3();
  for (const n of own.nodes.values()) for (const g of n.groups.values()) {
    const tag = /^sleeve_(\w)$/.exec(n.name)?.[1], q = new THREE.Quaternion(), start = figure.groups.get('crew').p.length / 3, dst = figure.groups.get('crew');
    if (tag) q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(...own.nodes.get('wrist_' + tag).pivot).sub(new THREE.Vector3(...n.pivot)).normalize());
    for (let i = 0; i < g.p.length; i += 3) { dst.p.push(...v.fromArray(g.p, i).applyQuaternion(q).add(new THREE.Vector3(...n.pivot)).toArray()); dst.n.push(...v.fromArray(g.n, i).applyQuaternion(q).toArray()); }
    dst.c.push(...g.c);
    for (const i of g.i) dst.i.push(i + start);
  }
  return { a, parents };
}

/** The petals have their colours in the mesh now: the texture of their old material goes (the material stays, by its name). */
function dropImage(glb, name, material) {
  const { json } = glb, m = json.materials.findIndex((x) => x.name === material), i = json.images.length - 1, t = json.textures.length - 1;
  if (json.images[i].name !== name || json.materials[m].pbrMetallicRoughness.baseColorTexture?.index !== t || json.meshes.some((q) => q.primitives.some((p) => p.material === m))) return;
  delete json.materials[m].pbrMetallicRoughness.baseColorTexture;
  json.textures.pop(); json.images.pop();
  sweep(glb);
}

let built;
export async function exterior(glb, error = ERROR.full) {
  const { json } = glb;
  if (nodeIndex(json, 'intake_duct') < 0) throw new Error('the duct of the shipped file is gone: run this on a fresh file (its rings are read from it)');
  const { a, parents } = await (built ||= build(glb));     // (the same parts for both files)
  await lighten(a, error, { trim_pilot: 2.5, trim_head: 2 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f16-trim-')), file = path.join(dir, 'trim.glb');
  removeNodes(glb, (name) => OURS.test(name) || REPLACED.test(name));
  const { triangles } = await a.save(file), made = readGlb(fs.readFileSync(file));
  fs.rmSync(dir, { recursive: true });
  addNodes(glb, made, parents);
  // one mesh for all petals: the game draws them as one set of instances
  const one = json.nodes[nodeIndex(json, FLAP)].mesh;
  for (const n of json.nodes) if (/^nozzle_petal_\d+$/.test(n.name)) n.mesh = one;
  removeNodes(glb, (name) => name === FLAP);
  const gone = await open(glb);
  dropImage(glb, 'nozzle_color', 'nozzle');
  return { triangles, gone };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--root'), root = path.resolve(i > 0 ? process.argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
  for (const name of ['f16.glb', 'f16.phone.glb']) {
    const file = path.join(root, 'assets/aircraft/f16', name);
    if (!fs.existsSync(file)) { console.warn(`${name}: not there`); continue; }
    const before = fs.readFileSync(file), glb = readGlb(before);
    if (nodeIndex(glb.json, 'intake_duct') < 0) { console.log(`${name}: has the finished exterior already`); continue; }
    const { triangles, gone } = await exterior(glb, name.includes('.phone.') ? ERROR.phone : ERROR.full), after = writeGlb(glb.json, glb.bin);
    writeFileAtomic(file, after);
    console.log(`${name}: ${triangles} triangles, ${gone} of the skin gone, ${before.length} -> ${after.length} bytes`);
  }
}
