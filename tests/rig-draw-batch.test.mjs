// The moving parts of an aircraft in one draw per material (src/core/rig-draw-batch.js): same triangles at the same place and facing as the parts by
// themselves, whatever moves, hides or changes; the shadow pass and everybody else still see the parts.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchRigParts, rigBatchSupported } from '../src/core/rig-draw-batch.js';
import { OFF } from '../src/core/switches.js';

const make = (has = true) => ({ extensions: { has: (n) => has && n === 'WEBGL_multi_draw' }, info: { render: { frame: 0 } }, shadowMap: { enabled: true, render(f) { f(); } } });
const gl = make();
assert.equal(rigBatchSupported(gl, ''), true);
assert.equal(rigBatchSupported(gl, '?acbatch=0'), false);
assert.equal(rigBatchSupported(gl, '?off=parts'), false); assert.equal(rigBatchSupported(gl, '?off=lamps'), true);
OFF.push({ gpu: /^/, off: ['parts'], why: 'test' }); assert.equal(rigBatchSupported(gl, ''), false, 'a line in the table turns it off'); assert.equal(rigBatchSupported(gl, '?off=none'), true); OFF.pop(); assert.equal(rigBatchSupported(gl, ''), true);
assert.equal(rigBatchSupported(make(false), ''), false, 'no multi-draw: a draw per part as before');
assert.equal(rigBatchSupported({ ...gl, isWebGPURenderer: true }, ''), false);
assert.equal(rigBatchSupported(null, ''), false);

const picture = new THREE.Texture(), skin = new THREE.MeshStandardMaterial({ name: 'skin', map: picture }), glass = new THREE.MeshStandardMaterial({ name: 'glass', transparent: true }), tyre = new THREE.MeshStandardMaterial({ name: 'tyre', map: picture }), patched = new THREE.MeshStandardMaterial({ name: 'rotor' });
patched.onBeforeCompile = () => {};
const rig = new THREE.Group(), body = new THREE.Group(), scene = new THREE.Scene(); scene.add(rig); rig.add(body);
rig.position.set(31234.5, 812, -27890.25); rig.rotation.set(0.3, 1.1, -0.2);
const part = (name, mat, geo, at, parent = body) => { const g = new THREE.Group(), m = new THREE.Mesh(geo, mat); g.name = name; m.name = `${name}_mesh`; g.position.set(...at); g.add(m); parent.add(g); return m; };
const wheel = new THREE.CylinderGeometry(0.4, 0.4, 0.2, 9);
const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 12), skin); body.add(fuselage);
const flap = part('flap', skin, new THREE.BoxGeometry(3, 0.1, 0.8), [3, 0, 2]), mirrored = part('flap_L', skin, new THREE.BoxGeometry(3, 0.1, 0.8, 2, 1, 1), [-3, 0, 2]), door = part('door', skin, new THREE.BoxGeometry(0.5, 0.05, 1), [0, -1, 0]);
mirrored.scale.x = -1;
const wheels = [-1, 0, 1].map((x) => part(`wheel_${x}`, tyre, wheel, [x, -2, 0])), pane = part('pane', glass, new THREE.BoxGeometry(1, 1, 1), [0, 1, -4]);
const blades = [0, 1, 2, 3].map((k) => part(`blade_${k}`, patched, new THREE.BoxGeometry(6, 0.02, 0.3), [k, 3, 0]));
const eight = [0, 1, 2, 3].map((k) => part(`odd_${k}`, new THREE.MeshStandardMaterial({ map: picture }), new THREE.BoxGeometry(1, 1, 1), [k, 0, 0]));

