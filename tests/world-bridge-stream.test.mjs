// CPU assembly of the actual Three mesh. No renderer, downloads or audio.
import assert from 'node:assert/strict';
import * as T from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';

const at=(x,y)=>({lon:x*360/16384-180,lat:Math.atan(Math.sinh(Math.PI*(1-y/8192)))*180/Math.PI});
const origin=at(tile.x+.5,tile.y+.5),utm=freeGrid(origin);
const scene=new T.Group(),stats={meanHeight:10},ctx={quality:{id:'high'}};
let height=10;
const sample=(x,z)=>height+(Math.abs(x)>345?12:0);
const b=gameBridges(scene,utm,sample,stats,{},ctx);
const bytes=vectors([[road,[[1400,2048],[2696,2048]]]]);
const plan=bridgeGeometry(bytes,tile);
const point=(x=0,z=0,altitudeM=250)=>({...utm.inv(x,-z),x,z,altitudeM});
b.install(tile,plan);
b.update(point(),.1);
const mesh=scene.getObjectByName('world-bridges');
assert.equal(scene.children.length,1);
assert.ok(mesh.isMesh&&mesh.visible);
const g=mesh.geometry,pos=g.attributes.position;
assert.equal(g.drawRange.count,plan.index.length);
assert.equal(stats.bridgeTriangles,plan.index.length/3);
assert.ok(Math.abs(pos.getY(0)-22)<.4,'the abutment meets the mapped road');
let top=-Infinity;
for(let i=0;i<plan.position.length/3;i++)if(Math.abs(pos.getX(i))<30)top=Math.max(top,pos.getY(i));
assert.ok(top>=27 && top<32,'the deck spans the depression without descending to its floor');
height=19;
b.update(point(),.8);
assert.ok(Math.abs(pos.getY(0)-31)<.4,'new relief settles the entire section');
b.install({...tile,x:tile.x+1,slot:1},plan);
b.update(point(),.5);
assert.equal(scene.children.length,1);
assert.equal(stats.bridgeTiles,2);
assert.ok(g.drawRange.count>plan.index.length);
assert.equal(stats.bridgeDrawCalls,1);
console.log('PASS one batch, shared anchors, abutments, terrain refresh and deep valley');

const version=g.index.version;
for(let i=0;i<100;i++)b.update(point(),.016);
assert.equal(g.index.version,version,'steady flight never uploads a replacement index buffer');
b.update(point(0,0,4000),.2);
assert.equal(g.drawRange.count,plan.spans[5]*2,'keep both simplified spans at high altitude');
b.update(point(0,0,4750+stats.meanHeight),.2);
assert.equal(stats.bridgeTriangles,0);
assert.equal(mesh.visible,false);
b.update(point(15000,15000),.1);
assert.equal(stats.bridgeTriangles,0,'far slots cannot survive a jump');
const cam=new T.PerspectiveCamera(55,1,.1,10000);
cam.position.set(0,100,1300);
cam.lookAt(0,0,0);
b.update(point(0,1300,100),.2,cam);
assert.equal(stats.bridgeTiles,1);
cam.lookAt(0,100,3000);
b.update(point(0,1300,100),.2,cam);
assert.equal(stats.bridgeDrawCalls,0,'turning away culls spans behind the camera');
scene.visible=false;
b.update(point(),1);
assert.equal(stats.bridgeTriangles,0,'native owner hides the globe batch');
scene.visible=true;
b.update(point(),1);
assert.ok(stats.bridgeTriangles>0);
console.log('PASS altitude, view cone, far slots, stationary index and regional handoff');

let freed=0;
g.addEventListener('dispose',()=>freed++);
mesh.material.addEventListener('dispose',()=>freed++);
for(let k=0;k<50;k++)b.install({...tile,slot:k%2},plan);
b.install(tile,null);
b.update(point(),.16);
assert.equal(stats.bridgeTiles,1);
assert.equal(scene.children[0],mesh);
assert.equal(freed,0,'reuse buffers for new occupants of the same slots');
b.dispose();b.dispose();
b.install(tile,plan);
assert.equal(freed,2);
assert.equal(scene.children.length,0);
assert.equal(stats.bridgeDrawCalls,0);

