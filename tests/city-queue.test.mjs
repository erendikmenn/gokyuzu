// Keep mesh requests for the previous camera off the network. One loader
// and a delayed response expose pending work after leaving the local pack.
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { net, seconds, cityFiles, card, building } from './small-world.mjs';
import { createCity } from '../src/world-sf/city.js';

cityFiles();
const gltf = { parseAsync: async () => ({scene:building()}) };
const layer = await createCity({
  playable:true, regionView:true, focus:{ x:50000, z:1000 },
  quality:{ id:'high', deviceClass:'desktop', cityLodScale:1, cityShadows:false },
  renderer:card(), loader:{ gltf }, terrain:{getHeight:()=>0},
}, {maxLoads:1, shadows:false, warmUpload:false, r0:1600});
await layer.ready;
const camera = new PerspectiveCamera();
const move = async (x,dt=.1) => {
  camera.position.set(x, 140, 1000);
  camera.updateMatrixWorld();
  layer.update(dt,camera);
  await seconds(dt);
};
const models = () => net.log.filter(u=>u.endsWith('.glb'));
assert.equal(models().length,0);
net.delay=300;
await move(1000);
assert.equal(models().length,1);
assert.ok(layer.stats.queued>=16);
for(let i=0;i<14;i++)await move(50000);
assert.equal(models().length,1,'a camera cut must not start obsolete GLBs');
assert.equal(layer.stats.queued,0);
net.delay=0;
for(let i=0;i<120;i++)await move(1000,1/30);
assert.equal(layer.stats.queued,0);
assert.equal(layer.stats.active,0);
assert.equal(layer.stats.visible,16,'every near tile is available again');
assert.equal(new Set(models()).size,models().length,'live responses survive a brief excursion');
layer.dispose();
console.log('PASS no stale regional city queue after a camera cut, full recovery on return');
process.exit(0);
