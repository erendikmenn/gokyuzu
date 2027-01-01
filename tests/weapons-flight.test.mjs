// The flight's actual keyboard and touch handlers, merged LODs, and the local flight of a round.
// Run: node tests/weapons-flight.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setupPage, Ev } from './small-dom.mjs';
import { fileURLToPath } from 'node:url';
import { readScene } from '../tools/visual/rig-meshes.mjs';
import { hang, inventory } from '../src/weapons/hang.js';
import { loadedSpec } from '../src/weapons/loaded-spec.js';
import { releasedStores } from '../src/weapons/released.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createInThreadHost } from '../src/sim/host.js';
import clean from '../src/aircraft/f16/spec.js';

const gltf = { scene: await readScene(fileURLToPath(new URL('../src/weapons/models/stores.glb', import.meta.url))) };
setupPage();
const { createWeapons } = await import('../src/weapons/flight.js');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), rig = { object: new THREE.Group() };
const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null, getObstacleHeight: () => -Infinity };
const stores = Object.assign(inventory('f16', 'mk82'), { gltf });
const spec = loadedSpec(clean, stores.flight), simHost = createInThreadHost({ world });
const view = simHost.attach(createFixedWingModel(spec));
const start = { x: 0, z: 0, altitude: 600, speed: 180, heading: 0 };
view.reset(start, world);
const state = { stores, simHost, view, world, rig, def: { spec }, readyAt: 1, cameraRig: {}, navMap: {} };
const group = hang(rig, 'f16', stores.load, gltf);
const indices = group.levels.map(l => l.object.geometry.index.array.slice());
let near = false;
let chart;
state.navMap.setTargeting = handler => { chart = handler; };
const loader = { async loadGLTF(url) { return {scene:await readScene(fileURLToPath(url))}; } };
const weapons = createWeapons({ state, loader, camera, scene, quality: {}, webgl: false, holy: () => near,
  hud: { element: document.body, showMessage() {} }, audio: { play() {} } });
const press = (code = 'Backspace', opts = {}) => window.dispatchEvent(new Ev('keydown', { code, ...opts }));
assert.match(document.body.querySelector('.gkw-select').textContent,/MK 82.*×6/);
const before = stores.text;
for (const key of ['paused','helpVisible','mission','duel','online','unarmed','warming','halted','leaving']) {
  state[key] = true; press(); state[key] = false;
}
state.navMap.isOpen = true; press(); state.navMap.isOpen = false;
view.reset({ ...start, altitude: undefined, speed: 0 }, world);
assert.equal(view.onGround, true);
press();
const warning = document.body.querySelector('.gkw-note');
weapons.update(.1);
assert.equal(warning.hidden, false);
assert.equal(warning.getAttribute('data-tone'), 'caution');
assert.match(warning.textContent, /EMNİYET/);
view.reset(start, world);
press('Backspace', { repeat: true });
press('Backspace', { metaKey: true });
press('Space'); press('Enter');
near = true; press(); near = false;
assert.equal(stores.text, before);
assert.equal(weapons.count, 0);