// One transported chart, much farther than a Float32 unit can resolve a
// railing. A jump and a turn must preserve the original road coordinates.
const moved=new T.Group(),grid=freeGrid(origin);
const route=gameBridges(moved,grid,()=>0,{},{},ctx);
route.install(tile,plan);
for(const angle of [.72,-1.9,2.7]) {
  const x=18500000,z=-9200000;
  const pose={x,z,angle,...origin};
  assert.ok(grid.restore(pose,pose));
  route.reproject();
  route.update({x,z,altitudeM:50,...origin},.2);
  const deck=moved.children[0];
  moved.updateMatrixWorld(true);
  const left=new T.Vector3().fromBufferAttribute(deck.geometry.attributes.position,0).applyMatrix4(deck.matrixWorld);
  const right=new T.Vector3().fromBufferAttribute(deck.geometry.attributes.position,1).applyMatrix4(deck.matrixWorld);
  assert.ok(Math.abs(left.distanceTo(right)-11)<.002);
  const center=left.lerp(right,.5);
  const p=at(tile.x+1400/4096,tile.y+.5);
  const [X,N]=grid.fwd(p.lon,p.lat);
  assert.ok(Math.hypot(center.x-X,center.z+N)<.01,'preserve geographic endpoints after a chart move');
}
route.dispose();
console.log('PASS slot churn, disposal, late delivery, chart rotation and 18,500 km offsets');

const limited=new T.Group(),controller={quality:{id:'high'}},budget={};
const uniforms={uCoverSlots:{value:Array.from({length:25},()=>new T.Vector3(-1,-1,0))}};
const live=gameBridges(limited,utm,()=>0,budget,uniforms,controller);
for(let i=0;i<25;i++) {
  const x=tile.x+i%5-2,y=tile.y+Math.floor(i/5)-2;
  uniforms.uCoverSlots.value[i].set(x,y,1);
  live.install({x,y,slot:i},plan);
}
live.update(point(),.16);
const attr=limited.children[0].geometry.attributes.position;
controller.quality={id:'low'};
live.update(point(),.16);
assert.ok(limited.children[0].geometry.attributes.position.count<attr.count);
assert.ok(budget.bridgeTriangles<=9000);
controller.quality={deviceClass:'software'};
live.update(point(),.16);
assert.ok(budget.bridgeTriangles<=4800);
for(const cell of uniforms.uCoverSlots.value)cell.set(-1,-1,0);
live.update(point(),.16);
assert.equal(budget.bridgeTriangles,0,'cover reset invalidates resident geographic owners');
controller.quality={id:'high'};
live.update(point(),.16);
assert.equal(limited.children[0].geometry.attributes.position.count,attr.count);
live.dispose();
console.log('PASS dynamic quality caps and cover validity');

let samples=0;
const dem=new T.Vector3(180,90,1);
const steady=gameBridges(new T.Group(),utm,()=>{samples++;return 4;},{},
  {uRelief:{value:[dem]},uGlobalFade:{value:1}},ctx);
steady.install(tile,plan);
steady.update(point(),.2);
const initial=samples;
for(let i=0;i<600;i++)steady.update(point(),1/60);
assert.equal(samples,initial,'no terrain probes once the height tiles have settled');
dem.z=.2;steady.update(point(),.7);
assert.ok(samples>initial);
steady.dispose();
console.log('PASS no repeated terrain queries against stable relief');

const polar={...tile,y:2450,slot:3};
const location=at(polar.x+.4,polar.y+.5);
const polarPoint={...location,x:0,z:0,altitudeM:120},source=freeGrid(location);
const windowGroup=new T.Group(),windowStats={};
const anchor=new T.Vector4(polar.x,polar.y,.4,.5),lead=new T.Vector2();
const owner=new T.Vector3(polar.x+3,polar.y,1);
const cover={uCoverAnchor:{value:anchor},uCoverLead:{value:lead},uCoverSide:{value:5},
  uCoverSlots:{value:Array.from({length:25},(_,i)=>i===3?owner:new T.Vector3(-1,-1,0))}};
