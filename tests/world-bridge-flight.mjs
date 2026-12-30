// Optional CPU-only camera and memory check on the local z14 archive.
// node tests/world-bridge-flight.mjs
// node --trace-gc tests/world-bridge-flight.mjs --steady
// Only the interval between BEGIN and END excludes loading and warm-up.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import * as T from 'three';
import { addresses, archiveTile, available, relief } from './world-bridge-archive.mjs';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { bridgeLimits, SPAN, STATION } from '../src/maps/world/bridge-format.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';

if(!available) {
  console.log('SKIP World bridge archive unavailable');
  process.exit(0);
}
const pages=new Set();
for(const [x,y] of addresses())pages.add(y*16384+x);
const frames=2400;
function flight(name,x,y,profile,steady=false) {
  const lon=(x+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const point={lon,lat,x:0,z:0,altitudeM:140};
  const utm=freeGrid(point),height=relief(lon,lat,utm),stats={meanHeight:height(0,0)};
  const group=new T.Group(),camera=new T.PerspectiveCamera(55,16/9,.1,17500);
  const side=profile==='low'?3:5,r=(side-1)/2,limit=bridgeLimits(profile,side===3);
  const quality=profile==='software'?{deviceClass:'software'}:{id:profile};
  const cells=Array.from({length:25},()=>new T.Vector3(-1,-1,0));
  const uniforms={uCoverAnchor:{value:new T.Vector4(x,y,.5,.5)},uCoverSide:{value:side},
    uCoverSlots:{value:cells},uRelief:{value:[new T.Vector3(180,90,1)]}};
  let samples=0,tiles=0,spans=0,sections=0;
  const layer=gameBridges(group,utm,(x,z)=>{samples++;return height(x,z);},stats,uniforms,{quality});
  for(let j=y-r;j<=y+r;j++)for(let i=x-r;i<=x+r;i++) {
    if(!pages.has(j*16384+i))continue;
    const t=archiveTile(i,j),slot=i%side+side*(j%side);
    const plan=bridgeGeometry(gunzipSync(t.bytes),{...t,night:profile!=='high',cityProfile:profile,
      size:side===3?512:768});
    cells[slot].set(i,j,1);
    layer.install({...t,slot},plan);
    tiles++;
    if(plan) {
      spans+=plan.spans.length/SPAN;
      sections+=plan.stations.length/STATION;
    }
  }
  const mesh=group.getObjectByName('world-bridges');
  assert.equal(group.children.length,1);
  assert.ok(spans>0 && mesh?.isMesh);
  const drawnTriangles=()=>mesh.geometry.drawRange.count/3;
  for(let j=0;j<220;j++)layer.update(point,1/60);
  const version=mesh.geometry.index.version,settled=samples;
  for(let j=0;j<360;j++)layer.update(point,1/60);
  assert.equal(drawnTriangles(),stats.bridgeTriangles);
  assert.equal(mesh.geometry.index.version,version,'no index rewrite with an unchanged pose');
  assert.equal(samples,settled,'no static relief resampling');

  let maxTriangles=0,maxDraws=0,maxStrips=0,skipped=0;
  function pose(angle) {
    point.altitudeM=110+limit.range*.22*(1+Math.cos(3*angle));
    point.x=140*Math.sin(angle);point.z=250*Math.cos(angle);
    camera.position.set(point.x,point.altitudeM,point.z);
    camera.lookAt(1300*Math.cos(angle),0,1300*Math.sin(angle));
  }
  const times=new Float64Array(frames);
  for(let i=0;i<frames;i++) {
    pose(2*Math.PI*i/frames);
    const start=performance.now();
    layer.update(point,1/60,camera);
    times[i]=performance.now()-start;
    maxTriangles=Math.max(maxTriangles,stats.bridgeTriangles);
    maxDraws=Math.max(maxDraws,stats.bridgeDrawCalls);
    maxStrips=Math.max(maxStrips,stats.bridgeStrips);
    skipped+=stats.bridgeSkipped;
    assert.ok(stats.bridgeStrips+stats.bridgeNear<=stats.bridgeSpans);
    assert.ok(stats.bridgeSpans+stats.bridgeSkipped<=spans);
    assert.equal(drawnTriangles(),stats.bridgeTriangles);
  }
  if(steady) {
    function move(j) {
      pose(j*.02);
      layer.update(point,1/60,camera);
    }
    for(let j=0;j<2400;j++)move(j);
    console.log('BEGIN 5000 stationary and 20000 moving updates');
    for(let j=0;j<5000;j++)layer.update(point,1/60,camera);
    for(let j=0;j<20000;j++)move(j);
    console.log('END steady updates');
  }
  assert.equal(samples,settled);
  assert.equal(maxDraws,1);
  assert.equal(skipped,0,name+' '+profile+' lost complete spans to the index limit');
  if(name==='Hong Kong' && spans>=1800)assert.ok(maxStrips>0,'dense camera sweep exercised the distant pavement tier');
  assert.ok(maxTriangles>0 && maxTriangles<=limit.triangles);
  times.sort();
  const report={name,profile,side,tiles,spans,sections,maxTriangles,maxDraws,maxStrips,skipped,
    planKiB:Math.ceil(stats.bridgePlanBytes/1024),bufferKiB:Math.ceil(stats.bridgeBufferBytes/1024),
    p95ms:+times[Math.floor(frames*.95)].toFixed(4)};
  point.altitudeM=8000;
  layer.update(point,.1,camera);
  assert.equal(stats.bridgeDrawCalls,0);
  layer.dispose();
  assert.equal(group.children.length,0);
  assert.equal(stats.bridgeBufferBytes+stats.bridgePlanBytes,0);
  return report;
}

if(process.argv.includes('--steady'))console.log(flight('Hong Kong',13388,7150,'high',true));
else {
  const reports=[];
  for(const site of [['Paris',8299,5636],['New York',4824,6160],['Sydney',15073,9831],['Hong Kong',13388,7150]]) {
    for(const profile of ['high','medium','low','software'])reports.push(flight(...site,profile));
  }
  console.table(reports);
}
console.log('PASS real cover windows, camera motion, bounded draws, steady relief and teardown');
