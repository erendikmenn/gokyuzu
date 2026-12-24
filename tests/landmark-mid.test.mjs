// The middle models of the landmarks (landmarks.js collapseLod with pictures, landmark-pictures.js): walls with pictures, lamps and warning lamps of
// many buildings in one draw, every vertex with the numbers of its own material, every picture once and untouched in its array.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createPictures, fits } from '../src/world-sf/landmark-pictures.js';
import { createFarBatch, MID_NAMES } from '../src/world-sf/landmark-batch.js';
import { collapseLod, shiftAnchors } from '../src/world-sf/landmarks.js';
import { createFlag } from '../src/missions/systems/show/flag.js';

const picture = (size, seed, change = {}) => {
  const mips = [];
  for (let w = size; w >= 1; w >>= 1) { const n = Math.max(1, w >> 2) ** 2 * 16; mips.push({ data: Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed * 31 + w) & 255), width: w, height: w }); }
  const t = new THREE.CompressedTexture(mips, size, size, THREE.RGBA_BPTC_Format);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace;
  return Object.assign(t, change);
};
assert.ok(fits(picture(128, 1)));
for (const no of [picture(512, 1), picture(128, 1, { wrapS: THREE.ClampToEdgeWrapping }), picture(128, 1, { mipmaps: [] }), picture(128, 1, { format: THREE.RGBAFormat }), new THREE.Texture(), new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64), null]) assert.ok(!fits(no));
{ const t = picture(128, 1); t.repeat.set(2, 1); assert.ok(!fits(t), 'a scaled picture keeps its own texture'); }

const pics = createPictures(), stone = picture(128, 1), stoneAgain = picture(128, 1), brick = picture(128, 2), lead = picture(64, 3);
assert.deepEqual([stone, stoneAgain, brick, lead, stone].map((t) => pics.layer(t)), [0, 0, 1, 0, 0], 'one layer per picture, whatever texture holds it');
assert.equal(pics.sets.size, 2, 'an array per size');
const arr = pics.texture(pics.keyOf(brick));
brick.mipmaps.forEach((m, i) => assert.deepEqual([...arr.mipmaps[i].data.subarray(m.data.length, 2 * m.data.length)], [...m.data], 'every level is copied as it is'));
assert.deepEqual([...arr.layerUpdates], [0, 1]);
assert.equal(arr.wrapS, THREE.RepeatWrapping); assert.equal(arr.colorSpace, THREE.SRGBColorSpace); assert.equal(arr.generateMipmaps, false);
{
  // the smallest pictures are not compressed: their texels go into an array of their own, the card makes the levels
  const plain = (seed, change = {}) => { const t = new THREE.Texture({ width: 64, height: 64, data: Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) => (i * 3 + seed) & 255) }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return Object.assign(t, change); };
  assert.ok(fits(plain(1)) && !fits(plain(1, { flipY: true })) && !fits(plain(1, { generateMipmaps: false })));
  const p = createPictures(), a = plain(1), b = plain(9); assert.deepEqual([a, b, plain(1)].map((t) => p.layer(t)), [0, 1, 0]);
  const tex = p.texture(p.keyOf(b)); assert.ok(tex.isDataArrayTexture && tex.generateMipmaps && tex.image.depth === 32 && tex.colorSpace === THREE.SRGBColorSpace);
  assert.deepEqual([...tex.image.data.subarray(64 * 64 * 4, 64 * 64 * 4 + 8)], [...b.image.data.subarray(0, 8)]); assert.deepEqual([...tex.layerUpdates], [0, 1]);
  assert.notEqual(p.keyOf(a), p.keyOf(picture(64, 1)));
}
{ const small = createPictures(); let k = 0; for (let i = 0; i < 40; i++) if (small.layer(picture(64, i)) >= 0) k++; assert.equal(k, 32, 'a full array takes no more'); }

