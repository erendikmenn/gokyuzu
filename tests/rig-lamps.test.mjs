// The lamps of an aircraft in one draw (src/core/rig-lamps.js): each where, as large, as bright and in the colour its sprite would be; off, hidden and
// foreign ones as before; three's own sprite shader is still the one that is patched.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchLamps, patchSprite } from '../src/core/rig-lamps.js';
import { OFF } from '../src/core/switches.js';

const p = patchSprite(THREE.ShaderLib.sprite.vertexShader, THREE.ShaderLib.sprite.fragmentShader);
assert.ok(p, "three's sprite shader is as it was"); assert.ok(!/\bcenter\b|modelMatrix\[/.test(p.vertex) && !/\bdiffuse\b|\bopacity\b/.test(p.fragment) && /vLamp/.test(p.fragment));

const renderer = { info: { render: { frame: 0 } } }, map = new THREE.Texture();
const lamp = (color, size, set = {}) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, ...set })); s.scale.setScalar(size); return s; };
const rig = () => {
  const root = new THREE.Group(), wing = new THREE.Group(), gear = new THREE.Group(); root.add(wing, gear);
  const L = { red: lamp(0xff0000, 0.5), green: lamp(0x00ff00, 0.6), strobe: lamp(0xffffff, 2), landing: lamp(0xffffee, 3), other: lamp(0x0000ff, 1, { map: new THREE.Texture() }), glass: new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true })) };
  wing.add(L.red, L.green, L.strobe, L.other, L.glass); gear.add(L.landing); L.red.position.set(-5, 1, 2); L.green.position.set(5, 1, 2); L.landing.position.set(0, -1, 4);
  root.position.set(20000, 900, -31000); root.rotation.set(0.2, 1.1, -0.4); root.updateMatrixWorld(true);
  return { root, wing, gear, L };
};
const all = { intersectsSprite: () => true, intersectsObject: () => true };
/** One render: what three would draw, [own sprites, lamps in the common draw]. */
const draw = (r, ds) => { renderer.info.render.frame++; r.root.updateMatrixWorld(); const own = Object.entries(r.L).filter(([, o]) => o.visible && o.parent.visible && o.intersectsFrustum(all)).map(([n]) => n); return [own, ds.filter((d) => d.intersectsFrustum(all)).map((d) => d.geometry.instanceCount)]; };

const r = rig(), ds = batchLamps(r.root, renderer, () => true, '');
assert.equal(ds.length, 1); const d = ds[0], T = d.geometry.attributes.lampAt.data;
assert.deepEqual(draw(r, ds), [['other', 'glass'], [4]], 'one picture, additive: together; the others for themselves');
const check = (names) => names.forEach((n, i) => {
  const o = r.L[n], a = T.array.subarray(i * 9, i * 9 + 9), w = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(d.matrixWorld);
  assert.ok(w.distanceTo(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)) < 1e-3, n); assert.ok(Math.abs(a[3] - o.scale.x) < 1e-4 && Math.abs(a[4] - o.scale.y) < 1e-4);
  assert.deepEqual([...a.subarray(5)].map((v) => +v.toFixed(5)), [o.material.color.r, o.material.color.g, o.material.color.b, o.material.opacity].map((v) => +v.toFixed(5)));
});
check(['red', 'green', 'strobe', 'landing']);
const v = T.version; r.root.position.x += 137.25; r.root.rotation.y += 0.3; draw(r, ds); assert.equal(T.version, v, 'the aircraft flies: nothing to upload');
r.L.strobe.material.opacity = 0; r.L.red.scale.setScalar(0.9); r.wing.rotation.x = 0.3; assert.deepEqual(draw(r, ds)[1], [3], 'a dark lamp is not drawn'); assert.ok(T.version > v); check(['red', 'green', 'landing']);
r.gear.visible = false; assert.deepEqual(draw(r, ds)[1], [2]); check(['red', 'green']);
r.wing.visible = false; assert.deepEqual(draw(r, ds), [[], []], 'nothing lit: no draw');
r.wing.visible = r.gear.visible = true; d.off = true; assert.deepEqual(draw(r, ds), [['red', 'green', 'strobe', 'landing', 'other', 'glass'], []]); d.off = false;
r.L.red.material = r.L.red.material.clone(); assert.deepEqual(draw(r, ds)[0], ['red', 'other', 'glass'], 'another material: drawn for itself');
d.castShadow = true; assert.equal(d.castShadow, false);

let q = 'medium'; const s = rig(), es = batchLamps(s.root, renderer, () => q === 'medium', ''); q = 'high'; assert.deepEqual(draw(s, es)[1], [], 'the preset changed: as before'); assert.equal(draw(s, es)[0].length, 6);
assert.equal(batchLamps(rig().root, renderer, () => false, '').length, 0); assert.equal(batchLamps(rig().root, renderer, () => true, '?lamps=0').length, 0); assert.equal(batchLamps(rig().root, renderer, () => true, '?off=lamps').length, 0); assert.ok(batchLamps(rig().root, renderer, () => true, '?off=parts').length); assert.equal(batchLamps(rig().root, { ...renderer, isWebGPURenderer: true }, () => true, '').length, 0);
OFF.push({ gpu: /^/, off: ['lamps'], why: 'test' }); assert.equal(batchLamps(rig().root, renderer, () => true, '').length, 0, 'a line in the table turns it off'); OFF.pop(); assert.ok(batchLamps(rig().root, renderer, () => true, '').length);
console.log('PASS rig lamps: one draw, same places, sizes and colours, no upload while they stand still');
