// Does what hangs under an aircraft fit? Measured on the real models (assets/aircraft/<id>/<id>.glb, src/weapons/models/stores.glb) with
// the game's own rig: every store of every station against the skin, the gear and its doors in every position of their travel,
// flaps, slats, ailerons and speedbrakes at full deflection, the ground at rest and nose up; against its neighbours; and whether hook,
// rack, pylon and wing touch.
//
//   node tools/visual/stores-fit.mjs [f16 f4 kaan] [--all]      a table: the smallest gap of each, what it is to and when
//
// tests/weapons-mounts.test.mjs runs it. A model that stores.glb does not have yet is measured as its round
// body with four fins corner to corner, from the catalogue's sizes.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { REPO, readRig, readScene, pose, shapeOf } from './rig-meshes.mjs';
import { gap, treeOf } from './gap.mjs';
import { stationsOf, piecesOf, storeOf } from '../../src/weapons/mounts.js';
import { clearBaked } from '../../src/weapons/hang.js';
import { applyLivery } from '../../src/aircraft/livery.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LIMIT = 0.4, M = new THREE.Matrix4(), T = new THREE.Matrix4(), V = new THREE.Vector3();

/** In place of a model that is not there: body, a crossed pair of plates from the first fins to the tail, the hanger on top. */
function standIn({ id, diameter: d, width: w, height: h, length: l, noseZ, hookY, hookZ }) {
  // (AIM-7: wings in the middle, fins at the tail, nothing between)
  const r = Math.hypot(w, h) / 2, fins = id === 'aim7' ? [[.40, .54], [.89, 1]] : [[.35, 1]];
  const plates = fins.flatMap(([a, b]) => [45, -45].map((t) => new THREE.BoxGeometry(2 * r, 0.01, l * (b - a)).rotateZ(t * Math.PI / 180).translate(0, 0, noseZ + l * (a + b) / 2)));
  return mergeGeometries([new THREE.CylinderGeometry(d / 2, d / 2, l, 24).rotateX(Math.PI / 2).translate(0, 0, noseZ + l / 2), ...plates, new THREE.BoxGeometry(0.03, hookY, 0.5).translate(0, hookY / 2, hookZ)]);
}

/** World triangles of a mesh, 9 numbers each. */
function triangles(geometry, matrix) {
  const P = geometry.attributes.position, I = geometry.index, n = I ? I.count : P.count, out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) V.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(matrix).toArray(out, 3 * i);
  return out;
}

export async function storeModels() {
  const scene = await readScene(path.join(REPO, 'src/weapons/models/stores.glb')), boxes = new Map();
  return (id) => {
    const o = scene.getObjectByName(id);
    if (o) return o.geometry;
    if (!boxes.has(id)) boxes.set(id, standIn(storeOf(id)));
    return boxes.get(id);
  };
}
/** The pieces of a load with their triangles, in the aircraft's frame. */
export const solids = (models, aircraftId, load) => piecesOf(aircraftId, load).map((p) => {
  const tris = triangles(models(p.model), M.makeTranslation(p.x, p.y, p.z).multiply(T.makeRotationZ(p.roll * Math.PI / 180)));
  return { ...p, tris, tree: treeOf(tris) };
});

/** Smallest gap between what hangs on two stations. */
export function between(a, b) {
  let d = LIMIT;
  for (const p of a) for (const q of b) d = Math.min(d, gap(p.tree, q.tris, d || 1e-9).d);
  return d;
}

/** Every position worth a look: the gear's whole travel, then each control at its stops. */
export const POSES = [
  ...Array.from({ length: 21 }, (_, i) => ({ name: `gear ${(i / 20).toFixed(2)}`, v: { gear: i / 20, onGround: false, gearCompression: [0, 0, 0] } })),
  { name: 'gear pressed in', v: { gearCompression: [1, 1, 1], steer: 0.5 } }, { name: 'standing', v: {} },
  { name: 'flaps', v: { flaps: 1, slats: 1 } }, { name: 'flaps, right wing up', v: { flaps: 1, slats: 1, aileron: -1 } }, { name: 'flaps, left wing up', v: { flaps: 1, slats: 1, aileron: 1 } },
  { name: 'slats', v: { gear: 0, onGround: false, aoa: 0.4, mach: 0.5, airspeed: 120 } },
  { name: 'rolling left', v: { gear: 0, onGround: false, aileron: -1 } }, { name: 'rolling right', v: { gear: 0, onGround: false, aileron: 1 } },
  { name: 'speedbrakes', v: { gear: 0, onGround: false, speedbrake: 1 } }, { name: 'stabilators up', v: { gear: 0, onGround: false, elevator: 1 } }, { name: 'stabilators down', v: { gear: 0, onGround: false, elevator: -1 } },
];

const SKIP = /^(pilot|interior|eye|canopy|windscreen|strips|strip_fin|cockpit|petals|trim_pilot|trim_head)/;
const partName = (o) => { let n = o; while (n && !n.name) n = n.parent; return n?.name ?? ''; };

/**
 * All that hangs on an aircraft in one go: [{ station, store, model, carrier, gaps: { skin, moving, ground, tail }, … }].
 * loads: a list of { station: store } (each alone in space, so that one pass of the poses measures them all).
 */