const mesh = (name, x, set, anchor = false) => {
  const g = new THREE.BoxGeometry(4, 6, 4).toNonIndexed(), n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
  if (anchor) g.setAttribute('_anchor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setIndex([...Array(n).keys()]);
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, ...set });
  if (name.includes('_emit')) m.userData.baseEmissive = m.emissiveIntensity;
  const o = new THREE.Mesh(g, m); o.position.x = x; o.receiveShadow = true;
  return o;
};
const lod = () => {
  const h = new THREE.Group();
  h.add(mesh('ist1_stone_emit', 0, { map: stone, emissiveMap: stoneAgain, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.85 }), mesh('ist1_brick', 5, { map: brick, roughness: 0.9 }, true),
    mesh('ist1_gold', 10, { color: 0xff8000, roughness: 0.35, metalness: 0.9 }), mesh('x_warn_emit', 15, { emissive: 0xff0000, emissiveIntensity: 3 }), mesh('ist1_lead', 20, { map: lead, roughness: 0.55 }),
    mesh('ist1_glass_blend', 25, { map: stone }), mesh('ist1_orm', 30, { map: stone, roughnessMap: brick }), mesh('ist1_steel_cable', 35, {}));
  return h;
};
{
  const h = lod(); collapseLod(h, null, 1, null); assert.equal(h.children.filter((o) => o.userData.lmFar).length, 1, 'without pictures only the plain ones join, as before');
  assert.equal(h.children.length, 8);
}
{
  // a flag's cloth stays a mesh of its own in the far and in the middle model: the mission of the half-mast finds it by its name and moves it down the pole
  for (const pictures of [null, pics]) {
    const h = lod(); for (const name of ['anitkabir_lod2_flag', 'anitkabir_lod1_cloth']) h.add(Object.assign(mesh('tr_red', 40, {}), { name }));
    const scene = new THREE.Group(), g = new THREE.Group(); g.name = 'landmark_anitkabir'; g.add(h); scene.add(g); collapseLod(h, null, 1, pictures);
    createFlag(scene, { id: 'anitkabir', due: 0, m: 8, s: 1 }).set(8);
    assert.deepEqual(h.children.filter((o) => /_(cloth|flag)$/.test(o.name)).map((o) => o.position.y), [-8, -8], 'the flag is at half-mast in every model');
  }
}
const h = lod(), names = h.children.map((o) => o.material.name);
collapseLod(h, null, 1, pics);
const joined = h.children.filter((o) => o.userData.lmFar), left = h.children.filter((o) => !o.userData.lmFar).map((o) => o.material.name);
assert.deepEqual(left, ['ist1_glass_blend', 'ist1_orm', 'ist1_steel_cable'], 'see-through glass, other pictures and ropes keep their own mesh');
assert.equal(joined.length, 2, 'one mesh per array of pictures');
assert.ok(names.length === 8);
const wide = joined.find((o) => o.geometry.attributes.position.count === 36 * 4), P = wide.geometry.attributes.aLmPbr, E = wide.geometry.attributes.aLmEmit;
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} ${b}`));
near([0, 1, 2, 3].map((k) => P.array[k]), [0.85, 0, 0, 0]);
near([0, 1, 2, 3].map((k) => P.array[36 * 4 + k]), [0.9, 0, 1, -1]);
near([0, 1, 2, 3].map((k) => P.array[72 * 4 + k]), [0.35, 0.9, -1, -1]);
near([E.getX(0), E.getW(0), E.getX(36), E.getX(108), E.getY(108), E.getW(108)], [0.4, 1, 0, 3, 0, 2]);
near([wide.geometry.attributes.uv.getX(7)], [new THREE.BoxGeometry(4, 6, 4).toNonIndexed().attributes.uv.getX(7)]);
assert.ok(wide.geometry.attributes._anchor.getY(0) === -100 && wide.geometry.attributes._anchor.getY(36) === 0, 'only the anchored one follows the ground');

// into the draw: one batch per array, the terrain moves the anchored building
const root = new THREE.Group(), made = [], batch = createFarBatch(root, (key) => { made.push(key); return new THREE.MeshStandardMaterial(); }, { names: MID_NAMES, name: 'mid', keyOf: (m) => m.userData.lmKey, prepare: (b, key) => { b.userData.key = key; } });
batch.open(wide.userData.lmKey); assert.equal(root.children.length, 1); assert.ok(!root.children[0].visible, 'made before it is needed, hidden');
h.updateMatrixWorld(true);
for (const m of joined) batch.add(m);
assert.equal(root.children.length, 2); assert.equal(made.length, 2);
const b = batch.handle(wide).b; assert.equal(b.userData.key, wide.userData.lmKey); assert.ok(b.geometry.attributes.uv && b.geometry.attributes.aLmPbr.itemSize === 4 && !b.geometry.attributes._anchor);
const y = b.geometry.attributes.position.getY(b.getGeometryRangeAt(batch.handle(wide).geo).vertexStart + 36);
shiftAnchors(wide.geometry, (x, g) => (g <= -99 ? 0 : 5)); batch.refresh(wide);
assert.equal(b.geometry.attributes.position.getY(b.getGeometryRangeAt(batch.handle(wide).geo).vertexStart + 36), y + 5);
batch.show(wide, true); assert.ok(b.visible);
// the shared draw's place: the batch seen from the camera first, then the building's metres (one after the other in world coordinates loses half a millimetre)
{
  const src = fs.readFileSync(new URL('../src/world-sf/landmarks.js', import.meta.url), 'utf8');
  assert.ok(src.includes('vec3 lmAt = modelMatrix[3].xyz == vec3(0.0) ? -cameraPosition : (vec4(modelViewMatrix[3].xyz, 0.0) * viewMatrix).xyz;'));
  assert.ok(src.includes('vec4 mvPosition = vec4(mat3(viewMatrix) * (mat3(batchingMatrix) * transformed + (batchingMatrix[3].xyz + lmAt)), 1.0);'));
  // both ways of writing it are the same place, for a batch at the origin and for one that stands elsewhere
  const cam = new THREE.PerspectiveCamera(); cam.position.set(31234, 812, -27890); cam.rotation.set(0.2, -1.1, 0.3); cam.updateMatrixWorld();
  const V = cam.matrixWorldInverse, inst = new THREE.Matrix4().makeRotationY(0.7).setPosition(30900, 40, -27500), p = new THREE.Vector3(4, 6, -2);
  for (const at of [new THREE.Vector3(), new THREE.Vector3(120, -3, 80)]) {
    const M = new THREE.Matrix4().makeTranslation(at), MV = V.clone().multiply(M), e = new THREE.Vector3().setFromMatrixPosition(MV);
    const lmAt = at.lengthSq() ? e.applyMatrix4(new THREE.Matrix4().extractRotation(V).transpose()) : cam.position.clone().negate();
    const got = p.clone().applyMatrix4(inst).add(lmAt).applyMatrix3(new THREE.Matrix3().setFromMatrix4(V)), want = p.clone().applyMatrix4(inst).applyMatrix4(MV);
    assert.ok(got.distanceTo(want) < 1e-6, `${got.toArray()} ${want.toArray()}`);
  }
}
console.log('PASS landmark middle models: pictures as layers, one draw, own numbers per vertex, anchors');
