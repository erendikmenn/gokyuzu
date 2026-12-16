import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight } from 'three';
import { createRig } from '../src/aircraft/a320neo/model.js';
import { prepareDaylightDeck } from '../src/aircraft/deck-daylight.js';

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

function mesh(name, mat) {
  const part = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: mat || name }));
  part.name = name;
  return part;
}

for (const upgraded of [true, false]) {
  const shell = new Group(), deck = new Group();
  const wipers = mesh('wipers'), lite = mesh('interior_lite');
  shell.add(wipers, lite);
  const rig = createRig(shell);
  rig.setView('cockpit');
  assert.ok(lite.visible && wipers.visible, 'exterior alone while the detailed deck loads');
  deck.name = 'interior';
  const lamps = mesh('light_gear_down');
  if (upgraded) {
    deck.userData.parkedWipers = true;
    deck.add(lamps);
  }
  rig.attachCockpit(deck);
  assert.equal(rig.illuminateCockpit, undefined, 'legacy assets keep the default host lighting');
  assert.ok(deck.visible && !lite.visible);
  assert.equal(wipers.visible, !upgraded, 'old and new interiors keep exactly one pair');
  rig.setView('exterior');
  assert.ok(lite.visible && wipers.visible && !deck.visible);
  rig.setView('cockpit');
  assert.equal(wipers.visible, !upgraded);
  for (const gear of [0, .5, 1, .5, 0]) {
    rig.update(1 / 60, { gear });
    if (upgraded) assert.equal(lamps.visible, gear === 1, 'only illuminate after deployment');
  }
}

// Daytime FPV reuses the low night light mount. Keep the exterior's
// power, original position and aiming angle when switching back.
{
  const shell = new Group(), deck = new Group(), nose = new Group();
  nose.name = 'contact_nose';
  nose.position.set(0, -4.2, -11.8);
  shell.add(nose);
  const rig = createRig(shell), beam = rig.object.getObjectByName('landing_spot');
  const origin = beam.position.clone(), aim = beam.target.position.clone().sub(origin);
  rig.setView('cockpit');
  rig.attachCockpit(deck);
  rig.update(1 / 60, { gear: 1, lights: { landing: true } });
  const power = beam.intensity;
  assert.ok(power > 0 && beam.position.y < -2 && beam.position.z < -12);
  assert.ok(beam.target.position.clone().sub(beam.position).distanceTo(aim) < 1e-10);
  rig.setView('exterior');
  assert.deepEqual(beam.position.toArray(), origin.toArray());
  assert.equal(beam.intensity, power);
  rig.setView('cockpit');
  assert.ok(beam.position.y < -2);
}

for (const cinema of [false, true]) {
  const deck = new Group();
  deck.name = 'interior';
  const panel = mesh('ck_panelsA', 'ck_panelA_baked');
  const screen = mesh('screen_nd_capt');
  const light = new PointLight();
  deck.add(panel, mesh('ck_panelsB', 'ck_panelB_baked'), mesh('ck_shell', 'ck_shell_baked'),
    mesh('ck_static_ck_dome'), mesh('ck_switches'), screen);
  let original;
  for (const role of ['stand-in', 'full']) {
    const rig = createRig(new Group());
    if (cinema) prepareDaylightDeck(deck);
    rig.attachCockpit(deck);
    rig.setView('cockpit');
    const values = () => [light.intensity, ...light.position.toArray(), ...panel.material.color.toArray(),
      panel.material.emissiveIntensity];
    rig.illuminateCockpit(light, 0);
    const day = values();
    if (role === 'stand-in') original = day;
    else assert.deepEqual(day, original, 'the previous hand-off must not compound the daylight finish');
    rig.setView('exterior');
    rig.illuminateCockpit(light, 0);
    assert.equal(light.intensity, 0);
    rig.setView('cockpit');
    rig.illuminateCockpit(light, 0);
    assert.deepEqual(values(), day);
    rig.illuminateCockpit(light, .5);
    const mid = values();
    rig.illuminateCockpit(light, 1);
    assert.ok(light.intensity < mid[0] && mid[0] < day[0]);
    assert.ok(panel.material.emissiveIntensity > mid.at(-1) && mid.at(-1) > day.at(-1));
    assert.equal(screen.material.color.getHex(), 0xffffff);
    assert.equal(screen.material.emissiveIntensity, 1);
    assert.equal(rig.screens.screen_nd_capt, screen);
  }
}
console.log('PASS A320 deck hand-off, parked wipers, gear annunciators, independent backlight and screen isolation');
