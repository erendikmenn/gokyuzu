import assert from 'node:assert/strict';
import { BoxGeometry, Frustum, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { createRig } from '../src/aircraft/b737/model.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';

// The lights create unmounted canvas textures. No DOM or WebGL is needed.
const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const group = (parent, name) => {
  const g = new Group();
  g.name = name;
  parent.add(g);
  return g;
};
function pair(parent, prefix, x) {
  for (let i = 0; i < 2; i++) {
    const o = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshBasicMaterial());
    o.position.set(x, i * 0.14, 0.1);
    o.name = prefix + i;
    parent.add(o);
  }
}
const all = new Frustum();
all.planes.forEach(p => { p.constant = 100; });
const none = all.clone();
none.planes[0].constant = -100;
function collect(root, frustum = all) {
  const list = [];
  root.traverseVisible(o => {
    if (o.isMesh && o.castShadow && o.intersectsFrustum(frustum)) list.push(o);
  });
  return list;
}
function points(meshes) {
  const result = [], v = new Vector3();
  for (const m of meshes) {
    const { index, attributes } = m.geometry;
    for (let i = 0; i < index.count; i++) {
      v.fromBufferAttribute(attributes.position, index.getX(i)).applyMatrix4(m.matrixWorld);
      result.push(v.toArray().map(x => Math.round(x * 1e5)).join(','));
    }
  }
  return result.sort();
}
function fixture(search = '') {
  globalThis.location = { search };
  const shadowMap = { enabled: true, render: collect };
  setShadowRenderer({ shadowMap });
  const root = new Group(), deck = new Group();
  pair(root, 'shell', -2);
  const rig = createRig(root);
  const interior = group(deck, 'interior');
  const cabin = group(interior, 'interior_cabin');
  pair(cabin, 'seat', 0);
  pair(interior, 'screen_', 0.2);
  pair(interior, 'lining', 0.8);
  const col = group(interior, 'yoke_col_L'), wheel = group(col, 'yoke_L');
  const lever = group(interior, 'lever_thrust_1');
  pair(col, 'column', -0.5);
  pair(wheel, 'wheel', -0.15);
  pair(lever, 'lever', 0.4);
  const setup = node => node.traverse(o => { if (o.isMesh) o.castShadow = true; });
  setup(root);
  assert.equal(rig.cockpitShadowProxies().length, 0);
  rig.attachCockpit(deck);
  setup(deck);
  rig.setView('cockpit');
  return { rig, root, deck, cabin, col, wheel, lever, shadowMap };
}

for (const search of ['?acshadow=0', '?deckshadow=0', '?shadows=0']) {
  const { rig, deck, shadowMap } = fixture(search);
  rig.shadowProxies();
  assert.equal(rig.cockpitShadowProxies().length, 0);
  assert.equal(shadowMap.render(deck).length, 10);
}
const other = fixture();
setShadowRenderer({ isWebGPURenderer: true, shadowMap: other.shadowMap });
assert.equal(other.rig.cockpitShadowProxies().length, 0);
const { rig, root, deck, cabin, col, wheel, lever, shadowMap } = fixture();
shadowMap.enabled = false;
assert.equal(rig.cockpitShadowProxies().length, 0);
shadowMap.enabled = true;
assert.equal(rig.shadowProxies().length, 1, 'enabling shadows after loading does not double-batch the deck');
const made = rig.cockpitShadowProxies();
assert.deepEqual(new Set(made.map(m => m.parent)), new Set([col, wheel, lever, deck.children[0]]));
assert.ok(!cabin.visible && cabin.children.every(o => !o.userData.shadowProxy));
assert.equal(rig.cockpitShadowProxies().length, 0);
assert.equal(rig.shadowProxies().length, 0);
for (const f of [-0.7, 0, 0.8]) {
  rig.setView('exterior');
  assert.equal(shadowMap.render(deck).length, 0);
  rig.setView('cockpit');
  rig.update(1 / 60, { elevator: f, aileron: -f, engines: [{ throttle: Math.abs(f) }] });
  root.updateMatrixWorld(true);
  const original = collect(deck);
  assert.equal(original.length, 10);
  assert.equal(shadowMap.render(deck, none).length, 0);
  const grouped = shadowMap.render(deck);
  assert.equal(grouped.length, 6, 'static lining stays in its original draws');
  assert.deepEqual(points(grouped), points(original), 'all transformed triangles stay on the same pivot');
  wheel.children[0].visible = false;
  assert.deepEqual(points(shadowMap.render(deck)), points(collect(deck)), 'fallback when a member is hidden');
  wheel.children[0].visible = true;
}
setShadowRenderer(null);
console.log('PASS B737 detailed cockpit shadow batches and moving controls');
