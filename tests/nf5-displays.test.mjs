import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRig, model } from '../src/aircraft/nf5/model.js';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { createFlightState } from '../src/avionics/core.js';

test('late attachment derives planar glass UVs, registers both screens and reuses them on the full rig', () => {
  const rig = createRig(new THREE.Group());
  assert.deepEqual(model.displays, { screen_hud: 'nf5.hud', screen_instruments: 'nf5.instruments' });
  assert.deepEqual(rig.screens, {});
  rig.setView('cockpit');
  const interior = new THREE.Group(); interior.name = 'interior';
  const outline = [[-73, 0], [73, 0], [84, 12], [84, 97], [70, 112], [-70, 112], [-84, 97], [-84, 12]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(
    outline.flatMap(([x, h]) => [x / 1000, 0.875 + h / 1000, -2.886 - 0.52 * h / 1000]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  const glass = new THREE.Mesh(geo); glass.name = 'hud_glass';
  const lenses = new THREE.Mesh(); lenses.name = 'gauge_glass';
  interior.add(glass, lenses);
  const scene = new THREE.Group(); scene.add(interior);
  rig.attachCockpit(scene);
  assert.ok(rig.cockpitReady && interior.visible);
  const { screen_hud: hud, screen_instruments: panel } = rig.screens;
  assert.deepEqual(Object.keys(rig.screens).sort(), Object.keys(model.displays).sort());
  assert.equal(hud.parent, glass);
  assert.equal(glass.geometry.attributes.uv, undefined);
  assert.deepEqual(hud.geometry.index.array, geo.index.array);
  const uv = hud.geometry.attributes.uv;
  for (const [i, [x, h]] of outline.entries()) {
    assert.ok(Math.abs(uv.getX(i) - (x + 84) / 168) < 1e-6);
    assert.ok(Math.abs(uv.getY(i) - h / 112) < 1e-6);
  }
  assert.equal(panel.geometry.index.count, 6);
  assert.equal(panel.parent, interior);
  const full = createRig(new THREE.Group());
  full.attachCockpit(scene);
  assert.equal(full.screens.screen_hud, hud);
  assert.equal(full.screens.screen_instruments, panel);
  const visibleScreens = () => {
    const names = [];
    full.object.traverseVisible(o => { if (Object.hasOwn(model.displays, o.name)) names.push(o.name); });
    return names.sort();
  };
  assert.deepEqual(visibleScreens(), []);
  full.setView('cockpit');
  assert.deepEqual(visibleScreens(), Object.keys(model.displays).sort());
});

// Record actual drawing commands, rejecting non-finite coordinates and unbalanced canvas state.
function draw(type, changes, night = 0) {
  const def = DISPLAY_SPECS[type], ops = [], g = {};
  let depth = 0;
  for (const op of ['beginPath', 'moveTo', 'lineTo', 'closePath', 'clip', 'fill', 'stroke', 'arc',
    'fillText', 'fillRect', 'translate', 'scale', 'rotate', 'save', 'restore']) {
    g[op] = (...args) => {
      if (op === 'save') depth++;
      if (op === 'restore') assert.ok(--depth >= 0);
      assert.ok(args.every(v => typeof v !== 'number' || Number.isFinite(v)), op);
      ops.push([op, ...args]);
    };
  }
  def.create({ ...def, opts: {} })(g, { ...createFlightState(), ...changes }, { world: { environment: { night } } });
  assert.equal(depth, 0);
  return ops;
}

test('HUD projects flight path and horizon at the narrow glass scale, and signals an off-glass path', () => {
  const type = 'nf5.hud', def = DISPLAY_SPECS[type];
  const elevation = (y, z) => Math.atan2(y - 0.95, -2.03 - z) * 180 / Math.PI;
  assert.ok(Math.abs(def.fovDeg - (elevation(0.987, -2.94424) - elevation(0.875, -2.886))) < 0.02);
  assert.ok(Math.abs(def.boresight - (0.987 - 0.95) / 0.112) < 0.001);
  const fpm = ops => ops.find(([op, , , r]) => op === 'arc' && r === 4.2);
  const level = fpm(draw(type, {}));
  const climb = fpm(draw(type, { pitch: 2, fpa: 1 }));
  assert.equal(level[1], def.vw / 2);
  assert.equal(level[2], def.vh * def.boresight);
  assert.ok(Math.abs(climb[2] - level[2] - def.vh / def.fovDeg) < 1e-6);
  const banked = fpm(draw(type, { pitch: 2, fpa: 1, roll: 90 }, 1));
  assert.ok(banked[1] > level[1]);
  assert.equal(banked[2], level[2]);
  assert.equal(fpm(draw(type, { pitch: 25 })), undefined);
});

test('seven analog faces fit on one 10 Hz texture and each instrument responds to its flight input', () => {
  const type = 'nf5.instruments', def = DISPLAY_SPECS[type];
  assert.equal(def.hz, 10);
  assert.ok(def.size <= 512);
  const level = draw(type, {});
  for (const [field, value] of Object.entries({ ias: 160, pitch: 4, roll: 15, alt: 3210, hdgMag: 42, vs: -1500, aoa: 6, g: 2.5 })) {
    assert.notDeepEqual(draw(type, { [field]: value }), level, field);
  }
  assert.equal(level.filter(([op]) => op === 'scale').length, 7);
  assert.ok(draw(type, { alt: 3210 }, 1).some(([op, s]) => op === 'fillText' && s === '03210'));
});
