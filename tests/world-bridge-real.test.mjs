// Offline z14 checks. Exercise the compressed archive and actual worker
// transfer, using local survey heights instead of a browser or GPU.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import * as T from 'three';
import { available, archiveTile, relief } from './world-bridge-archive.mjs';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { SPAN, STATION } from '../src/maps/world/bridge-format.js';

if(!available) {
  console.log('SKIP World bridge archive unavailable');
  process.exit(0);
}

function paths(x,y) {
  const t=archiveTile(x,y);
  return bridgePaths(gunzipSync(t.bytes),t);
}

const iena=paths(8296,5636);
assert.ok(!iena.some(r=>r.wet && Math.abs(r.length-156)<3),'Pont d’Iéna has its own five arches');
assert.ok(iena.some(r=>r.wet && r.length>180),'neighbouring Seine bridges remain');
for(const y of [9830,9831]) {
  const routes=paths(15073,y);
  const center=routes.filter(r=>r.points.some(p=>Math.hypot(p.x-539,p.z-(y===9830?1027:-1002))<180));
  assert.equal(center.length,0,'Sydney Harbour is already modelled on both sides of the seam');
  assert.ok(routes.length>10);
}
console.log('PASS local archive Pont d’Iéna and Sydney Harbour exclusions');

const worker=new Worker(new URL('world-bridge-worker.mjs',import.meta.url));
let serial=0;
async function read(x,y,night=false,cityProfile='high') {
  const t=archiveTile(x,y),id=++serial;
  worker.postMessage({...t,id,night,cityProfile,size:night?512:768,bridges:true},[t.bytes]);
  const [reply]=await once(worker,'message');
  assert.equal(reply.id,id);
  assert.ok(reply.transferred && !reply.counts.bridgeFailed && reply.bridges);
  return {t,g:reply.bridges};
}

function scene({t,g},lon,lat) {
  const group=new T.Group(),stats={},point={lon,lat,x:0,z:0,altitudeM:250};
  const utm=freeGrid(point),height=relief(lon,lat,utm);
  const layer=gameBridges(group,utm,height,stats,{},{quality:{id:'high'}});
  layer.install({...t,slot:0},g);
  for(let j=0;j<16;j++)layer.update(point,.016);
  group.updateMatrixWorld(true);
  const mesh=group.getObjectByName('world-bridges');
  assert.ok(mesh.visible && stats.bridgeDrawCalls===1);
  const at=i=>new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld);
  return {at,layer,height,stats,point};
}

try {
  const paris=await read(8299,5636);
  const {g}=paris;
  assert.ok(g.spans.length>=6*SPAN);
  const {at,height,layer}=scene(paris,2.35277,48.85276);
  let matched=0;
  for(let i=0;i<g.spans.length;i+=SPAN) {
    const from=g.spans[i+8]*STATION,end=g.spans[i+9]*STATION;
    const middle=(from+end-STATION)/2;
    if(!Number.isInteger(middle/STATION))continue;
    const j=g.stations[middle-1],p=at(j),q=at(j+1);
    if(Math.hypot((p.x+q.x)/2,(p.z+q.z)/2)>2)continue;
    matched++;
    assert.ok(Math.abs(p.distanceTo(q)-14.2)<.8,'width from the mapped Saint-Louis envelope');
    const y=height(0,0);
    assert.ok(y>24&&y<28 && p.y>y+4 && p.y<y+11);
    for(const k of [from,end-STATION]) {
      const j=k?g.stations[k-1]:0;
      const a=at(j).lerp(at(j+1),.5);
      assert.ok(Math.abs(a.y-height(a.x,a.z))<.6,'both banks meet the relief');
    }
  }
  assert.equal(matched,1,'exactly one deck crosses Pont Saint-Louis');
  layer.dispose();
  for(const [x,y] of [[8186,5447],[14553,6453],[10707,7006],[15073,9831],[4824,6160]]) {
    const {g}=await read(x,y,true,'low');
    assert.ok(g.position.length>0 && g.position.length<=3*5632);
    assert.ok(g.position.every(Number.isFinite));
  }
  console.log('PASS local z14 gzip → cover worker → indexed Saint-Louis deck on real DEM, five more cities at night');
} finally { await worker.terminate(); }
