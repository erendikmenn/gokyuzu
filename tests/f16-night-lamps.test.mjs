// At night the F-16's own floodlights light its fin (src/aircraft/f16/night-lamps.js): the day's materials are not touched, and they go
// out with the aircraft's lights.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/f16/model.js';
import { LAMPS, nightLamps } from '../src/aircraft/f16/night-lamps.js';
import { graftLod } from '../src/app/aircraft-lod.js';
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
  const { rig, node } = model(); rig.nightLamps(); const on = lit(rig.object);
  assert.deepEqual(on.map((m) => m.name).sort(), ['skin', 'skin_plain']);
  const sh = compiled(on[0]), burns = () => sh.uniforms.uLamp.value;
  assert.equal(sh.vertexShader, THREE.ShaderLib.physical.vertexShader); assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= diffuseColor\.rgb \* .*\( uLamp \* /);
  // the place of a pixel: from the camera's space into the aircraft's, far from the map's origin and turned
  const o = rig.object, cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3(...LAMPS.flood); o.position.set(-312000, 4100, 287000); o.rotation.set(.3, 2, -.7); o.updateMatrixWorld(true);
  cam.position.copy(o.position).add(new THREE.Vector3(9, 3, -14)); cam.lookAt(o.position); cam.updateMatrixWorld(true); on[0].onBeforeRender(null, null, cam);
  const seen = at.clone().applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse); assert.ok(seen.applyMatrix4(sh.uniforms.uLampView.value).distanceTo(at) < 1e-6);
  assert.equal(compiled(on[1]).uniforms.uLamp, sh.uniforms.uLamp);      // (one switch for the whole aircraft)
  rig.update(.1, flying(true)); assert.equal(burns(), 1);
  // the pilot's signal flashes the position lights alone: the floodlights are on a switch of their own (T.O. 1F-16A-1 fig. 1-55: FUSELAGE; FLASH is WING/TAIL)
  const red = () => { let on = false; node('light_nav_L').traverse((x) => { if (x.isSprite || x.isMesh) on ||= x.visible; }); return on && node('light_nav_L').visible; };
  assert.equal(red(), true); rig.darkNav(true); rig.update(.1, flying(true)); assert.equal(red(), false); assert.equal(burns(), 1, 'the fin stays lit');
  rig.darkNav(false); rig.update(.1, flying(true)); assert.equal(red(), true); assert.equal(burns(), 1);
  rig.update(.1, flying(false)); assert.equal(burns(), 0, 'the lights are switched off');
});

test('the floodlights stand on the shoulders at the foot of the fin and shine up along it', () => {
  const [x, y, z] = LAMPS.flood, [ax, ay, az] = LAMPS.aim; assert.ok(x > .3 && x < 1 && y > .5 && y < 1 && z > 1.9 && z < 6.3); assert.ok(ax === 0 && ay > 1 && ay < 3.3 && az > 1.9 && az < 6.3);
});

test('a start with the far model: its skin has the lamps, the parked ones keep theirs', () => {
  const m = new THREE.MeshStandardMaterial({ name: 'skin_lod' }), far = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), m), new THREE.Mesh(new THREE.BoxGeometry(), m)), own = new THREE.Group();
  graftLod(own, far); nightLamps(own)(true); const [mine, ...more] = lit(own);
  assert.equal(more.length, 0); assert.notEqual(mine, m); assert.equal(compiled(mine).uniforms.uLamp.value, 1);
  assert.equal(m.onBeforeCompile, PLAIN.onBeforeCompile); assert.equal(m.customProgramCacheKey, PLAIN.customProgramCacheKey);
});
