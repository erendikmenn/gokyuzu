// Builds what an aircraft carries, for the eye: one mesh and one draw for the whole load, nothing to do per frame. The places come from
// mounts.js, the models from models/stores.glb (blender/weapons/: vertex colours, one material); they are merged once when a flight
// starts; from afar a coarser copy stands for them, in the shadow maps too. Fetched only for a flight that carries something.
//
//   hang(rig, 'f16', { 3: 'mk82', 7: 'mk82' }, gltf)   → the group; null when there is nothing to draw
//
// It replaces what the rig had before (an empty load takes it off), and takes the stores out of the aircraft's own model that this
// load does not have (the F-4's tanks). The same load on the next rig, the full model after its stand-in, is not merged again.
// The F-16's own wingtip missiles are hidden by applyLivery(rig, livery, { bare: true }).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cutParts } from '../aircraft/cut-parts.js';
import { openShade } from '../aircraft/open-shade.js';
import { piecesOf, BAKED } from './mounts.js';

export { inventory } from './inventory.js';
export { flightLoad, overweight, readLoad, writeLoad } from './carry.js';

export const STORES_URL = new URL('./models/stores.glb', import.meta.url).href;
const FAR = 90;      // m from the eye: the coarse copy (a missile is 2 px thick there at 1080p)

const D = Math.PI / 180, turn = new THREE.Matrix4();
/** Where a piece of piecesOf stands: rolled about its own axis, then its nose up or down. */
export const placeOf = ({ x, y, z, roll, pitch }) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(turn.makeRotationX(pitch * D)).multiply(turn.makeRotationZ(roll * D));

/** A store half in the skin: without the triangles that reach more than `top` metres over its own axis. */
function under(g, top) {
  const P = g.attributes.position, I = g.index, keep = [];
  for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (t.every((v) => P.getY(v) <= top)) keep.push(...t); }
  return g.setIndex(keep);
}

/** All pieces in one geometry; coarse: each model's _lod where it has one. A model the file does not have is left out. */
export function mergePieces(pieces, scene, coarse = false, ranges = null) {
  const parts = [];
  let offset = 0;
  for (const piece of pieces) {
    const { model } = piece;
    const mesh = (coarse && scene.getObjectByName(model + '_lod')) || scene.getObjectByName(model);
    if (!mesh) { console.warn(`[stores] no model ${model}`); continue; }
    const g = mesh.geometry.clone();
    parts.push((piece.sunk ? under(g, piece.sunk) : g).applyMatrix4(placeOf(piece)));
    if (ranges && g.index) {
      ranges.push({ station: piece.station, model, offset, count: g.index.count });
      offset += g.index.count;
    }
  }
  if (!parts.length) return null;
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** The stores of the aircraft's own model: those of the load stay, the others go; no load: all as built. */
export function clearBaked(rig, aircraftId, load) {
  const cuts = new Map(), shades = [];
  for (const { station, store, unless, nodes, cut, shade } of BAKED[aircraftId] ?? []) {
    const gone = !!load && (unless ? load[station] === unless : load[station] !== store);
    for (const n of nodes) { if (!cuts.has(n)) cuts.set(n, []); if (gone) cuts.get(n).push(cut); }
    if (gone && shade) shades.push(shade);
  }
  if (!cuts.size) return;
  // (a mesh of several materials is a group: its parts carry the materials; in flight the stand-in's meshes are unnamed copies)
  const found = [];
  rig.object.traverse((o) => { const list = cuts.get([o.name, ...o.userData.lodOf ?? []].find((n) => cuts.has(n))); if (list) found.push([o, list]); });
  for (const [node, list] of found) node.traverse((o) => { if (o.isMesh && !o.userData.shadowProxy) cutParts(o, list); });
  openShade(rig.object, /^skin$/, shades);
}

/** At night (../aircraft/night-skin.js) the eye loses the colour of olive paint: as it was lifted there, it came out yellow. */
const NIGHT = { grey: 0.75 };
/** The one material of all models. */
export function storesMaterial(scene) {
  let material = null;
  scene.traverse((o) => { if (o.isMesh && !material) material = o.material; });
  if (material) material.userData.nightLook = NIGHT;
  return material;
}
let last = { key: '', scene: null, near: null, far: null };

/** Whether anything of this load is seen: what is inside KAAN's body is not. */
export const isDrawn = (aircraftId, load) => piecesOf(aircraftId, load).length > 0;

// Both LODs remain one draw. Collapse only the triangles of a released round, retaining
// the rail, pylon and the other arms of the rack. The stand-in and full rig share these buffers.
function merged(pieces, scene, coarse) {
  const ranges = [], geometry = mergePieces(pieces, scene, coarse, ranges);
  if (geometry) geometry.userData.stores = ranges;
  return geometry;
}

export function showRemaining(group, load, spent) {
  for (const { object } of group?.levels ?? []) {
    const g = object.geometry, index = g.index, seen = {};
    for (const r of g.userData.stores) {
      if (load[r.station] !== r.model) continue;
      const n = seen[r.station] || 0;
      seen[r.station] = n + 1;
      const gone = n < (spent?.[r.station] || 0);
      if (gone === !!r.saved) continue;
      if (gone) {
        r.saved = index.array.slice(r.offset, r.offset + r.count);
        index.array.fill(0, r.offset, r.offset + r.count);
      } else {
        index.array.set(r.saved, r.offset);
        r.saved = null;
      }
      index.addUpdateRange(r.offset, r.count);
      index.needsUpdate = true;
    }
  }
}

export function hang(rig, aircraftId, load, gltf, spent = null) {
  if (!rig) return null;
  const old = rig.object.getObjectByName('stores_lod');
  if (old) rig.object.remove(old);
  const full = load && Object.values(load).some(Boolean) ? load : null;
  // (once for a load: the model file may come after the aircraft's parts were batched)
  const cleared = JSON.stringify(full);
  if (rig.cleared !== cleared) { clearBaked(rig, aircraftId, full); rig.cleared = cleared; }
  // (a paint that hides a tank leaves the one that was chosen: ../aircraft/livery.js)
  rig.carried = new Set(full ? (BAKED[aircraftId] ?? []).filter((b) => b.store && full[b.station] === b.store).flatMap((b) => b.nodes) : []);
  if (!full || !gltf) return null;
  const pieces = piecesOf(aircraftId, full), key = JSON.stringify(pieces);
  if (last.key !== key || last.scene !== gltf.scene) {
    last.near?.dispose(); last.far?.dispose();
    last = { key, scene: gltf.scene, near: merged(pieces, gltf.scene, false), far: merged(pieces, gltf.scene, true) };
  }
  if (!last.near) return null;
  const material = storesMaterial(gltf.scene), near = new THREE.Mesh(last.near, material), far = new THREE.Mesh(last.far, material), group = new THREE.LOD();
  near.name = 'stores_near'; far.name = 'stores_far'; group.name = 'stores_lod';
  group.addLevel(near, 0).addLevel(far, FAR, 0.05);
  showRemaining(group, load, spent);
  rig.object.add(group);
  return group;
}
