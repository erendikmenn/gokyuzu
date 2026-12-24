// At night the F-16's own lamps light its skin (src/aircraft/f16/night-lamps.js): the day's materials are not touched, the lamps stand
// where the model has them, and they go out with the aircraft's lights.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/f16/model.js';
import { LAMPS, nightLamps } from '../src/aircraft/f16/night-lamps.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';
import { readGlb } from '../tools/assets/lib/glb.mjs';

setShadowRenderer({ shadowMap: { enabled: true, render() {} } });

const ink = new Proxy({}, { get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };
const PLAIN = THREE.Material.prototype, url = new URL('../assets/aircraft/f16/f16.glb', import.meta.url), gone = { skip: !fs.existsSync(url) };

/** The nodes of the file, each mesh a small box with a material of the right name (one object per name, as the loader gives them). */
function model() {
  const { json } = readGlb(fs.readFileSync(url)), mats = json.materials.map((m) => new THREE.MeshStandardMaterial({ name: m.name }));
  const parts = json.nodes.map((n) => { const o = n.mesh != null ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), mats[json.meshes[n.mesh].primitives[0].material]) : new THREE.Object3D(); o.name = n.name || ''; if (n.translation) o.position.set(...n.translation); if (n.rotation) o.quaternion.set(...n.rotation); return o; });
  json.nodes.forEach((n, i) => n.children?.forEach((c) => parts[i].add(parts[c]))); const scene = new THREE.Group(); for (const i of json.scenes[0].nodes) scene.add(parts[i]);
  return { rig: createRig(scene), scene, node: (name) => parts.find((o) => o.name === name) };
}
const materials = (o) => { const s = new Set(); o.traverse((x) => { if (x.isMesh) for (const m of [].concat(x.material)) s.add(m); }); return [...s]; };
const lit = (o) => materials(o).filter((m) => /^f16-lamps/.test(m.customProgramCacheKey()));
/** What three hands to onBeforeCompile, and what comes back. */
const compiled = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh; };
const flying = (nav) => ({ gear: 0, engines: [{ n1: .6, throttle: .6, afterburner: 0 }], lights: { nav, strobe: false, beacon: false } });

test('by day no skin is touched: the same programs as before', gone, () => {
  const { rig } = model(); for (let i = 0; i < 3; i++) rig.update(.1, flying(true));
  assert.equal(lit(rig.object).length, 0);
  for (const m of materials(rig.object).filter((x) => /^skin/.test(x.name))) { assert.equal(m.onBeforeCompile, PLAIN.onBeforeCompile); assert.equal(m.customProgramCacheKey, PLAIN.customProgramCacheKey); }
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), calls = main.split('\n').filter((l) => l.includes('nightLamps'));
  assert.equal(calls.length, 2); for (const l of calls) assert.match(l, /^\s*if \(state\.night\) rig\.nightLamps\?\.\(/);
});

test('at night the skin has the lamps, and they go out with the lights', gone, () => {
  const { rig } = model(); rig.nightLamps({}); const on = lit(rig.object);
  assert.deepEqual(on.map((m) => m.name).sort(), ['skin', 'skin_plain']);
  const sh = compiled(on[0]), burns = () => sh.uniforms.uLamp.value;
  assert.equal(sh.vertexShader, THREE.ShaderLib.physical.vertexShader); assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= diffuseColor\.rgb \* uLamp/); assert.doesNotMatch(sh.fragmentShader, /#define LAMPS_FIN_ONLY/);
  // the place of a pixel: from the camera's space into the aircraft's, far from the map's origin and turned
  const o = rig.object, cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3(...LAMPS.flood); o.position.set(-312000, 4100, 287000); o.rotation.set(.3, 2, -.7); o.updateMatrixWorld(true);
  cam.position.copy(o.position).add(new THREE.Vector3(9, 3, -14)); cam.lookAt(o.position); cam.updateMatrixWorld(true); on[0].onBeforeRender(null, null, cam);
  const seen = at.clone().applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse); assert.ok(seen.applyMatrix4(sh.uniforms.uLampView.value).distanceTo(at) < 1e-6);
  assert.equal(compiled(on[1]).uniforms.uLamp, sh.uniforms.uLamp);      // (one switch for the whole aircraft)
  rig.update(.1, flying(true)); assert.equal(burns(), 1);
  rig.darkNav(true); rig.update(.1, flying(true)); assert.equal(burns(), 0, 'the pilot flashes the lights');
  rig.darkNav(false); rig.update(.1, flying(true)); assert.equal(burns(), 1);
  rig.update(.1, flying(false)); assert.equal(burns(), 0, 'the lights are switched off');
});

test('small devices: the fin alone, in a program of its own', gone, () => {
  const { rig } = model(); rig.nightLamps({ finOnly: true }); const [m] = lit(rig.object);
  assert.match(compiled(m).fragmentShader, /^#define LAMPS_FIN_ONLY\n/); assert.equal(m.customProgramCacheKey(), 'f16-lamps-fin');
});

test('the lamps stand where the model has them', gone, () => {
  const { scene, node } = model(), at = (n) => node(n).getWorldPosition(new THREE.Vector3()); scene.updateMatrixWorld(true);
  assert.ok(at('light_nav_R').distanceTo(new THREE.Vector3(...LAMPS.inlet)) < .1); const l = at('light_nav_L'); l.x *= -1; assert.ok(l.distanceTo(new THREE.Vector3(...LAMPS.inlet)) < .1);
  const src = fs.readFileSync(new URL('../src/aircraft/f16/model.js', import.meta.url), 'utf8'), x = Number(src.match(/\[(\d\.\d+), 0x38ffc4\]/)[1]), [, y, z] = src.match(/s\.position\.set\(x, ([\d.]+), ([\d.]+)\)/).map(Number);
  assert.ok(new THREE.Vector3(x, y, z).distanceTo(new THREE.Vector3(...LAMPS.tip)) < .1, 'the glow at the wing tip');
});

test('the far model: the parked ones keep theirs', () => {
  const tex = new THREE.Texture(), m = new THREE.MeshStandardMaterial({ name: 'skin_lod' }); m.userData.liveryOrig = { map: tex };
  const parked = new THREE.Mesh(new THREE.BoxGeometry(), m), own = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), m)); nightLamps(own);
  assert.notEqual(own.children[0].material, m); assert.equal(parked.material.onBeforeCompile, PLAIN.onBeforeCompile);
  assert.equal(own.children[0].material.userData.liveryOrig.map, tex); assert.equal(m.userData.liveryOrig.map, tex);
});
