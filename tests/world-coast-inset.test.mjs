import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { terrainInset } from '../src/maps/tr-grid.js';
import { coastInset, waterFile, depthTextures, replaceDepth } from '../src/world-sf/terrain-depth.js';
import { createTerrainShared } from '../src/world-sf/terrain-material.js';

const read=file=>JSON.parse(readFileSync(new URL('../data/ist/'+file,import.meta.url)));
const header={rootMinX:-325632,rootMinZ:-335872,rootSize:2097152,depthBase:{},depthInsets:[{}]};
assert.equal(coastInset(header,null),null);
assert.equal(coastInset({...header,depthInsets:[]},terrainInset),null);
const city=coastInset(header,terrainInset);
assert.equal(city.assets,'assets/ist/');
assert.deepEqual(city.box,[-63488,-73728,131072,131072]);
const [left,top,w,h]=city.box;
const [u,v,a,b]=city.uv;
const native=createTerrainShared({rootMinX:left,rootMinZ:top,rootSize:w});
assert.deepEqual([a/w/city.size,b/h/city.size,(u+.5-left*a/w)/city.size,(v+.5-top*b/h)/city.size],native.uDepthXform.value.toArray());
const bounds=read('region.json').local;
for(const x of [bounds.minX,bounds.maxX])for(const z of [bounds.minZ,bounds.maxZ])assert.equal(city.use({x,z}),true);
for(const a of read('runways.json').airports)for(const r of a.runways)
  for(const e of r.ends)assert.equal(city.use(e),true,a.icao+' '+e.ident);

// Cross a sheet edge twice, turning back multiple times near the boundary.
for(const axis of ['x','z'])for(const dir of [-1,1]){
  const p={x:left+w/2,z:top+h/2}, centre=p[axis];
  let active=true;
  const switches=[];
  for(const margin of [25000,19000,21000,16001,15999,20000,23000,17500,24001,21000,20000,26000]) {
    p[axis]=centre+dir*(w/2-margin);
    const next=city.use(p,active);
    if (next!==active) switches.push(margin);
    active=next;
  }
  assert.deepEqual(switches,[15999,24001]);
}
const packs={depthWebp:{tiny:'tiny',small:'small',full:'full'},waterDepthTiny:'low',waterDepthSmall:'medium'};
for(const size of ['tiny','small','full'])assert.equal(waterFile(packs,size),size);
assert.equal(waterFile({waterDepthTiny:'low'},'tiny'),'low');
assert.equal(waterFile({waterDepthSmall:'medium'},'tiny'),'medium');
assert.equal(waterFile({},'full'),'terrain/water_depth.png');

// A late switch after turning back releases the newly prepared pair.
// The two current samplers always refer to the same geographic sheet.
const texture=()=>({deleted:0,dispose(){this.deleted++;}});
const base=texture(), shared={uDepthTex:{value:base},uDepthB:{value:base}};
const pair=()=>({uDepthTex:texture(),uDepthB:texture()});
const current=pair(),stale=pair(),next=pair();
replaceDepth(shared,current,base,true);
replaceDepth(shared,stale,base,false);
for(const k of Object.keys(current)){
  assert.equal(shared[k].value,current[k]);
  assert.equal(current[k].deleted,0);
  assert.equal(stale[k].deleted,1);
}
replaceDepth(shared,next,base,true);
for(const k of Object.keys(current)){
  assert.equal(shared[k].value,next[k]);
  assert.equal(current[k].deleted,1);
}
assert.equal(base.deleted,0);
console.log('PASS original shoreline texel centres, all Istanbul runways, four hysteresis edges and atomic depth replacement');

// Exercise the real upload path with a controllable fake encoder. The
// colour source cannot be dropped when only the blue mask has finished.
for (const outcome of ['ready','fail','closed']) {
  let uploaded,sourceDrops=0,bitmapDrops=0,jobsFreed=0,stagedDrops=0;
  const ctx={playable:false,renderer:{initTexture(t){
    uploaded=t;t.addEventListener('dispose',()=>sourceDrops++);
  }}};
  const bitmap={width:256,height:256,close(){bitmapDrops++;}};
  const jobs=[];
  const encoder={family:'bc',start(kind,[source],settings){
    assert.equal(source,uploaded);
    assert.equal(settings.w,kind==='bc5'?256:128);
    return {
      done:new Promise((resolve,reject)=>jobs.push({resolve,reject})),
      free(){jobsFreed++;},
      copyTo(t){
        assert.equal(t.image.width,settings.w);
        t.addEventListener('dispose',()=>stagedDrops++);
      },
    };
  }};
  const task=depthTextures(ctx,bitmap,encoder,true,true);
  await Promise.resolve();
  assert.equal(jobs.length,2);
  jobs[1].resolve();
  await Promise.resolve();
  assert.equal(sourceDrops,0);
  if (outcome==='closed') ctx.closed=true;
  if (outcome==='fail') {
    jobs[0].reject(Error('GPU transfer failed'));
    await assert.rejects(task,/GPU transfer failed/);
  } else {
    jobs[0].resolve();
    const uploaded=await task;
    assert.equal(Object.keys(uploaded).length,outcome==='ready'?2:1);
    replaceDepth({},uploaded,base,false);
  }
  assert.equal(stagedDrops,outcome==='ready'?2:1);
  assert.equal(sourceDrops,1);
  assert.equal(bitmapDrops,1);
  assert.equal(jobsFreed,2);
}
console.log('PASS dual-map compression waits for both jobs and releases late or failed uploads exactly once');