const triangles = (geo, m, start = 0, count = geo.index.count, base = 0, flip = m.determinant() < 0) => {   // world positions of the corners, in winding order as the card sees them (three turns the front around for a mirrored object, not for an instance)
  const out = [], v = new THREE.Vector3();
  for (let i = start; i < start + count; i += 3) { const t = [0, 1, 2].map((k) => { v.fromBufferAttribute(geo.attributes.position, geo.index.getX(i + k) + base).applyMatrix4(m); return v.toArray().map((x) => Math.round(x * 500) / 500 + 0); }); if (flip) [t[1], t[2]] = [t[2], t[1]]; out.push(t); }
  // (each triangle from its smallest corner on: the same facing)
  return out.map((t) => { const s = t.map(String), k = s.indexOf([...s].sort()[0]); return [s[k], s[(k + 1) % 3], s[(k + 2) % 3]].join(' '); }).sort();
};
const wide = new THREE.Frustum(); for (const p of wide.planes) p.setComponents(0, 1, 0, 1e6);
const all = () => { const l = []; rig.traverse((o) => { if (o.isMesh) l.push(o); }); return l; };
/** What the view draws: { mesh draws, triangles } of the materials in `mats`. */
function view(mats, frustum = wide) {
  gl.info.render.frame++; scene.updateMatrixWorld(); let draws = 0; const T = [];
  const see = (o) => { if (!o.visible) return; if (o.isMesh && o.layers.mask & 1 && o.intersectsFrustum(frustum) && mats.includes(o.material)) { draws++;
    if (o.isBatchedMesh) { const M = new THREE.Matrix4(); o.onBeforeRender(gl, scene, new THREE.PerspectiveCamera(), o.geometry, o.material); for (let k = 0; k < o._multiDrawCount; k++) { const id = o._indirectTexture.image.data[k]; o.getMatrixAt(id, M); T.push(...triangles(o.geometry, M.premultiply(o.matrixWorld), o._multiDrawStarts[k] / o.geometry.index.array.BYTES_PER_ELEMENT, o._multiDrawCounts[k], 0, o.matrixWorld.determinant() < 0)); } }
    else T.push(...triangles(o.geometry, o.matrixWorld)); } for (const c of o.children) see(c); };
  see(rig); return { draws, T: T.sort() };
}
const mats = [skin, tyre, patched, glass], before = view(mats), names = all().map((o) => o.name);
assert.equal(before.draws, 4 + 3 + 4 + 1);
const batches = batchRigParts(rig, gl, '');
assert.deepEqual(batches.map((b) => b.name).sort(), ['parts_skin', 'parts_tyre'], 'patched, see-through and single materials stay as they are');
assert.ok(batches.every((b) => b.material === (b.name === 'parts_skin' ? skin : tyre)), "the parts' own material: a livery reaches it");
let now = view(mats); assert.equal(now.draws, 2 + 4 + 1); assert.deepEqual(now.T, before.T, 'the same triangles, facing the same way');
assert.deepEqual(all().filter((o) => !o.isBatchedMesh).map((o) => o.name), names, 'the parts stay in the graph');
assert.deepEqual(batchRigParts(rig, gl, ''), [], 'not twice');

// moving, hiding, the aircraft flying on
const same = (what) => { const a = view(mats); const saved = all().filter((o) => o.isBatchedMesh); for (const b of saved) b.removeFromParent(); const own = all().map((o) => [o, Object.getOwnPropertyDescriptor(o, 'intersectsFrustum')]); for (const [o] of own) delete o.intersectsFrustum; const b = view(mats); for (const [o, d] of own) if (d) Object.defineProperty(o, 'intersectsFrustum', d); for (const x of saved) rig.add(x); assert.deepEqual(a.T, b.T, what); return a.draws; };
flap.parent.rotation.x = 0.6; door.parent.rotation.z = -1.2; wheels[0].parent.position.y -= 0.3; same('moved parts');
rig.position.x += 210; rig.rotation.z = 1.4; same('another attitude');
const texture = batches[0]._matricesTexture, v0 = texture.version; rig.position.z -= 35.5; view(mats); assert.equal(texture.version, v0, 'nothing is sent while only the aircraft moves');
door.parent.visible = false; wheels[1].visible = false; same('hidden parts'); door.parent.visible = wheels[1].visible = true;
for (const w of wheels) w.visible = false; assert.equal(same('a batch with nothing to show'), 1 + 4 + 1); for (const w of wheels) w.visible = true;
door.layers.disableAll(); same('off every layer'); door.layers.enable(0);
const other = new THREE.MeshStandardMaterial(); door.material = other; mats.push(other); assert.equal(same('a part with another material draws itself'), 2 + 1 + 4 + 1); door.material = skin; mats.pop();
const g = door.geometry; door.geometry = new THREE.BoxGeometry(2, 2, 2); same('another shape'); door.geometry = g;
door.parent.removeFromParent(); scene.add(door.parent); view(mats); assert.equal(door.intersectsFrustum(wide), true, 'handed on: drawn by itself'); door.parent.removeFromParent(); body.add(door.parent); same('back');