export async function measure(aircraftId, loads, { poses = POSES, models: given } = {}) {
  const got = await readRig(aircraftId);
  if (!got) return null;
  const { rig, spec } = got, models = given ?? await storeModels(), sets = loads.map((load) => ({ load, pieces: solids(models, aircraftId, load) }));
  applyLivery(rig, null, { bare: true });
  const out = sets.flatMap(({ load, pieces }) => pieces.map((p) => ({ load, p, near: { d: LIMIT, to: '', when: '' }, parts: {}, wing: { d: LIMIT, to: '' } })));
  const still = new Map();
  for (const { name, v } of poses) {
    pose(rig, v);
    const meshes = [];
    rig.object.traverseVisible((o) => {
      if (!o.isMesh || !shapeOf(o) || o.isInstancedMesh || o.isBatchedMesh || o.name.includes('shadow')) return;
      for (let a = o; a; a = a.parent) if (SKIP.test(a.name)) return;
      if ([].concat(o.material).some((m) => m.transparent)) return;
      meshes.push(o);
    });
    for (const o of meshes) {
      const was = still.get(o.uuid), now = o.matrixWorld.elements.map((x) => x.toFixed(5)).join();
      if (was === now) continue;            // it has not moved since it was measured
      still.set(o.uuid, now);
      const name0 = partName(o);
      const shape = shapeOf(o);
      if (!shape.boundingBox) shape.computeBoundingBox();
      const box = shape.boundingBox.clone().applyMatrix4(o.matrixWorld);
      let tris = null;
      for (const e of out) {
        const b = e.p.tree.root.box;
        if (b[0] > box.max.x + LIMIT || b[3] < box.min.x - LIMIT || b[1] > box.max.y + LIMIT || b[4] < box.min.y - LIMIT || b[2] > box.max.z + LIMIT || b[5] < box.min.z - LIMIT) continue;
        let use = null;
        const cuts = bakedFor(rig, aircraftId, e.load, o);
        if (cuts) use = triangles(cuts, o.matrixWorld); else use = tris ??= triangles(shape, o.matrixWorld);
        const holds = holder(aircraftId, e, name0);
        const slot = holds ? e.wing : e.near, g = gap(e.p.tree, use, (holds ? slot.d : e.parts[name0] ?? LIMIT) || 1e-9);
        if (!holds && g.d < (e.parts[name0] ?? LIMIT)) e.parts[name0] = g.d;
        if (g.d < slot.d) Object.assign(slot, { d: g.d, to: name0, when: name, at: g.at });
      }
    }
  }
  // the ground under the standing wheels, and with the nose up as far as the tail allows
  const y0 = Math.min(...rig.contacts.map((c) => c.position.y)), main = rig.contacts.find((c) => c.kind === 'main').position, up = (spec.structure?.tail?.strikeDeg ?? 12) * Math.PI / 180;
  for (const e of out) {
    let low = Infinity, tail = Infinity;
    for (let i = 0; i < e.p.tris.length; i += 3) {
      const y = e.p.tris[i + 1], z = e.p.tris[i + 2];
      low = Math.min(low, y - y0);
      tail = Math.min(tail, (y - y0) * Math.cos(up) - (z - main.z) * Math.sin(up));
    }
    e.ground = low; e.tail = tail;
  }
  return out;
}

/** The mesh without the stores this load takes out of it (hang.js clearBaked), or null when it is as it stands. */
function bakedFor(rig, aircraftId, load, o) {
  const all = o.geometry;
  if (!['stores', 'centre_tank', 'pod'].includes(o.name)) return null;
  clearBaked(rig, aircraftId, load);
  const g = o.geometry;
  clearBaked(rig, aircraftId, null);
  return g === all ? null : g;
}

/** May (and must) this piece touch that part? A pylon the wing, a bomb the pylon that is part of the model, a missile its rail or well. */
function holder(aircraftId, { p }, part) {
  const s = stationsOf(aircraftId).find((k) => k.id === p.station);
  if (p.carrier) return /^(airframe|static_skin|static_skin_plain|fuselage|moving)/.test(part) || (part === 'stores' && (s.foot === 0 || s.flank));
  if (s.tip != null) return /^static_skin/.test(part) || part === 'trim_body';
  if (s.well) return part === 'airframe';
  return part === 'stores' && s.foot === 0;
}

/** Every store of every right-hand station (and the middle), each alone. */
export const singles = (id) => stationsOf(id).filter((s) => s.side >= 0 && !s.bay).flatMap((s) => s.takes.filter((t) => t !== s.own).map((t) => ({ [s.id]: t })));

export const fit = (id, options) => measure(id, singles(id), options);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--')), all = process.argv.includes('--all');
  for (const id of ids.length ? ids : ['f16', 'f4', 'kaan']) {
    const rows = await fit(id);
    if (!rows) { console.log(`${id}: no model here`); continue; }
    console.log(`\n${id}: gaps in mm (0 = cuts)`);
    for (const e of rows) {
      const mm = (d) => (d >= LIMIT ? '-' : Math.round(d * 1000));
      const bad = e.near.d < 0.01 || e.ground < 0.05 || e.tail < 0.05;
      if (all || bad || !e.p.carrier) console.log(`${bad ? '!' : ' '} ${e.p.station.padEnd(3)} ${Object.values(e.load)[0].padEnd(9)} ${e.p.model.padEnd(9)} near ${String(mm(e.near.d)).padStart(4)} ${`${e.near.to} (${e.near.when})`.padEnd(46)} holds ${String(mm(e.wing.d)).padStart(4)} ${e.wing.to.padEnd(14)} ground ${Math.round(e.ground * 1000)} nose up ${Math.round(e.tail * 1000)}`);
    }
  }
}
