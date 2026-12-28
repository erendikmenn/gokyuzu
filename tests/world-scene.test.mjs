// Exercise the camera positions from world-airfield-webgl with no WebGL.
// STAGE_DIR=.cache/world-stage node tests/world-scene.test.mjs also checks real ranges.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { sceneCard, net, worldScene, runwayViews, surveyFlight, sample } from './world-scene-cpu.mjs';
import { archiveRoute } from '../tools/qa/world-archive.mjs';
import { stageReader } from '../src/maps/world/stage-reader.js';

const renderer = sceneCard();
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

const { surveyReady } = await import('../tools/qa/world-scene.mjs');
const offshore = { center:'20/6623/2479',dem:'1/331/123',colourSource:'s2-4',loaded:0,fallback:4 };
const previous = globalThis.irtifaHasAsset;
try {
  globalThis.irtifaHasAsset = ()=>false;
  assert.ok(surveyReady(offshore));
  for (const state of [{pending:1},{warming:true},{dem:null},{colourSource:'overview'},{fallback:0}])
    assert.equal(surveyReady({...offshore,...state}),false);
  for (const dir of ['s2','v1']) {
    globalThis.irtifaHasAsset = name=>name===dir+'/'+offshore.center+'.webp';
    assert.equal(surveyReady(offshore),false);
    assert.ok(surveyReady({...offshore,loaded:20,colourSource:'s2-20'}));
  }
} finally {
  if (previous===undefined) delete globalThis.irtifaHasAsset;
  else globalThis.irtifaHasAsset = previous;
}
console.log('PASS  only absent cells can fall back to a loaded parent');

const origin = {lat:36.53,lon:29.105}, target = {lat:36.68,lon:29.12};
const survey = await worldScene({renderer,archive:false,origin,altitude:1250});
try {
  for (const rate of [1,2,4,8,16]) {
    const fly = surveyFlight(survey,origin,target,1250);
    fly(0);
    const { stats } = survey.floor;
    const start = stats.crossings;
    for (let i=0; i<65; i++) {
      const p = fly(.2*rate);
      const {x,y,z} = survey.camera.position;
      const q = survey.map.utm.inv(x,-z);
      assert.ok(Math.abs(q.lon-p.lon)+Math.abs(q.lat-p.lat)<1e-7);
      assert.equal(y,1250);
      assert.ok(stats.resident<=stats.imageryMiB && stats.imageryMiB<=40);
    }
    assert.ok(stats.crossings>start,rate+'x');
  }
} finally { survey.dispose(); }
console.log('PASS  game survey crossing positions and page allocation at 1, 2, 4, 8 and 16x');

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