// each part is tested against the view by itself; the shadow pass asks the parts, not the batch
const half = new THREE.Frustum(); for (const p of half.planes) p.setComponents(0, 1, 0, 1e6);
{ const c = new THREE.Vector3().setFromMatrixPosition(flap.matrixWorld), n = c.clone().sub(new THREE.Vector3().setFromMatrixPosition(mirrored.matrixWorld)).normalize(); half.planes[0].setFromNormalAndCoplanarPoint(n, c.addScaledVector(n, -2)); }
now = view([skin], half); assert.equal(now.T.length, 24, 'the body and the near flap');
gl.shadowMap.render(() => { for (const b of batches) assert.equal(b.intersectsFrustum(wide), false); assert.equal(flap.intersectsFrustum(wide), true); assert.equal(mirrored.intersectsFrustum(half), false); });
{ const p = door.geometry.attributes.position, n = same('as built'); p.setY(0, p.getY(0) + 0.4); p.needsUpdate = true; assert.equal(same('vertices written anew (nozzle flaps)'), n + 1); }
for (const b of batches) { b.castShadow = true; assert.equal(b.castShadow, false, 'the parts cast, not the batch'); b.dispose(); }
gl.info.render.frame++; for (const o of [flap, door, wheels[0]]) assert.equal(o.intersectsFrustum(wide), true, 'a batch that is gone: its parts draw themselves');
void pane; void blades; void eight; void fuselage;

