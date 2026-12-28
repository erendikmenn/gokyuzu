import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import { createLandDepth } from '../src/world-sf/cloud-land.js';
import { installCloudStage } from '../src/world-sf/cloud-stage.js';

const group = (parent, name) => {
  const root = new Group();
  root.name = name;
  parent.add(root);
  return root;
};
const patch = (parent, name) => {
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ transparent: true }));
  mesh.name = name;
  mesh.material.name = 'sf-terrain';
  parent.add(mesh);
  return mesh;
};
const scene = new Scene(), camera = new PerspectiveCamera();
const world = group(scene, 'world-terrain'), base = group(world, 'global-surface');
const grid = patch(base, 'grid');
grid.frustumCulled = false; // the shader places the visible vertices
const region = group(world, 'native-region-tr'), local = group(region, 'sf-terrain');
region.position.x = 372;
const tile = patch(local, 'tile');
tile.position.x = -163;
patch(group(world, 'world-details'), 'unrelated');
const sky = group(scene, 'sf-sky-dome'), aircraft = group(scene, 'rig');
const rain = patch(scene, 'rain'), clouds = patch(scene, 'clouds');
rain.userData.on = true;
let sort, under = true, order;
const renderer = {
  info: { autoReset: false }, shadowMap: { autoUpdate: false },
  setRenderTarget() {}, getRenderTarget() { return null; }, clear() {},
  getDrawingBufferSize: v => v.set(56, 12),
  setTransparentSort(fn) { sort = fn; },
  render() {
    order = [aircraft, clouds, grid, rain, sky].map(object => ({ object })).sort(sort).map(i => i.object.name);
  },
};
installCloudStage({ renderer, scene, camera, enabled: () => true, prepare() {},
  mesh: clouds, rain, below: () => under });
renderer.render(scene, camera);
assert.deepEqual(order, ['sf-sky-dome', 'clouds', 'grid', 'rain', 'rig']);
under = false;
renderer.render(scene, camera);
assert.deepEqual(order, ['sf-sky-dome', 'grid', 'rain', 'clouds', 'rig']);

// Only visible ground owns the mountain depth pass. Handover can briefly
// require both surfaces. Never mirror city geometry or stale region tiles.
let seen = [], dropped = 0;
const stage = { width: 56, height: 12, renderer, draw(s) { seen = [...s.children]; } };
const cut = createLandDepth({ stage, terrain: world });
function check(...expected) {
  cut.render(camera);
  assert.equal(seen.length, expected.length);
  for (const o of expected) assert.ok(seen.find(t => t.geometry === o.geometry));
}
region.visible = false;
check(grid);
assert.equal(seen[0].frustumCulled, false);
seen[0].material.addEventListener('dispose', () => dropped++);
region.visible = true;
check(grid, tile);
assert.equal(seen[1].matrixWorld.elements[12], 209);
base.visible = false;
check(tile);
assert.equal(dropped, 1);
local.visible = false;
check();
cut.release();
local.visible = true;
const original = createLandDepth({ stage, terrain: local });
original.render(camera);
assert.equal(seen.length, 1);
assert.equal(seen[0].geometry, tile.geometry);
original.release();
console.log('PASS rain over the World plane, native and global depth during transitions, direct regional depth');
