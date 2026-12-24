// The UH-60M at night (src/aircraft/uh60/night.js): by day no material is touched; at night the air and its own lamps light the skin, the
// two red lamps flash by turns, everything goes out with its switch, and the scene gets no new light.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig } from '../src/aircraft/uh60/model.js';
import { CABIN, FLASH, LAMPS, NIGHT, NIGHT_SKIN, nightCaptions } from '../src/aircraft/uh60/night.js';
import { nightCockpit } from '../src/aircraft/cockpit-night.js';
import { REAR, FIELD } from '../src/aircraft/night-skin.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';
import { readGlb } from '../tools/assets/lib/glb.mjs';

setShadowRenderer({ shadowMap: { enabled: true, render() {} } });
const ink = new Proxy({}, { get: (_, k) => (/Gradient$|ImageData$/.test(String(k)) ? () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ink }), createElementNS: () => ({ style: {} }) };
const PLAIN = THREE.Material.prototype, url = new URL('../assets/aircraft/uh60/uh60.glb', import.meta.url), skip = fs.existsSync(url) ? false : 'no model';

/** The nodes of the file at their places, each mesh a small box with a material of the right name. */
function model() {
  const { json } = readGlb(fs.readFileSync(url)), mats = json.materials.map((m) => new THREE.MeshStandardMaterial({ name: m.name }));
  const parts = json.nodes.map((n) => {
    const g = n.mesh != null && json.meshes[n.mesh].primitives, o = g ? new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), mats[g[0].material]) : new THREE.Object3D(); o.name = n.name || ''; o.userData = { ...n.extras };
    if (g) for (const p of g.slice(1)) o.add(new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), mats[p.material]));
    if (n.translation) o.position.set(...n.translation); if (n.rotation) o.quaternion.set(...n.rotation); if (n.scale) o.scale.set(...n.scale); return o;
  });
  json.nodes.forEach((n, i) => n.children?.forEach((c) => parts[i].add(parts[c]))); const scene = new THREE.Group(); for (const i of json.scenes[0].nodes) scene.add(parts[i]);
  return { rig: createRig(scene), node: (name) => parts.find((o) => o.name === name) };
}
const all = (o, f) => { const s = new Set(); o.traverse((x) => { const v = f(x); for (const q of [].concat(v ?? [])) s.add(q); }); return [...s]; };
const materials = (o) => all(o, (x) => (x.isMesh ? x.material : null)), lights = (o) => all(o, (x) => (x.isLight ? x : null)).length;
const compiled = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh; };
const fly = (on = {}) => ({ rotor: { rpm: 1, collective: .4, cyclicX: 0, cyclicY: 0, pedal: 0 }, airspeed: 40, canopy: 0, onGround: false, gearCompression: [0, 0, 0], lights: { nav: true, beacon: true, strobe: true, landing: false, ...on } });

test('by day no material is touched and both red lamps flash as they always did', { skip }, () => {
  const { rig, node } = model(); let both = 0;
  for (let i = 0; i < 220; i++) { rig.update(.01, fly()); const [a, b] = ['top', 'bottom'].map((k) => node(`light_beacon_${k}`).children.find((c) => c.isSprite).visible); assert.equal(a, b); both += a; }
  assert.ok(both > 20); for (const m of materials(rig.object)) { assert.ok(!/^night/.test(m.customProgramCacheKey()), m.name); if (NIGHT_SKIN.skin.test(m.name)) assert.equal(m.onBeforeCompile, PLAIN.onBeforeCompile); }
});

