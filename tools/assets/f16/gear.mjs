#!/usr/bin/env node
// Puts the detailed landing gear (gear-parts.mjs) into the shipped F-16 files. The nodes the game turns (legs, twists, wheels,
// doors) stay as they are with their axes and angles; their plain meshes go and the new parts hang below them. The main wells
// and doors are lengthened aft to the leg, which used to come out of closed skin. A second run replaces the parts.
// To be run by hand after a rebuild, once textures.mjs is through (blender/aircraft/f16/make_all.sh says in which order).
// In the game: src/aircraft/f16/gear-links.js.
//
// usage: node tools/assets/f16/gear.mjs [--root <repo>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Airframe } from '../lib/airframe.mjs';
import { decodePrimitive, replaceGeometry } from '../lib/draco-edit.mjs';
import { readGlb, writeGlb, writeFileAtomic } from '../lib/glb.mjs';
import * as P from './gear-parts.mjs';
import { ERROR, lighten } from './lighten.mjs';
import { addNodes, matName, nodeIndex, removeNodes, sweep } from './splice.mjs';

const OURS = /^(leg|knuckle|fork|rim|link|bay|lining|lamps)_/, SIDES = [['R', 1], ['L', -1]];
const DOOR = 1.5359;                       // nose door open (rad): the lights stand upright then
const local = (n) => new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
function world(json, i) {
  const up = json.nodes.findIndex((n) => n.children?.includes(i));
  return up < 0 ? local(json.nodes[i]) : world(json, up).multiply(local(json.nodes[i]));
}
const primOf = (json, node, material) => json.meshes[json.nodes[nodeIndex(json, node)].mesh]?.primitives.find((p) => matName(json, p) === material);

// ---- skin: triangles as { p, n, uv } in the aircraft's axes
async function triangles(glb, node, material = 'skin') {
  const m = world(glb.json, nodeIndex(glb.json, node)), r = new THREE.Matrix3().setFromMatrix4(m), g = await decodePrimitive(glb.json, glb.bin, primOf(glb.json, node, material));
  const { POSITION: { array: p }, NORMAL: { array: n }, TEXCOORD_0: { array: t } } = g.attributes, v = new THREE.Vector3(), out = [];
  const at = (i) => ({ p: v.fromArray(p, i * 3).applyMatrix4(m).toArray(), n: v.fromArray(n, i * 3).applyMatrix3(r).normalize().toArray(), uv: [t[i * 2], t[i * 2 + 1]] });
  for (let i = 0; i < g.index.length; i += 3) out.push([at(g.index[i]), at(g.index[i + 1]), at(g.index[i + 2])]);
  return { g, out };
}
const blend = (a, b, t) => Object.fromEntries(['p', 'n', 'uv'].map((k) => [k, a[k].map((x, i) => x + t * (b[k][i] - x))]));
/** Cuts a polygon at a plane: [outside, inside] (inside: d <= 0). */
function split(poly, d) {
  const out = [], within = [];
  poly.forEach((v, i) => {
    const w = poly[(i + 1) % poly.length], a = d(v.p), b = d(w.p);
    if (a >= 0) out.push(v);
    if (a <= 0) within.push(v);
    if (a * b < 0) { const x = blend(v, w, a / (a - b)); out.push(x); within.push(x); }
  });
  return [out, within];
}
const fan = (poly) => poly.slice(2).map((v, i) => [poly[0], poly[i + 1], v]);
/** Indexed geometry for replaceGeometry from triangles (equal corners are one). `inverse` goes to the node's own axes. */
function geometry(list, g, inverse) {
  const at = new Map(), index = [], p = [], n = [], t = [], v = new THREE.Vector3(), r = new THREE.Matrix3().setFromMatrix4(inverse);
  for (const tri of list) for (const c of tri) {
    const q = v.fromArray(c.p).applyMatrix4(inverse).toArray(), m = v.fromArray(c.n).applyMatrix3(r).normalize().toArray(), key = [...q, ...m].map((x) => x.toFixed(4)).join() + c.uv.map((x) => x.toFixed(5)).join();
    if (!at.has(key)) { at.set(key, at.size); p.push(...q); n.push(...m); t.push(...c.uv); }
    index.push(at.get(key));
  }
  const grid = (values, size, bits) => { const lo = Array.from({ length: size }, (_, k) => Infinity), hi = lo.map(() => -Infinity);
    values.forEach((x, i) => { lo[i % size] = Math.min(lo[i % size], x); hi[i % size] = Math.max(hi[i % size], x); });
    return { bits, origin: lo.map((x) => x - 1e-5), range: Math.max(...hi.map((x, k) => x - lo[k])) + 2e-5 }; };
  const { POSITION, NORMAL, TEXCOORD_0 } = g.attributes;
  return { index: Uint32Array.from(index), attributes: { POSITION: { size: 3, array: Float32Array.from(p), grid: grid(p, 3, POSITION.grid.bits) }, NORMAL: { size: 3, array: Float32Array.from(n), grid: NORMAL.grid },
    TEXCOORD_0: { size: 2, array: Float32Array.from(t), grid: grid(t, 2, TEXCOORD_0.grid.bits) } } };
}