const resident=gameBridges(windowGroup,source,()=>10,windowStats,cover,ctx);
const cold=bridgeGeometry(bytes,polar);
resident.install({...polar,x:owner.x},cold);
resident.update(polarPoint,.1);
assert.equal(windowStats.bridgeTriangles,0,'a nearby old owner outside the z14 plan must not show at high latitude');
lead.x=.94;
resident.update(polarPoint,.1);
assert.equal(windowStats.bridgeTiles,1,'the actual ahead-biased row is included');
resident.update({...polarPoint,lat:84.96},.1);
assert.equal(windowStats.bridgeTriangles,0,'follow the cover polar fallback');
resident.update(polarPoint,.1);
assert.equal(windowStats.bridgeTiles,1);
const transferred=Object.values(cold).reduce((n,v)=>n+v.byteLength,0);
assert.equal(windowStats.bridgePlanBytes,transferred);
const storage=windowStats.bridgeBufferBytes;
assert.ok(storage>transferred && storage<6*1024*1024);
owner.set(-1,-1,0);
resident.update(polarPoint,.1);
assert.equal(windowStats.bridgeTriangles,0);
assert.equal(windowStats.bridgePlanBytes,0,'a reset releases the old day/night plan');
assert.equal(windowStats.bridgeBufferBytes,storage,'retain and reuse the single mesh');
resident.dispose();
assert.equal(windowStats.bridgeBufferBytes,0);
console.log('PASS exact polar cover window, lead row and invalidated owner');

const wrapStats={},wrapScene=new T.Group();
const wrapOrigin=at(16383.8,tile.y+.5);
const dateLine=gameBridges(wrapScene,freeGrid(wrapOrigin),()=>10,wrapStats,{
  uCoverAnchor:{value:new T.Vector4(16383,tile.y,.8,.5)},uCoverLead:{value:new T.Vector2(.94,0)},
  uCoverSide:{value:5},
},ctx);
dateLine.install({...tile,x:0},plan);
dateLine.update({...wrapOrigin,x:0,z:0,altitudeM:75},.1);
assert.equal(wrapStats.bridgeSpans,1,'the biased cover row crosses longitude 180');
dateLine.dispose();
console.log('PASS date-line wrapping of the geographic cover window');

const angular=new T.Group(),lstats={};
const flight=gameBridges(angular,utm,()=>0,lstats,{uRelief:{value:[]}},ctx);
flight.install(tile,plan);
const alt=430,r=plan.spans[2];
for(const [threshold,inside,outside] of [[1550,7,6],[3350,6,5],[6750,5,-1]]) {
  const d=r+Math.sqrt(threshold**2-alt**2);
  for(const delta of [-.1,.1]) {
    flight.update(point(d+delta,0,alt),.016);
    const expected=delta<0?inside:outside;
    assert.equal(lstats.bridgeTriangles,expected<0?0:plan.spans[expected]/3);
  }
}
flight.update(point(0,0,1550),.1);
assert.equal(lstats.bridgeTriangles,plan.spans[6]/3,'the LOD boundary itself takes the less detailed tier');
flight.dispose();
console.log('PASS exact slant-range transitions at every high-profile distance');

const avenues=Array.from({length:40},(_,j)=>[
  road,[[1792,2048+32*(j-20)],[2304,2048+32*(j-20)]],
]);
const district=bridgeGeometry(vectors(avenues),{...tile,cityProfile:'software'});
const frame={},skyline=new T.Group();
const crowded=gameBridges(skyline,utm,()=>0,frame,{},{quality:{deviceClass:'software'}});
crowded.install(tile,district);
for(let i=0;i<12;i++)crowded.update(point(0,0,870),.03);
let minimum=0,medium=0;
for(let i=0;i<district.spans.length;i+=12) {
  minimum+=(district.spans[i+5]-district.spans[i+4])/3;
  medium+=(district.spans[i+6]-district.spans[i+4])/3;
}
assert.ok(minimum<4800 && medium>4800);
assert.equal(frame.bridgeSpans,40,'reserve an entire distant structure before upgrading another middle-distance span');
assert.ok(frame.bridgeTriangles>minimum && frame.bridgeTriangles<=4800);
assert.equal(frame.bridgeDrawCalls,1);
crowded.dispose();
console.log('PASS distance budget retains all forty elevated roads in one draw');