test('at night its skin carries the air and its lamps; lenses, panes and the cabin do not; the scene gets no light', { skip }, () => {
  const { rig } = model(); rig.update(.01, fly()); const n = lights(rig.object); rig.nightLamps(); rig.nightLamps(); rig.update(.01, fly({ beacon: false, strobe: false }));
  assert.equal(lights(rig.object), n); const mats = materials(rig.object), skin = mats.filter((m) => m.customProgramCacheKey() === 'night-uh60'); assert.deepEqual(skin.map((m) => m.name).sort(), ['hull', 'parts']);
  for (const m of mats) if (NIGHT_SKIN.leave.test(m.name)) assert.ok(!/^night/.test(m.customProgramCacheKey()), m.name);
  for (const m of skin) {
    const sh = compiled(m), at = (k) => sh.fragmentShader.indexOf(k), glow = sh.uniforms.uGlow.value; assert.equal(sh.vertexShader, THREE.ShaderLib.physical.vertexShader); assert.doesNotMatch(sh.fragmentShader, /NaN|undefined|\[object/);
    assert.ok(at('uNightSky') > 0 && at('uGlow.x + uGlow.y') > at('#include <emissivemap_fragment>')); assert.equal(sh.fragmentShader.split('uniform vec3 uGlow;').length, 2, 'once');
    assert.deepEqual(glow.toArray(), [1, 0, 0]); rig.update(.01, fly({ nav: false, beacon: false, strobe: false })); assert.deepEqual(glow.toArray(), [0, 0, 0], 'out with their switch'); rig.update(.01, fly({ beacon: false, strobe: false }));
  }
});

test('on its wheels its dark paint takes more of the light from the pavement than a jet does, in the air none', { skip }, () => {
  const { rig } = model(); rig.nightLamps(); const run = (onGround) => { for (let i = 0; i < 200; i++) rig.update(.01, { ...fly(), onGround }); return sh.uniforms.uNightGround.value.x; }, sh = compiled(materials(rig.object).find((m) => m.name === 'hull'));
  const air = run(false), down = run(true); assert.ok(NIGHT_SKIN.look.field > 1); assert.ok(Math.abs(down - air - FIELD.ground[0] * NIGHT_SKIN.look.field) < 1e-6, `${air} ${down}`); assert.equal(run(false), air);
});

test('the red lamps flash by turns (TM 1-1520-237-10, 2.73), each with its own light on the skin', { skip }, () => {
  const { rig, node } = model(); rig.nightLamps(); const glow = compiled(materials(rig.object).find((m) => m.name === 'hull')).uniforms.uGlow.value, seen = [0, 0];
  let was = false; const lit = [];
  for (let i = 0; i < 1020; i++) {
    rig.update(.01, fly()); const on = ['top', 'bottom'].map((k) => node(`light_beacon_${k}`).children.find((c) => c.isSprite).visible);
    assert.ok(!(on[0] && on[1]), 'never both'); assert.deepEqual([glow.y, glow.z], on.map(Number)); on.forEach((x, k) => { seen[k] += x; }); if (on[0] && !was) lit.push(i); was = on[0];
  }
  const gaps = lit.slice(1).map((x, i) => (x - lit[i]) / 100); assert.ok(gaps.length >= 4 && gaps.every((g) => Math.abs(g - FLASH) < .02), gaps); assert.ok(60 / FLASH >= 30 && 60 / FLASH <= 40, 'a minute');
  assert.ok(seen[0] >= 24 && seen[1] >= 24, seen);
});

test('its lamps hang at their lenses, and a pixel finds its place far from the map\'s origin', { skip }, () => {
  const { rig, node } = model(), o = rig.object, near = (name, p, r) => { o.updateMatrixWorld(true); const d = o.worldToLocal(node(name).getWorldPosition(new THREE.Vector3())).distanceTo(new THREE.Vector3(...p)); assert.ok(d < r, `${name} ${d}`); };
  const [x, y, z] = LAMPS.nav.at; near('light_nav_R', [x, y, z], .25); near('light_nav_L', [-x, y, z], .25); near('light_beacon_top', LAMPS.top.at, .25); near('light_beacon_bottom', LAMPS.bottom.at, .25);
  assert.ok(LAMPS.nav.left[0] > 5 * LAMPS.nav.left[1] && LAMPS.nav.right[1] > 2 * LAMPS.nav.right[0], 'red on the left, green on the right');
  rig.nightLamps(); const hull = materials(o).find((m) => m.name === 'hull'), sh = compiled(hull), cam = new THREE.PerspectiveCamera(), at = new THREE.Vector3(...LAMPS.top.at);
  o.position.set(-312000, 4100, 287000); o.rotation.set(.3, 2, -.7); o.updateMatrixWorld(true); cam.position.copy(o.position).add(new THREE.Vector3(9, 3, -14)); cam.lookAt(o.position); cam.updateMatrixWorld(true); hull.onBeforeRender(null, null, cam);
  const rounded = new THREE.Matrix4().fromArray([...new Float32Array(sh.uniforms.uGlowRig.value.elements)]);      // (as the graphics card gets it)
  assert.ok(at.clone().applyMatrix4(rounded).distanceTo(at.clone().applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse)) < 1e-4);
});

