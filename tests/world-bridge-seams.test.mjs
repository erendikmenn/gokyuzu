// The two buffered surveys can disagree by a pixel, measure different
// widths and reverse the way at the same seam.
import assert from 'node:assert/strict';
import * as T from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { bridgeLimits, STATION } from '../src/maps/world/bridge-format.js';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';

const station=(g,last)=>last?g.stations[g.stations.length-STATION-1]:0;
const stride=bridgeLimits('high').vertices;
const outline={class:'bridge',brunnel:'bridge'};
const cut=bridgeGeometry(vectors([
  [road,[[4074,2048],[4192,2048]]],
  [outline,[[4056,2032],[4200,2032],[4200,2064],[4056,2064]],3]]),tile);
const other=(p,x=tile.x+1)=>bridgeGeometry(vectors([
  [p,[[890,2071],[-100,2047]]],
  [outline,[[900,2052],[900,2090],[-100,2066],[-100,2028]],3]]),{...tile,x});

function check(x,reverse) {
  const a={...tile,x},b={...tile,x:(x+1)%16384,slot:1};
  const origin={lon:(x+1)*360/16384-180,lat:tile.lat};
  const utm=freeGrid(origin),group=new T.Group(),stats={};
  const layer=gameBridges(group,utm,()=>5,stats,{uRelief:{value:[]}},{quality:{id:'high'}});
  const next=other(road,b.x);
  if(reverse)layer.install(b,next);
  layer.install(a,cut);
  if(!reverse)layer.install(b,next);
  const pos=group.children[0].geometry.attributes.position;
  const at=i=>new T.Vector3().fromBufferAttribute(pos,i).add(group.children[0].position);
  const j=station(cut,true),k=stride+station(next,true);
  const point={x:0,z:0,altitudeM:80,...origin};
  function checkJoin() {
    layer.update(point,.3);
    assert.equal(stats.bridgeTiles,2);
    for(const n of [0,1,2,3])assert.ok(at(j+n).distanceTo(at(k+(n^1)))<.002,'top and underside meet edge to edge');
    assert.ok(at(j).y>5.2 && at(j).y<7.5,'a short fragment controls the ramp at the seam');
    const first=at(0),second=at(cut.stations[STATION-1]);
    assert.ok(second.y-first.y<(second.x-first.x)*.161,'no bump on the final short ramp');
    assert.ok(at(j).distanceTo(at(j+1))>19.1,'a common width, between the two estimates');
    assert.ok(at(j).distanceTo(at(j+1))<22.6);
  }
  checkJoin();
  const before=at(j);
  for(let i=0;i<8;i++) {
    layer.install(b,null);
    layer.install(b,next);
    layer.reproject();
    checkJoin();
  }
  assert.ok(before.distanceTo(at(j))<.001,'replace and reproject without drift');
  layer.install(b,other({...road,layer:2},b.x));
  layer.update(point,.1);
  assert.ok(at(k).y-at(j).y>5,'different layers stay separate at the same position');
  layer.install(b,other({...road,class:'rail'},b.x));
  layer.update(point,.1);
  assert.ok(at(j).distanceTo(at(k+1))>1,'parallel railway stays independent');
  layer.dispose();
}
check(tile.x,false);
check(tile.x,true);
check(16383,false);
console.log('PASS reverse seam, one-pixel offset, mismatched widths, grade, levels, replacement, date line');

// When a dense tile consumes a full terrain budget, its neighbour may be
// one or more frames behind. Check both sides during that transition.
const many=Array.from({length:36},(_,i)=>[road,[[450,80+45*i],[800,80+45*i]]]);
const dense=bridgeGeometry(vectors([[road,[[3096,2048],[4160,2048]]],...many]),tile);
const dem=new T.Vector3(0,0,1),group=new T.Group();
const origin={lon:(tile.x+1)*360/16384-180,lat:tile.lat};
const layer=gameBridges(group,freeGrid(origin),()=>12*dem.z,{},{uRelief:{value:[dem]}},{quality:{id:'high'}});
const right=bridgeGeometry(vectors([[road,[[-64,2048],[960,2048]]]]),{...tile,x:tile.x+1});
layer.install(tile,dense);
layer.install({...tile,x:tile.x+1,slot:1},right);
const position=group.children[0].geometry.attributes.position;
const point={...origin,x:0,z:0,altitudeM:50};
for(let i=0;i<25;i++)layer.update(point,.2);
assert.ok(dense.stations.length/STATION>144);
const end=dense.stations[(dense.spans[9]-1)*STATION-1];
for(let i=0;i<50;i++) {
  dem.z=i%2?.8:.2;
  layer.update(point,.2);
  assert.equal(position.getY(end),position.getY(stride),'both sides settle during the same frame');
}
layer.dispose();
console.log('PASS shared seam height through asynchronous relief updates');

