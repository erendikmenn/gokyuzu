import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { createRig } from '../src/aircraft/a320neo/model.js';

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.location = { search: '' };
function node(parent, name, at, mat) {
  const o = mat ? new Mesh(new BoxGeometry(0.05, 0.05, 0.05), mat) : new Group();
  o.name = name;
  o.position.set(...at);
  parent.add(o);
  return o;
}
const state = (o) => ({ onGround: false, gear: 0, flaps: 0, slats: 0, ...o, engines: [{}, {}] });

// Logo lights and cabin windows: nothing by day, at night only with the slats out or the wheels on the ground, in the current paint.
const paint = new MeshStandardMaterial({ name: 'tail' });
const build = (nightK) => {
  const shell = new Group(), world = new Group();
  const fin = node(shell, 'fin', [0, 0, 0], paint);
  fin.geometry = new BoxGeometry(0.3, 6, 5).translate(0, 5, 17);
  node(shell, 'ctl_rudder', [0, 5, 18], paint);
  node(shell, 'light_logo_L', [-4.2, 1.4, 18.4], null); node(shell, 'light_logo_R', [4.2, 1.4, 18.4], null);
  node(shell, 'cabin_glow', [2, 0, 0], new MeshStandardMaterial());
  const rig = createRig(shell);
  world.userData.nightK = nightK;
  world.add(rig.object);
  return { rig, see(o) { rig.update(1 / 60, state(o)); return ['fin_logo', 'ctl_rudder_logo', 'cabin_glow'].map((n) => rig.object.getObjectByName(n).visible); } };
};
assert.deepEqual(build(0).see({ onGround: true, slats: 1, lights: { nav: true } }), [false, false, false], 'day');
const { rig, see } = build(1);
assert.deepEqual(see({ onGround: true, lights: { nav: true } }), [true, true, true]);
assert.deepEqual(see({ onGround: true, lights: {} }), [false, false, true]);
assert.deepEqual(see({ lights: { nav: true } }), [false, false, true], 'clean wing in flight');
const livery = { isTexture: true };
paint.map = livery;
see({ onGround: true, lights: { nav: true } });
const glow = rig.object.getObjectByName('fin_logo');
assert.equal(glow.material.map, livery, 'the paint of the livery');
assert.ok(Math.max(...glow.geometry.attributes.color.array) > 0.1 && glow.castShadow === false);
console.log('PASS A320 at night: lit cabin windows, logo lights by the rule of the NAV & LOGO switch');