test('from behind its skin and its position lights stand out as the jets\' do, from the side they do not', { skip }, () => {
  const { rig, node } = model(), o = rig.object; rig.nightLamps(); const hull = materials(o).find((m) => m.name === 'hull'), sh = compiled(hull), cam = new THREE.PerspectiveCamera(), red = node('light_nav_L').children.find((c) => c.isSprite);
  o.position.set(4000, 900, -7000); o.rotation.set(.2, 1.1, -.4); o.updateMatrixWorld(true); const { look } = NIGHT_SKIN; assert.equal(look.edge, .2);
  const from = (...p) => { cam.position.set(...p).applyMatrix4(o.matrixWorld); cam.lookAt(o.position); cam.updateMatrixWorld(true); hull.onBeforeRender(null, null, cam); rig.update(.01, fly()); return [...sh.uniforms.uNightView.value.toArray(), red.scale.x]; };
  const [a, b, , size] = from(20, 0, 0), [k, sheen, , big] = from(0, 4, 20); assert.deepEqual([a, b], [1, 0]); assert.ok(Math.abs(k - look.rear) < 1e-6 && Math.abs(sheen - REAR.rim + 1) < 1e-6 && Math.abs(big / size - REAR.halo) < 1e-6); assert.equal(from(20, 0, 0)[3], size); const white = node('light_tail').children.find((c) => c.isSprite), own = white.scale.x; from(0, 4, 20); assert.equal(white.scale.x, own, 'the nearest one does not hide the pylon');
});

test('green strips on the horizontal stabilator too: they move with it and go out with the position lights', { skip }, () => {
  const { rig, node } = model(); assert.equal(rig.object.getObjectByName('night_strips'), undefined); rig.nightLamps(); const s = rig.object.getObjectByName('night_strips'), c = s.material.color; assert.equal(s.parent, node('ctl_stabilator')); assert.equal(s.geometry.attributes.position.count, 8); assert.ok(c.g > 2 * c.r && c.g > 2 * c.b);
  rig.update(.01, fly()); assert.equal(s.visible, true); rig.update(.01, fly({ nav: false })); assert.equal(s.visible, false);
});

test('the cockpit: its lamps in the cabin, the warning captions out, the printed plates in a program of their own', () => {
  const cabin = new THREE.Group(), map = new THREE.Texture(), mats = ['int_panel', 'ck_labels', 'crew'].map((name) => new THREE.MeshStandardMaterial({ name, map })); for (const m of mats) cabin.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
  const burn = nightCockpit(cabin, { object: new THREE.Group(), eye: { pilot: new THREE.Vector3(.52, .32, -3.07) } }, NIGHT); nightCaptions(cabin); nightCaptions(cabin); burn(1);
  const [panel, print, crew] = mats.map((m) => ({ key: m.customProgramCacheKey(), ...compiled(m) })), cut = 'totalEmissiveRadiance *= 0.06';
  assert.notEqual(print.key, panel.key); assert.notEqual(print.key, crew.key); assert.equal(panel.key === crew.key, panel.fragmentShader === crew.fragmentShader, 'one name, one text'); assert.equal(print.fragmentShader.split(cut).length, 2, 'once'); assert.ok(!panel.fragmentShader.includes(cut) && !crew.fragmentShader.includes(cut));
  assert.ok(print.fragmentShader.indexOf(cut) < print.fragmentShader.indexOf('diffuseColor.rgb * ckLight'), 'the lamps still fall on them'); for (const p of [panel, print, crew]) assert.equal(p.uniforms.uCkNight.value, 1);
  // cabin: from the copilot's door to the pilot's, floor to overhead panel, around the pilot's eye
  for (const l of [...NIGHT.lamps, NIGHT.fill]) for (const p of [l.from ?? l.at, l.to ?? l.at]) assert.ok(p[0] > -1.5 && p[0] < .45 && p[1] > -.7 && p[1] < .45 && p[2] > -.9 && p[2] < .4, JSON.stringify(p));
  assert.ok(NIGHT.fill.color[1] > NIGHT.fill.color[0] && NIGHT.fill.color[2] > NIGHT.fill.color[0] && CABIN.color[0] < CABIN.color[1], 'blue-green');
});