// One survey combines the two oncoming ways. The other keeps them
// separate because they diverge farther inland, beyond the shared buffer.
function fork(x,reverse) {
  const left={...tile,x},right={...tile,x:(x+1)%16384,slot:1};
  const origin={lon:(x+1)*360/16384-180,lat:tile.lat},scene=new T.Group();
  const dem=new T.Vector3(0,0,1);
  const layer=gameBridges(scene,freeGrid(origin),(x,z)=>dem.z*(10+z*.2),{},
    {uRelief:{value:[dem]}},{quality:{id:'high'}});
  const merged=bridgeGeometry(vectors([
    [road,[[3900,2048],[4160,2048]]],
    [road,[[4160,2068],[3900,2068]]],
  ]),left);
  function branches(delta,props=road) {
    return bridgeGeometry(vectors([
      [road,[[-64,2048],[140,2048],[860,1960]]],
      [props,[[28,2068+delta],[-64,2068+delta]]],
    ]),right);
  }
  const split=branches(0);
  assert.equal(merged.spans.length,12);
  assert.equal(split.spans.length,24);
  if(reverse)layer.install(right,split);
  layer.install(left,merged);
  if(!reverse)layer.install(right,split);
  const mesh=scene.children[0],point={...origin,x:0,z:0,altitudeM:40};
  const at=i=>new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i).add(mesh.position);
  const m=station(merged,true);
  const lanes=plan=>{
    const starts=[];
    for(let i=0;i<plan.seams.length;i++)if(plan.seams[i]) {
      const s=plan.spans[(i>>1)*12+8+(i%2)]-i%2;
      starts.push(stride+(s?plan.stations[s*STATION-1]:0));
    }
    return starts;
  };
  function measure(plan) {
    const ends=lanes(plan);
    const dist=[];
    for(const dy of [0,2]) {
      const outer=[at(m+dy),at(m+dy+1)].sort((a,b)=>a.z-b.z);
      const inner=ends.flatMap(j=>[at(j+dy),at(j+dy+1)]).sort((a,b)=>a.z-b.z);
      dist.push(outer[0].distanceTo(inner[0]),inner[1].distanceTo(inner[2]),outer[1].distanceTo(inner[3]));
    }
    return Math.max(...dist);
  }
  for(let i=0;i<6;i++) {
    dem.z=i%2?.4:1;
    layer.update(point,.3);
    assert.ok(measure(split)<.003,'join both outer edges, the centre and the soffit at one sampled elevation');
    assert.ok(at(m).y<10*dem.z+2*dem.z+3.1,'the shorter branch controls the grade');
    layer.reproject();
  }
  for(const wrong of [branches(0,{...road,layer:2}),branches(0,{...road,class:'rail'}),branches(5)]) {
    layer.install(right,wrong);layer.update(point,.3);
    assert.ok(measure(wrong)>1,'do not absorb a different level, mode or offset neighbour');
  }
  layer.install(right,split);layer.update(point,.3);
  assert.ok(measure(split)<.003,'the next matching plan can be joined again');
  layer.install(right,null);layer.update(point,.3);
  assert.ok(at(m).y>10*dem.z+6,'removing both neighbours restores the original grade');
  layer.dispose();
}
fork(tile.x,false);
fork(tile.x,true);
fork(16383,false);
console.log('PASS measured one-to-two seam, opposite directions, different grades, evictions and rejected branches');
