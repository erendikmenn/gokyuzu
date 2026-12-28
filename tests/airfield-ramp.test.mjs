// Radiometry, local-to-World transforms and lifetime of the ramp texture.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lightRamp, apronLightAt } from '../src/world-sf/airfield-ramp.js';
import { fieldReceiver } from '../src/world-sf/airfield-night.js';
import { nightSkin } from '../src/aircraft/night-skin.js';

const root = new THREE.Group();
const tile = () => new THREE.Mesh(new THREE.PlaneGeometry(), fieldReceiver(new THREE.MeshStandardMaterial()));
const apron = tile(), strip = tile();
root.add(apron, strip);
assert.equal(lightRamp([], [apron], () => 0), false);
assert.equal(lightRamp([[0, 0]], [undefined], () => 0), false);
assert.ok(lightRamp([[15, -8, 25], [90, -8, 25], [15, -8, 25], [4000, 5020, 30]], [apron, null, strip], x => x / 50));
const shader = m => {
  const sh = { ...THREE.ShaderLib.standard, uniforms: {} };
  m.material.onBeforeCompile(sh);
  return sh;
};
const lit = shader(apron), ink = shader(strip);
const map = lit.uniforms.tRampLight.value;
assert.equal(map, ink.uniforms.tRampLight.value);
assert.equal(map.format, THREE.RedFormat);
assert.ok(map.image.data.byteLength <= 384 * 384);
assert.equal(map.minFilter, THREE.LinearFilter);
assert.equal(map.generateMipmaps, false);
assert.ok(lit.fragmentShader.indexOf('texture2D(tRampLight') < lit.fragmentShader.indexOf('indirectDiffuse *= visibilityBelow'));
assert.equal(root.children.length, 2);
const airframe = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ name: 'hull' });
airframe.add(new THREE.Mesh(new THREE.BoxGeometry(), paint));
const refresh = nightSkin(airframe, { type: 'test', skin: /^hull$/, leave: /^glass$/, lamps: [] });
const sh = shader(airframe.children[0]);
const at = (x, z, dy = 5) => new THREE.Vector3(x, x / 50 + dy, z).applyMatrix4(root.matrixWorld);
for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
  root.position.set(1350000, 120, -5740123);
  root.rotation.y = yaw;
  root.updateMatrixWorld(true);
  const centre = apronLightAt(at(15, -8));
  const edge = apronLightAt(at(15, 25));
  assert.ok(centre > .8 && centre <= 1 && edge > .1 && edge < .7);
  assert.equal(apronLightAt(at(15, 74)), 0);
  assert.equal(apronLightAt(at(15, -8, 31)), 0);
  assert.ok(apronLightAt(at(15, -8, 14)) < centre);
  assert.ok(apronLightAt(at(4000, 5020)) > .65);
  airframe.position.copy(at(15, 25)); refresh(false);
  assert.equal(sh.uniforms.uNightApron.value, edge);
}
// A streamed field can be hidden, or detached with its local mesh tree
// intact, before the geometry is released. Its lamp must leave the skin.
const scene = new THREE.Scene(), airport = new THREE.Group();
scene.add(airframe, airport);
airport.add(root);
const sample = () => { refresh(false); return sh.uniforms.uNightApron.value; };
const live = sample();
assert.ok(live > .1);
airport.visible = false;
assert.equal(sample(), 0, 'hidden airport');
airport.visible = true;
assert.equal(sample(), live);
scene.remove(airport);
assert.equal(sample(), 0, 'retired field');
new THREE.Scene().add(airport);
assert.equal(sample(), 0, 'other scene');
scene.add(airport);
assert.equal(sample(), live);
let disposed = 0;
map.addEventListener('dispose', () => disposed++);
apron.geometry.dispose();
apron.geometry.dispose();
assert.equal(disposed, 1);
assert.equal(apronLightAt(at(15, -8)), 0);
refresh(false);
assert.equal(sh.uniforms.uNightApron.value, 0);
console.log('PASS one shared R8 field, bounded overlap, skin/receiver agreement, height fade and release');
