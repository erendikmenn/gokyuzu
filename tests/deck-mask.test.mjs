// Windows draw order and opt-in stencil diagnostic, including state restoration.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installDeckMask } from '../src/core/deck-mask.js';
import { classifyDevice, hardwareD3D11, nearFirst, preferPairedPanels, preferCockpitFlush } from '../src/core/gpu-device.js';
import { resolveQuality } from '../src/core/quality.js';

// near first: every card, Intel's too; ?order=0 is the way back
assert.ok(nearFirst());
globalThis.location = { search: '?order=0' }; assert.ok(!nearFirst()); globalThis.location = { search: '?order=1' }; assert.ok(nearFirst()); delete globalThis.location;
const intel = classifyDevice({ ua: 'Windows NT 10.0 Chrome/155.0', gpu: 'ANGLE (Intel, Intel(R) UHD Graphics (0x00009BC4) Direct3D11 vs_5_0 ps_5_0, D3D11)' });
assert.ok(hardwareD3D11(intel)); assert.ok(!preferCockpitFlush(intel)); assert.ok(!preferPairedPanels(intel, resolveQuality('high', intel), 'b737'));

for (const gpu of ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0)',
                   'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0)']) {
  const d = classifyDevice({ua:'Windows NT 10.0 Chrome/155.0',gpu});
  assert.ok(hardwareD3D11(d));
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
    assert.ok(!hardwareD3D11({...d,...opts}));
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
  const skin = mesh(root, 'skin'), rivets = mesh(root, 'rivets');   // (made before the interior, like the airframe of every aircraft)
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
    draws.push([o.name, o.renderOrder, m.stencilWrite, m.stencilRef, m.stencilWriteMask, m.depthFunc]);
    if (fail && o === house) throw Error('simulated driver error');
  }
  const renderer = {
    getRenderTarget: () => target,
    renderBufferDirect: direct,
    render(s, cam) {
      draws.length = 0;
      this.renderBufferDirect(shadow, s, panel.geometry, panel.material, panel, null);
      for (const o of [panel, glass, house, body, guest, skin, rivets]) this.renderBufferDirect(cam, s, o.geometry, o.material, o, null);
    },
  };
  const trace = installDeckMask(renderer, state, stencil);
  const draw = () => { renderer.render(scene, camera); return draws.map(d => d.slice()); };
  const clean = () => {
    assert.equal(renderer.renderBufferDirect, direct);
    assert.equal(panel.renderOrder, 3);
    for (const o of [panel, glass, house, body, guest, skin, rivets]) {
      assert.equal(o.material.depthFunc, THREE.LessEqualDepth);
      if (o !== panel) assert.equal(o.renderOrder, 0);
      assert.equal(o.material.stencilWrite, false);
      assert.equal(o.material.stencilRef, 0);
      assert.equal(o.material.stencilWriteMask, 255);
      assert.equal(o.material.stencilFunc, THREE.AlwaysStencilFunc);
      assert.equal(o.material.stencilZPass, THREE.KeepStencilOp);
    }
  };
  if (stencil) {
    const rows = draw();
    assert.deepEqual(rows.filter(r => r[2]).map(r => r.slice(0, 5)), [['panel', -2045, true, 1, 1], ['house', 0, true, 0, 0]]);
    assert.equal(rows.find(r => r[0] === 'panel')[1] - rows.find(r => r[0] === 'body')[1], 3, 'preserve the deck and shell draw order');
    assert.deepEqual(rows[2].slice(0, 5), ['visor', 0, false, 0, 255], 'transparent order stays unchanged');
    assert.equal(rows[0][2], false, 'shadow draw must remain unmasked');
    assert.deepEqual([trace.written, trace.tested], [1, 1]);
  } else {
    const rows = draw();
    const at = (n) => rows.slice(1).find(r => r[0] === n);
    assert.equal(at('panel')[1], 3 - 4096);
    assert.ok(rows.every(r => !r[2]), 'sort-only mode leaves the stencil alone');
    // Drawn in the opposite order and only where nearer, the parts keep the pixels at equal depth they had before: the last of
    // skin, rivets, panel, body in three's order (material number) wins.
    const LE = THREE.LessEqualDepth, before = [['skin', LE], ['rivets', LE], ['panel', LE], ['body', LE]];
    const now = ['skin', 'rivets', 'panel', 'body'].map(at).sort((a, b) => a[1] - b[1]).map(r => [r[0], r[5]]);
    const winner = (list) => { let top = null; for (const [n, f] of list) if (!top || f === LE) top = n; return top; };
    for (const some of [['skin', 'panel'], ['skin', 'rivets'], ['rivets', 'panel'], ['panel', 'body'], ['skin', 'body'], ['skin', 'rivets', 'panel'], ['skin', 'rivets', 'panel', 'body']]) {
      const only = (l) => winner(l.filter(([n]) => some.includes(n)));
      assert.equal(only(now), only(before), 'equal depth: ' + some);
    }
    assert.deepEqual(now.map(r => r[0]), ['panel', 'rivets', 'skin', 'body'], 'the interior hides the airframe');
    assert.deepEqual(at('visor').slice(0, 2), ['visor', 0]);
  }
  clean();
  fail = true;
  assert.throws(draw, /simulated driver error/);
  clean();
  fail = false;
  trace.enabled = false;
  const base = draw();
  trace.enabled = true;
  const outside = [[state.cameraRig, 'view', 'exterior'], [state.rig, 'cockpitReady', false], [interior, 'visible', false]];
  if (!stencil) for (const [owner, field, v] of outside) {   // the whole aircraft first, its parts in three's own order
    const prev = owner[field]; owner[field] = v; draw();
    for (const [n, k] of [['skin', -2048], ['panel', 3 - 2048], ['body', -2048], ['house', 0], ['visor', 0]]) assert.equal(draws.slice(1).find(d => d[0] === n)[1], k, field + ': ' + n);
    assert.ok(draws.every(d => d[5] === THREE.LessEqualDepth));
    owner[field] = prev; clean();
  }
  for (const [owner, field, v] of [...(stencil ? [...outside, [state.view, 'onGround', true], [state.view, 'agl', 12]] : []), [state.view, 'crashed', true]]) {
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
  // a part that joined the aircraft while another view was shown is in the list on the way back into the cockpit, and one that joins in the cockpit soon after
  const late = mesh(interior, 'late'), seen = [];
  const onRender = renderer.renderBufferDirect;
  state.cameraRig.view = 'exterior'; draw();
  state.cameraRig.view = 'cockpit';
  renderer.renderBufferDirect = function (cam, s, geometry, m, o) { seen.push(late.renderOrder); return onRender.apply(this, arguments); };
  draw();
  renderer.renderBufferDirect = onRender;
  assert.ok(seen.includes(stencil ? -2048 : -4096), 'a part added later is drawn first as well');
  assert.equal(late.renderOrder, 0);
  const later = mesh(interior, 'later'); let n = 0, k = 0;
  renderer.renderBufferDirect = function (cam, s, geometry, m, o) { k = later.renderOrder; return onRender.apply(this, arguments); };
  while (!k && n < 200) { draw(); n++; }
  renderer.renderBufferDirect = onRender;
  assert.ok(k < 0 && n > 1 && n < 100, 'listed again within 100 frames');
}

