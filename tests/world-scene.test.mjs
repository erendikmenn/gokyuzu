// Exercise the camera positions from world-airfield-webgl with no WebGL.
// STAGE_DIR=.cache/world-stage node tests/world-scene.test.mjs also checks real ranges.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { card, net } from './small-world.mjs';
import { sample } from './world-airfield-fixtures.mjs';
import { archiveRoute } from '../tools/qa/world-archive.mjs';
import { stageReader } from '../src/maps/world/stage-reader.js';

globalThis.irtifaStageGame = true;
globalThis.window = globalThis;
globalThis.localStorage = { getItem:()=>null };
globalThis.matchMedia = () => ({matches:false});
document.baseURI = location.href;
T.TextureLoader.prototype.load = () => new T.Texture();
for (const name of ['detail','waves']) net.files.set('assets/sf/terrain/'+name+'.png',new Uint8Array(8));
const { worldScene,runwayViews } = await import('../tools/qa/world-scene.mjs');
const renderer = Object.assign(card(),{ setSize() {}, copyTextureToTexture() {}, dispose() {}, forceContextLoss() {} });
const { camera,scene,map,render,dispose,floor } = await worldScene({ renderer,archive:false,field:sample('YSSY') });
try {
  assert.equal(floor.stats.terrainMaterial,'sf-terrain');
  const strip = map.runways.airports[0].runways[0], length = strip.length;
  const root = scene.getObjectByName('YSSY '+strip.id);
  assert.ok(root.getObjectByName('runway-markings'));
  const local = (x,y,z)=>root.localToWorld(new T.Vector3(x,y,z));
  const ray = new T.Raycaster();
  for (const [,x,y,z,target] of runwayViews(length)) {
    camera.position.copy(local(x,y,z));
    camera.lookAt(local(0,0,target));
    render();
    root.updateMatrixWorld(true);
    const [verge,course] = root.children;
    assert.ok(root.visible && verge.visible && course.visible && course.children[0].visible);
    ray.setFromCamera({x:0,y:0},camera);
    const [hit] = ray.intersectObject(course,false);
    assert.ok(hit?.point.distanceTo(local(0,0,target))<.001);
  }
} finally { dispose(); }
assert.equal(floor.object.parent,null);
console.log('PASS  native SF scene, five runway centre rays, visible markings and disposal');

if (process.env.STAGE_DIR) {
  const serve = archiveRoute();
  const base = new URL('/js/dunya-2712-v1/',location.href);
  async function request(url,{headers}={}) {
    let result;
    const handled = await serve(url.pathname,{request:()=>({headers:()=>({range:headers?.Range})}),
      async fulfill({path,body,status,headers}) { result = new Response(path?await readFile(path):body,{status,headers}); }});
    assert.ok(handled);
    return result;
  }
  const index = await (await request(new URL('map.json',base))).json();
  const reader = stageReader(index,base,request);
  const photo = await reader.bytes('photo/aletsch.webp');
  assert.equal(Buffer.from(photo).toString('ascii',8,12),'WEBP');
  const dem = await reader.bytes('v1/dem/209/53.gz');
  assert.deepEqual([...new Uint8Array(dem,0,2)],[31,139]);
  const worker = await request(new URL('map-worker.js',base));
  assert.ok((await worker.text()).includes('onmessage'));
  const [block] = index['photo/aletsch.webp'];
  for (const Range of [undefined,'bytes=2-1','bytes=0-25165824']) {
    const r = await request(new URL('map/'+block+'.bin',base),{headers:{Range}});
    assert.equal(r.status,416);
  }
  assert.equal(await serve('/js/dunya-2712-v1/index.html'),false);
  console.log('PASS  archive ranges, Aletsch photo, local DEM, current worker, rejected invalid ranges and HTML');
}
assert.ok(!net.asked('/_e'));
process.exit(0); // small-world keeps its independent test clock running.