// parts without a texture: one draw per face side, the numbers of their materials on the vertices
{
  const root = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial(o), box = (x) => new THREE.BoxGeometry(1, 1, 1).translate(x, 0, 0), list = [];
  const add = (m, g, o = {}) => { const x = Object.assign(new THREE.Mesh(g, m), o); root.add(x); list.push(x); return x; };
  const strut = std({ name: 'strut', color: 0x8090a0, roughness: 0.4, metalness: 0.2 }), lamp = std({ name: 'lamp', color: 0xff8020, roughness: 0.1, emissive: 0xffffff, emissiveIntensity: 0 });
  const tinted = box(3); tinted.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(24 * 4).fill(128), 4, true));
  const a = add(strut, box(0)), b = add(lamp, box(1)), c = add(std({ vertexColors: true, color: 0x808080, roughness: 0.7 }), tinted), d = add(strut, box(5)); a.scale.y = -1;
  add(std({ side: THREE.DoubleSide }), box(7)); add(std({ side: THREE.DoubleSide, map: picture }), box(8)); add(new THREE.MeshPhysicalMaterial(), box(9)); add(std({ emissive: 0xffffff }), box(10));
  const r = make(), got = batchRigParts(root, r, ''); assert.equal(got.length, 1, 'one face side has enough parts'); const [p] = got, G = p.geometry.attributes;
  assert.equal(p.instanceCount, 4); assert.equal(p.material.name, 'rig_paint'); assert.equal(p.material.side, THREE.FrontSide);
  const near = (x, m, k = 1) => assert.deepEqual(x, [m.color.r * k, m.color.g * k, m.color.b * k, m.roughness, m.metalness].map((v) => +v.toFixed(4)));
  const order = [a, b, c, d].slice().sort((x, y) => x.material.id - y.material.id), at = (o) => { const v = p.getGeometryRangeAt(p.getGeometryIdAt(order.indexOf(o))).vertexStart; return [G.color.getX(v), G.color.getY(v), G.color.getZ(v), G.aPbr.getX(v), G.aPbr.getY(v)].map((x) => +x.toFixed(4)); };
  near(at(a), strut); near(at(d), strut); near(at(b), lamp); near(at(c), c.material, 128 / 255);
  const by = () => { r.info.render.frame++; root.updateMatrixWorld(); return [p, a, b, c, d].map((o) => +o.intersectsFrustum(wide)).join(''); };
  assert.equal(by(), '10000'); lamp.emissiveIntensity = 2; assert.equal(by(), '10100', 'a lamp that is lit draws itself'); lamp.emissiveIntensity = 0; assert.equal(by(), '10000');
  strut.color.set(0xff0000); assert.equal(by(), '11001', 'so does a part whose colour was changed'); lamp.emissiveIntensity = 1; c.material.roughness = 0.2; assert.equal(by(), '01111'); strut.visible = false; strut.color.set(0x8090a0); assert.equal(by(), '00110', 'a hidden material is not drawn at all');
}
// surfaces at one depth: the later material shows, in three's own order, not in the order the parts hang in the graph
{
  const root = new THREE.Group(), mats = [0.1, 0.2, 0.3, 0.4].map((roughness) => new THREE.MeshStandardMaterial({ roughness }));
  for (const k of [2, 0, 3, 1]) root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats[k]));
  const [p] = batchRigParts(root, make(), ''), C = p.geometry.attributes.aPbr, drawn = [0, 1, 2, 3].map((k) => C.getX(p.getGeometryRangeAt(p.getGeometryIdAt(k)).vertexStart));
  assert.deepEqual(drawn.map((v) => +v.toFixed(1)), [0.1, 0.2, 0.3, 0.4], 'drawn in the order of their materials');
}
// a mirrored part's normals and tangents face with its triangles
{
  const root = new THREE.Group(), g = new THREE.PlaneGeometry(1, 1, 2, 1).rotateY(0.7); g.computeTangents(); const m = [1, -1, 1].map((x, k) => { const o = new THREE.Mesh(g, skin); o.scale.x = x; o.position.x = 3 * k; root.add(o); return o; });
  const [b] = batchRigParts(root, make(), ''), A = b.geometry.attributes, I = b.geometry.index, v = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i), M = new THREE.Matrix4();
  for (let k = 0; k < 3; k++) {
    const r = b.getGeometryRangeAt(b.getGeometryIdAt(k)), [i, j, l] = [0, 1, 2].map((n) => I.getX(r.indexStart + n)), out = v(A.position, j).sub(v(A.position, i)).cross(v(A.position, l).sub(v(A.position, i))).normalize();
    assert.ok(out.dot(v(A.normal, i)) > 0.999, 'the normal is on the side the triangle is seen from'); b.getMatrixAt(k, M); assert.ok(M.determinant() > 0);
    const n = v(A.normal, i).applyMatrix3(new THREE.Matrix3().getNormalMatrix(M)).normalize(), own = v(g.attributes.normal, i - r.vertexStart).applyMatrix3(new THREE.Matrix3().getNormalMatrix(m[k].matrix)).normalize(); assert.ok(n.distanceTo(own) < 1e-5);
    const t = v(A.tangent, i).transformDirection(M), was = v(g.attributes.tangent, i - r.vertexStart).transformDirection(m[k].matrix); assert.ok(t.distanceTo(was) < 1e-5); assert.equal(A.tangent.getW(i), g.attributes.tangent.getW(i - r.vertexStart) * Math.sign(m[k].scale.x));
  }
}
// what is drawn in another way goes into another draw, or into none
{
  const three = (root, mat, change = () => {}) => [0, 1, 2].map((k) => { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); o.position.x = k * 2; change(o); root.add(o); return o; });
  const pic = () => new THREE.MeshStandardMaterial({ map: picture }), plain = () => new THREE.MeshStandardMaterial();
  const other = { 'draw order': (o) => { o.renderOrder = 5; }, layer: (o) => { o.layers.set(2); }, shadows: (o) => { o.receiveShadow = true; }, 'a second uv': (o) => { o.geometry.setAttribute('uv1', o.geometry.attributes.uv); }, 'uv as shorts': (o) => { o.geometry.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(48), 2)); } };
  for (const [what, change] of Object.entries(other)) for (const make2 of [pic, plain]) {
    if (make2 === plain && what.includes('uv')) continue;   // (paint has no use for uv)
    const root = new THREE.Group(), mat = make2(); three(root, mat); const odd = three(root, mat, change), got = batchRigParts(root, make(), '');
    assert.deepEqual(got.map((b) => b.instanceCount), [3, 3], `${what}: a draw of its own`); assert.ok(got.some((b) => b.renderOrder === odd[0].renderOrder && b.layers.mask === odd[0].layers.mask && b.receiveShadow === odd[0].receiveShadow));
  }
  const alone = {
    'its own hook': (o) => { o.onBeforeRender = () => {}; }, 'a hook after': (o) => { o.onAfterRender = () => {}; }, 'a part of its shape': (o) => { o.geometry.setDrawRange(0, 6); }, 'never culled': (o) => { o.frustumCulled = false; },
    'shapes to blend': (o) => { o.geometry.morphAttributes.position = [o.geometry.attributes.position]; }, 'two materials, this one first': (o) => { o.material = [o.material, glass]; o.geometry.addGroup(0, 36, 0); }, 'two materials, this one last': (o) => { o.material = [glass, o.material]; o.geometry.addGroup(0, 36, 1); },
  };
  const bones = (g, m) => { const o = new THREE.SkinnedMesh(g, m); return o; }, copies = (g, m) => new THREE.InstancedMesh(g, m, 2);
  for (const [what, change] of [...Object.entries(alone), ['bones', bones], ['copies', copies]]) for (const make2 of [pic, plain]) {
    const root = new THREE.Group(), mat = make2(), r = make(); let odd;
    if (change === bones || change === copies) { odd = change(new THREE.BoxGeometry(1, 1, 1), mat); } else { odd = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); change(odd); }
    root.add(odd); const parts = three(root, mat), got = batchRigParts(root, r, ''); root.updateMatrixWorld(true);
    assert.deepEqual(got.map((b) => b.instanceCount), make2 === pic ? [] : [3], `${what}: ${make2 === pic ? 'then the material is not batched at all' : 'only the others'}`);
    assert.ok(!Object.hasOwn(odd, 'intersectsFrustum') || change === copies, what); void parts;
  }
  // later: a part that stops taking shadows (the F-22's formation lights) or is given another place in the order draws itself; a shift of all (deck-mask.js) changes nothing
  const root = new THREE.Group(), r = make(), parts = three(root, pic()), [b] = batchRigParts(root, r, ''), drawn = () => { r.info.render.frame++; root.updateMatrixWorld(true); return [b, ...parts].map((o) => +o.intersectsFrustum(wide)).join(''); };
  for (const o of [b, ...parts]) o.receiveShadow = true;   // (main.js setupShadows)
  assert.equal(drawn(), '1000'); parts[1].receiveShadow = false; assert.equal(drawn(), '1010'); parts[1].receiveShadow = true; parts[2].renderOrder = 3; assert.equal(drawn(), '1001'); parts[2].renderOrder = 0;
  b.renderOrder -= 2048; for (const o of parts) o.renderOrder -= 2048 + 900 / 65536; assert.equal(drawn(), '1000');
  parts[0].material = [parts[0].material, glass]; assert.equal(drawn(), '1100', 'a canopy that is given two walls (two-walls.js)');
}
// paint: roughness and metalness come from the vertices
{
  const root = new THREE.Group(); for (let k = 0; k < 3; k++) root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.2 + k / 10, metalness: 0.5 + k / 10 })));
  const [b] = batchRigParts(root, make(), ''), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; b.material.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /float roughnessFactor = vPbr\.x;[^]*float metalnessFactor = vPbr\.y;/); assert.doesNotMatch(sh.fragmentShader, /#include <(roughness|metalness)map_fragment>/); assert.match(sh.vertexShader, /#include <begin_vertex>\s*vPbr = aPbr;/);
  const P = b.geometry.attributes.aPbr; assert.deepEqual([0, 1, 2].map((k) => [P.getX(k * 24), P.getY(k * 24)].map((v) => +v.toFixed(3))), [[0.2, 0.5], [0.3, 0.6], [0.4, 0.7]]);
}
// a patch that says it can be batched (the F-16's skin at night): with its picture in one draw of its own material, without one never in the common paint
{
  const lamps = (m, word) => { m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'lamps'; if (word !== undefined) m.userData.batchable = word; return m; };
  const batched = (...mats) => { const root = new THREE.Group(); for (const m of mats) for (let k = 0; k < 3; k++) { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); o.position.x = k; root.add(o); } return batchRigParts(root, make(), ''); };
  const pic = () => new THREE.MeshStandardMaterial({ map: picture }), plain = () => new THREE.MeshStandardMaterial({ name: 'skin_plain' }), a = lamps(pic(), true), b = lamps(plain(), true);
  assert.deepEqual(batched(lamps(pic()), lamps(plain()), lamps(pic(), 1)).length, 0, 'without the word: a draw per part');
  assert.deepEqual(batched(a).map((x) => x.material === a), [true]);
  const got = batched(b, plain()); assert.equal(got.length, 2); assert.ok(got.some((x) => x.material === b && x.instanceCount === 3), 'its own batch, with the light of its lamps'); assert.ok(got.some((x) => x.material.name === 'rig_paint' && x.instanceCount === 3));
  // several of them with the very same function (an aircraft's small parts at night): one common paint that carries it; another function stays out
  const same = [plain(), plain(), plain()].map((m) => lamps(m, true)), air = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n// air'); }; for (const m of same) m.onBeforeCompile = air;
  const mixed = batched(...same, b, plain()); assert.deepEqual(mixed.map((x) => x.instanceCount).sort(), [3, 3, 9]); const paint = mixed.find((x) => x.instanceCount === 9).material, sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  paint.onBeforeCompile(sh); assert.match(sh.fragmentShader, /float metalnessFactor = vPbr\.y;[^]*\/\/ air/); assert.equal(paint.customProgramCacheKey(), 'rig-paint|lamps'); assert.equal(mixed.find((x) => x.material.name === 'rig_paint' && x.material !== paint).material.customProgramCacheKey(), 'rig-paint');
}
console.log('PASS rig draw batch: same triangles, moving, hidden, mirrored, changed and handed-on parts, shadow pass, parts without textures');