fixture(true);
fixture(false);

// a part of the airframe that three drew after the first part of the interior, and before the last, stays in front of the first at equal depth
{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), root = new THREE.Group(), deck = new THREE.Group(); deck.name = 'interior'; root.add(deck); scene.add(root);
  const part = (to) => { const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); to.add(o); return o; };
  part(deck); const body = part(root); part(deck);
  const state = { scene, camera, rig: { object: root, cockpitReady: true }, cameraRig: { view: 'cockpit' }, view: { onGround: false, agl: 120 } };
  let func = 0, order = 0;
  const renderer = { getRenderTarget: () => null, render() { func = body.material.depthFunc; order = body.renderOrder; } };
  installDeckMask(renderer, state, false); renderer.render(scene, camera);
  assert.deepEqual([func, order], [THREE.LessEqualDepth, -2048]);
  // ?order=0: the released rule, the aircraft first from the cockpit in the air and nothing else
  const old = { getRenderTarget: () => null, render() { func = body.material.depthFunc; order = body.renderOrder; } }, lead = () => { old.render(scene, camera); return order; };
  installDeckMask(old, state, false, true);
  assert.equal(lead(), -2048); assert.equal(func, THREE.LessEqualDepth);
  for (const [o, k, v] of [[state.cameraRig, 'view', 'exterior'], [state.view, 'onGround', true], [state.view, 'agl', 12], [state.rig, 'cockpitReady', false], [deck, 'visible', false]]) { const was = o[k]; o[k] = v; assert.equal(lead(), 0, k); o[k] = was; }
  assert.equal(lead(), -2048);
}
// what the order rests on elsewhere: leaves with a depth, and the switch that reaches every part of it
{
  const { prepareTreeMaterial } = await import('../src/world-sf/city_trees.js'), leaf = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false });
  prepareTreeMaterial(leaf, new THREE.BufferGeometry()); assert.ok(leaf.depthWrite && !leaf.transparent);
  globalThis.location = { search: '?order=0' };
  const was = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false }); prepareTreeMaterial(was, new THREE.BufferGeometry()); assert.ok(!was.depthWrite); delete globalThis.location;
  const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  assert.match(main, /hardwareD3D11\(detectDevice\(\)\) && \(nearFirst\(\) \|\| \/GeForce\|Radeon\/i\.test\(detectDevice\(\)\.gpu\)\)/); assert.match(main, /installDeckMask\(renderer, state, false, !nearFirst\(\)\)/);
}
console.log('PASS deck mask scope, rendering order, state restoration and fault recovery');
