// Windows draw order and opt-in stencil diagnostic, including state restoration.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDeckMask } from '../src/core/deck-mask.js';
import { classifyDevice, preferDeckFirst, preferPairedPanels, preferCockpitFlush } from '../src/core/gpu-device.js';
import { resolveQuality } from '../src/core/quality.js';

for (const gpu of ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0)',
                   'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0)']) {
  const d = classifyDevice({ua:'Windows NT 10.0 Chrome/155.0',gpu});
  assert.ok(preferDeckFirst(d));
  assert.equal(preferCockpitFlush(d), gpu.includes('GeForce'));
  assert.ok(!preferCockpitFlush({ ...d, tier: 'entry' }));
  for (const preset of ['low', 'medium', 'high', 'ultra']) {
    const quality = resolveQuality(preset, d);
    assert.equal(preferPairedPanels(d, quality, 'b737'), preset === 'high' && gpu.includes('Radeon'));
    assert.ok(!preferPairedPanels(d, quality, 'a320neo'));
  }
  for (const override of [{os:'mac'}, {kind:'phone'}, {kind:'tablet'}, {engine:'gecko'}, {tier:'software'}]) {
    assert.ok(!preferPairedPanels({...d,...override}, {id:'high', deviceClass:'integrated'}, 'b737'));
  }
  for (const opts of [{os:'mac'}, {kind:'phone'}, {kind:'tablet'}, {engine:'gecko'},
    {tier:'software'}, {gpu:''}, {gpu:gpu.replace('Direct3D11','Vulkan')}]) {
    assert.ok(!preferDeckFirst({...d,...opts}));
    assert.ok(!preferCockpitFlush({...d,...opts}));
  }
}

function fixture(stencil) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), shadow = new THREE.OrthographicCamera();
  const root = new THREE.Group(), interior = new THREE.Group(), city = new THREE.Group();
  city.name = 'city';
  interior.name = 'interior';
  scene.add(root, city);
  root.add(interior);
  function mesh(parent, name, options = {}) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(options));
    o.name = name;
    parent.add(o);
    return o;
  }
  const panel = mesh(interior, 'panel'), glass = mesh(interior, 'visor', { transparent: true });
  const body = mesh(root, 'body'), house = mesh(city, 'house'), guest = mesh(scene, 'online');
  panel.renderOrder = 3;
  const state = {
    scene, camera, rig: { object: root, cockpitReady: true }, def: { id: 'a320neo' },
    cameraRig: { view: 'cockpit' }, view: { onGround: false, agl: 120 },
  };
  let target = null, fail = false;
  const draws = [];
  function direct(cam, s, geometry, m, o) {
    draws.push([o.name, o.renderOrder, m.stencilWrite, m.stencilRef, m.stencilWriteMask]);
    if (fail && o === house) throw Error('simulated driver error');
  }
  const renderer = {
    getRenderTarget: () => target,
    renderBufferDirect: direct,
    render(s, cam) {
      draws.length = 0;
      this.renderBufferDirect(shadow, s, panel.geometry, panel.material, panel, null);
      for (const o of [panel, glass, house, body, guest]) this.renderBufferDirect(cam, s, o.geometry, o.material, o, null);
    },
  };
  const trace = installDeckMask(renderer, state, stencil);
  const draw = () => { renderer.render(scene, camera); return draws.map(d => d.slice()); };
  const clean = () => {
    assert.equal(renderer.renderBufferDirect, direct);
    assert.equal(panel.renderOrder, 3);
    for (const o of [panel, glass, house, body, guest]) {
      assert.equal(o.material.stencilWrite, false);
      assert.equal(o.material.stencilRef, 0);
      assert.equal(o.material.stencilWriteMask, 255);
      assert.equal(o.material.stencilFunc, THREE.AlwaysStencilFunc);
      assert.equal(o.material.stencilZPass, THREE.KeepStencilOp);
    }
  };
  if (stencil) {
    const rows = draw();
    assert.deepEqual(rows.filter(r => r[2]), [['panel', -2045, true, 1, 1], ['house', 0, true, 0, 0]]);
    assert.equal(rows.find(r => r[0] === 'panel')[1] - rows.find(r => r[0] === 'body')[1], 3, 'preserve the deck and shell draw order');
    assert.deepEqual(rows[2], ['visor', 0, false, 0, 255], 'transparent order stays unchanged');
    assert.equal(rows[0][2], false, 'shadow draw must remain unmasked');
    assert.deepEqual([trace.written, trace.tested], [1, 1]);
  } else {
    const rows = draw();
    assert.equal(rows[1][1], -2045);
    assert.ok(rows.every(r => !r[2]), 'sort-only mode leaves the stencil alone');
  }
  clean();
  fail = true;
  assert.throws(draw, /simulated driver error/);
  clean();
  fail = false;
  trace.enabled = false;
  const base = draw();
  trace.enabled = true;
  for (const [owner, field, v] of [[state.cameraRig, 'view', 'exterior'], [state.rig, 'cockpitReady', false],
    [interior, 'visible', false], [state.view, 'crashed', true],
    [state.view, 'onGround', true], [state.view, 'agl', 12]]) {
    const prev = owner[field];
    owner[field] = v;
    assert.deepEqual(draw(), base, 'bypass for ' + field + '=' + v);
    owner[field] = prev;
  }
  target = {};
  assert.deepEqual(draw(), base, 'offscreen render');
  target = null;
  for (const id of ['b737', 'kaan', 'uh60']) {   // every aircraft: the fighters' cockpits fill half the picture too
    state.def.id = id;
    assert.notDeepEqual(draw(), base, id);
    clean();
  }
  // a part that joined the aircraft while another view was shown is in the list again on the way back into the cockpit
  const late = mesh(interior, 'late'), seen = [];
  const onRender = renderer.renderBufferDirect;
  state.cameraRig.view = 'exterior'; draw();
  state.cameraRig.view = 'cockpit';
  renderer.renderBufferDirect = function (cam, s, geometry, m, o) { seen.push(late.renderOrder); return onRender.apply(this, arguments); };
  draw();
  renderer.renderBufferDirect = onRender;
  assert.ok(seen.includes(-2048), 'a part added later is drawn first as well');
  assert.equal(late.renderOrder, 0);
}

fixture(true);
fixture(false);
console.log('PASS deck mask scope, rendering order, state restoration and fault recovery');