const mass = view.mass;
press();
assert.equal(view.mass, mass - 241);
assert.equal(weapons.count, 1);
assert.equal(warning.getAttribute('data-tone'), 'info');
assert.match(warning.textContent, /BIRAKILDI/);
assert.equal(stores.selected.count, 5);
assert.equal(view.spec.load.list.find(e => e.station === '3').count, 2);
const bomb = scene.getObjectByName('released_mk82');
assert.ok(bomb.position.x < view.position.x);
const at = bomb.position.clone();
weapons.update(0);
assert.ok(at.equals(bomb.position));
weapons.update(0.1);
assert.ok(bomb.position.y < at.y && bomb.position.z < at.z);
for (const { object } of group.levels) {
  const gone = object.geometry.userData.stores.filter(r => r.saved);
  assert.equal(gone.length, 1);
  const [r] = gone;
  assert.equal(r.model, 'mk82');
  assert.ok(object.geometry.index.array.subarray(r.offset, r.offset + r.count).every(i => i === 0));
}
press('F7');
assert.equal(stores.selected.id, 'aim120c');
document.body.querySelector('.gkw-fire').click();
assert.equal(weapons.count, 2);
assert.equal(stores.selected.count, 1);
const rocket = scene.getObjectByName('released_aim120c');
weapons.update(0.5);
assert.ok(rocket.position.z < -90);
document.body.querySelector('.gkw-select').click();
assert.equal(stores.selected.id, 'aim9x');
press('F7');
assert.match(document.body.querySelector('.gkw-select').textContent,/TOP/);
const held = stores.selected;
press();
press('Backspace',{repeat:true});
assert.equal(stores.gun,477);
weapons.update(.16);
window.dispatchEvent(new Ev('keyup',{code:'Backspace'}));
weapons.update(.2);
assert.equal(stores.gun,468);
assert.equal(stores.selected,held);
press();
state.navMap.isOpen=true;
weapons.update(.1);
state.navMap.isOpen=false;
weapons.update(.25);
assert.equal(stores.gun,465,'closing the map cannot resume firing');
weapons.reset();
assert.equal(stores.gun,480);
assert.equal(warning.hidden, true);
assert.equal(stores.text, before);
assert.equal(weapons.count, 0);
assert.equal(scene.children.length, 0);
assert.equal(view.mass, mass);
group.levels.forEach(({ object }, i) => assert.deepEqual(object.geometry.index.array, indices[i]));
while (stores.selected) press();
weapons.update(1.3);
weapons.update(.01);
assert.match(warning.textContent, /FÜZE VE BOMBALAR TÜKENDİ/);
assert.match(warning.textContent, /F9/);
weapons.reset();
// The chart may be used before takeoff or while the aircraft faces away.
press('F7');
assert.equal(stores.selected.id,'aim120c');
state.navMap.isOpen = true;
assert.ok(chart.available);
assert.equal(await chart.pick(0,2000,()=>false),false,'cancelled chart operation');
assert.ok(await chart.pick(0,2000,()=>true));
assert.equal(stores.selected.id,'mk82');
state.navMap.isOpen = false;
weapons.update(.1);
const marked = weapons.target;
assert.ok(marked && chart.point === marked.point);
marked.model.hurt = true;
assert.ok(marked.model.hurt, 'a chart target also loads the damaged model');
marked.model.hurt = false;
press();
assert.equal(stores.selected.count,6,'do not spend a store on a mark behind us');
press('F7'); weapons.update(.05);
assert.ok(!weapons.target && chart.point === marked.point);
for(let i=0;i<3;i++) press('F7');
weapons.update(.05);
assert.equal(weapons.target,marked);
chart.clear();
assert.ok(!weapons.target && !chart.point);
weapons.reset();
weapons.dispose(); press();
assert.equal(chart,null);
assert.equal(stores.text, before);

// Repeat a full bomb load, then hold the gun past the end of a normal belt.
const practice = state.stores = Object.assign(inventory('f16', 'mk82', false, 'unlimited'), { gltf });
const drill = createWeapons({ state, loader, camera, scene, quality: {}, webgl:false, holy: () => false,
  hud: { element: document.body }, audio: { play() {} } });
for (let i = 0; i < 13; i++) press();
assert.equal(drill.count, 13);
assert.match(document.body.querySelector('.gkw-select').textContent, /MK 82.*∞/);
assert.equal(view.mass, mass);
assert.equal(practice.text, before);
for (let i = 0; i < 3; i++) press('F7');
press();
for (let i = 0; i < 200; i++) drill.update(.05);
window.dispatchEvent(new Ev('keyup', {code:'Backspace'}));
assert.match(document.body.querySelector('.gkw-select').textContent, /TOP.*∞/);
assert.equal(practice.gun, 480);
assert.equal(practice.canRearm, false);
drill.reset();
assert.equal(drill.count, 0);
assert.match(document.body.querySelector('.gkw-select').textContent, /MK 82.*∞/);
drill.dispose();

// A dropped store meets terrain, water or a solid object once. A protected sector stops it without a burst.
for (const kind of ['land', 'water', 'solid', 'protected']) {
  const calls = [], sound = { clunk() {}, update() {}, explosion() { calls.push('sound'); }, clear() {} };
  const fx = { update() {}, clear() {}, groundBurst() { calls.push('land'); }, waterBurst() { calls.push('water'); }, airBurst() { calls.push('solid'); } };
  const track = releasedStores({ scene, fx, sound, holy: (x, z) => kind === 'protected' && z < -10,
    world: { getGroundHeight: () => 585, isWater: () => kind === 'water', hitTest: (x, y, z) => kind === 'solid' && z < -10 } });
  track.launch(stores.take(), view, gltf);
  for (let i = 0; i < 50; i++) track.update(0.1, view, camera, false);
  assert.equal(track.count, 0);
  assert.deepEqual(calls, kind === 'protected' ? [] : [kind, 'sound']);
  assert.equal(scene.children.length, 0);
  track.clear();
}
console.log('PASS flight controls, guards, launch, drop, LODs, impact, protected area, reset and teardown');