/** Lengthens the main wells and doors aft to the leg: the skin there moves from the fuselage to the doors. */
async function lengthen(glb) {
  const { json } = glb, { out: skin, g } = await triangles(glb, 'fuselage'), { x: [x0, x1], z: [, z1] } = P.WELL.main, rest = [], edits = [];
  const doors = {};
  for (const [tag] of SIDES) doors[tag] = await triangles(glb, 'gear_door_main_' + tag);
  const z0 = Math.max(...doors.R.out.flat().map((v) => v.p[2])), taken = { R: [], L: [] };
  if (z1 - z0 < .05) return 0;
  for (const tri of skin) {
    const side = tri[0].p[0] + tri[1].p[0] + tri[2].p[0] > 0 ? 1 : -1, cut = [(p) => x0 - side * p[0], (p) => side * p[0] - x1, (p) => z0 - p[2], (p) => p[2] - z1];
    if (tri.some((v) => v.p[1] > -.62) || cut.some((d) => tri.every((v) => d(v.p) > -1e-6))) { rest.push(tri); continue; }
    let poly = tri;
    for (const d of cut) { const [o, w] = split(poly, d); if (o.length > 2) rest.push(...fan(o)); poly = w; if (poly.length < 3) break; }
    if (poly.length > 2) taken[side > 0 ? 'R' : 'L'].push(...fan(poly));
  }
  edits.push({ primitive: primOf(json, 'fuselage', 'skin'), geometry: { ...geometry(rest, g, new THREE.Matrix4()) } });
  // the fuselage keeps its own grid: every untouched corner stays exactly where it was
  for (const k of ['POSITION', 'TEXCOORD_0']) edits[0].geometry.attributes[k].grid = g.attributes[k].grid;
  for (const [tag] of SIDES) edits.push({ primitive: primOf(json, 'gear_door_main_' + tag, 'skin'),
    geometry: geometry([...doors[tag].out, ...taken[tag]], doors[tag].g, world(json, nodeIndex(json, 'gear_door_main_' + tag)).invert()) });
  await replaceGeometry(glb, edits);
  return taken.R.length + taken.L.length;
}

/** Height and normal of a piece of skin at (x, z), also a little beside it. */
export function surface(list) {
  const memo = new Map();
  return (x, z) => {
    const key = x.toFixed(4) + z.toFixed(4);
    if (memo.has(key)) return memo.get(key);
    let best = Infinity, hit = null;
    for (const [a, b, c] of list) {
      const [ax, ay, az] = a.p, [bx, by, bz] = b.p, [cx, cy, cz] = c.p, area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area, miss = Math.max(0, -u, -v, u + v - 1);
      if (miss < best) { best = miss; hit = [ay + u * (by - ay) + v * (cy - ay), [0, 1, 2].map((k) => -(a.n[k] + u * (b.n[k] - a.n[k]) + v * (c.n[k] - a.n[k])))]; }
      if (!miss) break;
    }
    const l = Math.hypot(...hit[1]); hit[1] = hit[1].map((k) => k / l);
    memo.set(key, hit);
    return hit;
  };
}

/** Everything new, one Airframe: absolute positions, one node for each part that moves by itself. */
export function build(skins) {
  const a = new Airframe('gear'), parents = [], extras = {};
  a.paint(P.D, { rough: .50, metal: .08 }); a.paint(P.CHROME, { rough: .2, metal: 1 }); a.paint('lamp_lens', { rough: .1, metal: 0 });
  const part = (name, below, pivot) => { parents.push([name, below]); return a.node(name, pivot); };
  for (const [tag, side] of SIDES) {
    const m = ([x, y, z]) => [side * x, y, z];
    P.mainLeg(a, part('leg_main_' + tag, 'gear_main_' + tag, m(P.MAIN.trunnion)), side);
    P.knuckle(a, part('knuckle_main_' + tag, `gear_main_${tag}_twist`, m(P.MAIN.axle)), side);
    P.mainWheel(a, part('rim_main_' + tag, 'wheel_main_' + tag, m(P.MAIN.wheel)), side);
    P.mainDoor(a, part('lining_main_' + tag, 'gear_door_main_' + tag, [side * .78, -.697, -.32]), side, skins['main_' + tag]);
  }
  P.noseLeg(a, part('leg_nose', 'gear_nose', P.NOSE.trunnion));
  P.noseFork(a, part('fork_nose', 'gear_nose_twist', P.NOSE.fork));
  P.noseWheel(a, part('rim_nose', 'wheel_nose', P.NOSE.wheel));
  P.noseDoor(a, part('lining_nose', 'gear_door_nose_R', [.255, -.957, -2.855]), skins.nose, 'lamp_lens');
  for (const l of P.links()) {
    const upper = part(l.name + '_upper', 'F16', l.from), lower = part(l.name + '_lower', 'F16', l.kind === 'fold' ? P.elbow(l.from, l.to, P.armOf(l)) : l.to);
    P.link(a, upper, lower, l);
    extras[upper.name] = { link: l.kind, leg: l.leg, from: l.from, to: l.to, ...(l.kind === 'fold' ? { arm: +P.armOf(l).toFixed(5) } : {}) };
  }
  P.wells(a, part('bay_wells', 'F16', [0, -.6, -1.5]), (x, z) => (z < -2 ? skins.nose : x > 0 ? skins.main_R : skins.main_L)(x, z)[0]);
  return { a, parents, extras };
}

