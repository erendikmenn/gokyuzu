import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera } from 'three';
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

// Far lights keep a least size on the screen, whatever the zoom: the tower camera watches from 5 km through half a degree.
{
  const shell = new Group(); node(shell, 'light_strobe_L', [0, 0, 0], null);
  const lamp = createRig(shell).object.getObjectByName('light_strobe_L_glow'), share = (fov, d) => {
    const cam = new PerspectiveCamera(fov, 1.8, 1, 1e5); cam.position.set(0, 0, d); cam.updateProjectionMatrix(); lamp.onBeforeRender(null, null, cam);
    return lamp.scale.x / (2 * d * Math.tan(fov * Math.PI / 360));   // of the picture's height
  };
  assert.ok(Math.abs(share(60, 5000) - 0.0052) < 1e-4, 'the plain view from afar, as before');
  assert.ok(share(4, 5000) < 0.012, 'zoomed in: the lamp itself, not a ball of 30 m');
  assert.equal(lamp.scale.x, 4, 'its own size');
  share(60, 100); assert.equal(lamp.scale.x, 4);
}
