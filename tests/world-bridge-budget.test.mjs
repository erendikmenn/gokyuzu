// Validate every lane pair in the actual indexed draw, including the
// lightweight fallback in a dense window. No archive or renderer needed.
import assert from 'node:assert/strict';
import * as T from 'three';
import { vectors,road } from './world-bridge-fixtures.mjs';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { bridgeLimits,SPAN,STATION } from '../src/maps/world/bridge-format.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const cx=10400,cy=5490,at=(x,y)=>({lon:x*360/16384-180,
  lat:Math.atan(Math.sinh(Math.PI*(1-y/8192)))*180/Math.PI});
const origin=at(cx+.5,cy+.5),utm=freeGrid(origin);
const centre={...origin,x:0,z:0,altitudeM:1800};
const paths=Array.from({length:72},(_,i)=>{
  const x=1340+i%12*110,z=1240+Math.floor(i/12)*212;
  return [road,[[x,z],[x+30,z+55],[x+37,z+122],[x+24,z+165]]];
});
const bytes=vectors(paths),limit=bridgeLimits('high',false);
const scene=new T.Group(),stats={meanHeight:10};
const grid=gameBridges(scene,utm,()=>10,stats,{uRelief:{value:[]}},{quality:{id:'high'}});
const plans=[];
for(let y=cy-2;y<=cy+2;y++)for(let x=cx-2;x<=cx+2;x++){
  const tile={x,y,z:14,size:768,slot:plans.length,cityProfile:'high'};
  const plan=bridgeGeometry(bytes,tile);
  assert.equal(plan.spans.length,paths.length*SPAN);
  grid.install(tile,plan);plans.push(plan);
}
for(let i=0;i<360;i++)grid.update(centre,1/60);
assert.equal(scene.children.length,1);
const {geometry}=scene.children[0],idx=geometry.index;
const before=stats.bridgeBufferBytes;
assert.ok(stats.bridgeStrips>0,'exercise the final LOD');
assert.equal(stats.bridgeSkipped,0);
assert.equal(stats.bridgeSpans,plans.length*paths.length);
assert.ok(stats.bridgeTriangles<=limit.triangles);
const selected=new Map();
for(let i=0;i<geometry.drawRange.count;i+=3) {
  const a=idx.array[i],b=idx.array[i+1],c=idx.array[i+2];
  assert.ok(a<geometry.attributes.position.count&&b<geometry.attributes.position.count&&c<geometry.attributes.position.count);
  if(!selected.has(a))selected.set(a,[]);
  selected.get(a).push([b,c]);
}
let edges=0;
for(const [slot,{stations,spans}] of plans.entries()) {
  const base=slot*limit.vertices;
  for(let i=0;i<spans.length;i+=SPAN) {
    for(let j=spans[i+8]+1;j<spans[i+9];j++) {
      const a=base+(j>1?stations[(j-1)*STATION-1]:0);
      const b=base+stations[j*STATION-1];
      const faces=selected.get(a);
      assert.ok(faces?.some(([v,w])=>v===a+1&&w===b+1));
      assert.ok(faces.some(([v,w])=>v===b+1&&w===b));
      edges++;
    }
  }
}
const version=idx.version;
for(let i=0;i<30;i++)grid.update(centre,1/60);
assert.equal(idx.version,version);
for(let slot=1;slot<plans.length;slot++)grid.install({slot},null);
grid.update(centre,.1);
assert.equal(stats.bridgeStrips,0);
assert.equal(stats.bridgeSkipped,0);
assert.equal(stats.bridgeSpans,paths.length);
assert.equal(stats.bridgeBufferBytes,before);
grid.dispose();
assert.equal(stats.bridgeStrips+stats.bridgeSkipped,0);
console.log('PASS '+edges+' surveyed pairs across '+paths.length*plans.length+' complete decks on a single bounded index buffer');