export async function landingGear(glb, error = ERROR.full) {
  const { json } = glb;
  removeNodes(glb, (name) => OURS.test(name) || /^gear_brace_/.test(name));
  const moved = await lengthen(glb);
  const skins = {};
  for (const [tag] of SIDES) skins['main_' + tag] = surface((await triangles(glb, 'gear_door_main_' + tag)).out);
  const half = nodeIndex(json, 'gear_door_nose_L') >= 0 ? 'gear_door_nose_L' : 'nose_door_skin';       // (its name after the first run)
  skins.nose = surface([...(await triangles(glb, 'gear_door_nose_R')).out, ...(await triangles(glb, half)).out]);
  // the plain parts: legs and wheels whole, the lining of the doors, the box wells
  for (const n of json.nodes) if (/^(gear_main_[LR]|gear_nose|wheel_(main_[LR]|nose))$/.test(n.name)) delete n.mesh;
  for (const mesh of json.meshes) mesh.primitives = mesh.primitives.filter((p) => !['gear_well', 'door_inner'].includes(matName(json, p)));
  sweep(glb);
  // one nose door: the left half hangs on the right one
  const left = nodeIndex(json, 'gear_door_nose_L'), right = nodeIndex(json, 'gear_door_nose_R');
  if (left >= 0) {
    const m = world(json, right).invert().multiply(world(json, left)), t = new THREE.Vector3(), q = new THREE.Quaternion();
    m.decompose(t, q, new THREE.Vector3());
    for (const n of json.nodes) if (n.children) n.children = n.children.filter((c) => c !== left);
    json.nodes[left] = { ...json.nodes[left], name: 'nose_door_skin', translation: t.toArray(), rotation: q.toArray() };
    delete json.nodes[left].extras;
    (json.nodes[right].children ||= []).push(left);
  }
  const { a, parents, extras } = build(skins);
  await lighten(a, error, { bay_wells: 2 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f16-gear-')), file = path.join(dir, 'gear.glb');
  const { triangles: count } = await a.save(file), made = readGlb(fs.readFileSync(file));
  fs.rmSync(dir, { recursive: true });
  addNodes(glb, made, parents);
  const seat = (name, turn) => {
    const i = nodeIndex(json, name), n = json.nodes[i], up = json.nodes.findIndex((k) => k.children?.includes(i)), t = new THREE.Vector3(), q = new THREE.Quaternion();
    const at = new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), turn || new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    world(json, up).invert().multiply(at).decompose(t, q, new THREE.Vector3());
    n.translation = t.toArray().map((x) => +x.toFixed(6)); n.rotation = q.toArray().map((x) => +x.toFixed(7));
  };
  for (const [name] of parents) { seat(name); if (extras[name]) json.nodes[nodeIndex(json, name)].extras = extras[name]; }
  // landing and taxi light: on the door, upright once it hangs open
  ['light_landing', 'light_taxi'].forEach((name, k) => {
    const i = nodeIndex(json, name), n = json.nodes[i];
    for (const p of json.nodes) if (p.children) p.children = p.children.filter((c) => c !== i);
    json.nodes[right].children.push(i);
    const [x, y, z] = P.LAMPS[k];
    n.translation = [x, y, z - .012];
    seat(name, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), DOOR));
  });
  for (const n of json.nodes) if (n.children && !n.children.length) delete n.children;
  return { count, moved };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--root'), root = path.resolve(i > 0 ? process.argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
  for (const name of ['f16.glb', 'f16.phone.glb']) {
    const file = path.join(root, 'assets/aircraft/f16', name);
    if (!fs.existsSync(file)) { console.warn(`${name}: not there`); continue; }
    const before = fs.readFileSync(file), glb = readGlb(before), { count, moved } = await landingGear(glb, name.includes('.phone.') ? ERROR.phone : ERROR.full), after = writeGlb(glb.json, glb.bin);
    if (!after.equals(before)) writeFileAtomic(file, after);
    console.log(`${name}: ${count} triangles of gear, ${moved} of skin moved to the doors, ${before.length} -> ${after.length} bytes`);
  }
}
