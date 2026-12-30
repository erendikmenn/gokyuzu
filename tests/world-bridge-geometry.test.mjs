// Worker output before the relief grid settles it. Inspect actual faces,
// elevations and budgets independently of Three's renderer.
import assert from 'node:assert/strict';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { SPAN, STATION } from '../src/maps/world/bridge-format.js';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';

const bytes=vectors([[road,[[1400,2048],[2696,2048]]]]);
const mesh=bridgeGeometry(bytes,tile);
assert.ok(mesh?.position instanceof Float32Array && mesh.index instanceof Uint16Array);
assert.ok(mesh.color instanceof Uint8Array && mesh.color.length===mesh.position.length);
assert.ok(Object.values(mesh).every(a=>ArrayBuffer.isView(a)));
assert.equal(new Set(Object.values(mesh).map(a=>a.buffer)).size,Object.keys(mesh).length);
assert.ok(mesh.position.every(Number.isFinite));
assert.ok(mesh.index.every(i=>3*i<mesh.position.length));
const [,,radius,,,far,mid,near]=mesh.spans;
assert.ok(radius>385 && radius<410);
assert.ok(far>0 && far<mid && mid<near && near===mesh.index.length);
assert.ok([far,mid,near].every(end=>end%3===0));
const side=mesh.position.filter((_,i)=>i%3===2);
assert.ok(Math.min(...side)<-5 && Math.max(...side)>5);
const heights=mesh.position.filter((_,i)=>i%3===1);
assert.ok(heights.some(y=>y>=1),'raised guard rails');
assert.ok(heights.some(y=>y<=-1 && y>-4),'girder sides and soffit');
assert.ok(heights.some(y=>y<-5),'piers extend below the slab');
assert.equal(bridgeGeometry(vectors([[{class:'primary'},[[40,80],[125,80]]]]),tile),null);
console.log('PASS one transferable, indexed deck with girder, rail, pier and three draw ranges');

const cut=bridgeGeometry(vectors([[road,[[4070,2048],[4160,2048]]]]),tile);
const other=bridgeGeometry(vectors([[road,[[-64,2048],[1100,2048]]]]),{...tile,x:tile.x+1});
assert.ok(Math.abs(cut.stations.at(-2)-other.stations[3])<.001,'a short shore fragment retains the seam elevation');
const joint=bridgeGeometry(vectors([[road,[[100,100],[480,100]]],
  [{...road,layer:2},[[480,100],[960,100]]]]),tile);
const elevations=[];
for(let i=0;i<joint.stations.length;i+=5) {
  if(Math.abs(joint.stations[i]+935.3)<1)elevations.push(joint.stations[i+3]);
}
assert.equal(elevations.length,2);
assert.ok(Math.abs(elevations[0]-elevations[1])<.001 && elevations[0]>5);
console.log('PASS matched elevations at tile and layer changes');

const interchange=Array.from({length:60},(_,j)=>[
  {...road,class:'motorway'},[[100,100+40*j],[4050,100+40*j]]]);
const canal=[[1948,2650],[2148,2650],[2148,4096],[1948,4096]];
const busy=vectors([...interchange,[road,[[600,3120],[3500,3120]]]],
  {water:[[{class:'river'},canal,3]]});
for(const night of [false,true])for(const [cityProfile,maxVertices] of [
  ['software',3584],['low',5632],['medium',9216],['high',14336]]) {
  const g=bridgeGeometry(busy,{...tile,cityProfile,night});
  assert.ok(g.position.length/3<=maxVertices);
  assert.ok(g.spans[3]===2,'water crossing survives even in a very dense tile');
  assert.ok(g.index.every(i=>i<g.position.length/3));
  assert.ok(g.spans.at(-3)*5===g.stations.length);
  for(let i=0;i<g.spans.length;i+=SPAN) {
    let left=false,right=false;
    for(let k=g.spans[i+5];k<g.spans[i+6];k++) {
      const v=g.index[k]*3;
      if(g.position[v+1]<1)continue;
      const z=g.position[v+2]-g.stations[g.spans[i+8]*STATION+1];
      if(z<0)left=true;
      if(z>0)right=true;
    }
    assert.ok(left&&right,'both parapets on every admitted deck, even under pressure on '+cityProfile);
  }
}
const dark=bridgeGeometry(bytes,{...tile,night:true});
assert.ok(dark.color[0]<mesh.color[0]/3 && dark.color.includes(255),'dark deck with lamp highlights');
console.log('PASS worker budgets preserve the water crossing and night lights');

const bank=bridgeGeometry(vectors([
  [{class:'minor'},[[1680,2048],[1920,2048]]],
  [{...road,class:'minor'},[[1920,2048],[2120,2048]]],
  [{class:'minor'},[[2120,2048],[2240,2048]]]],
  {water:[[{class:'river'},[[1930,1900],[2110,1900],[2110,2120],[1930,2120]],3]]}),tile);
let lines=0;
for(let i=bank.spans[6];i<bank.spans[7];i+=3) {
  const y=Array.from(bank.index.subarray(i,i+3),j=>bank.position[3*j+1]);
  if(y.some(v=>Math.abs(v-.064)<.001)) {
    assert.ok(y.every(v=>Math.abs(v-.064)<.001),'the stripe stays on the road through both tapers');
    lines++;
  }
}
assert.equal(lines,2*(bank.stations.length/5-1));
console.log('PASS tapered road transitions keep a continuous paint strip');

const overpass=[[2016,2048],[2080,2048]];
const urban=bridgeGeometry(vectors([
  [road,overpass],
  [{class:'primary'},[[1880,2048],[2016,2048]]],
  [{class:'primary'},[[2080,2048],[2310,2048]]],
  [{class:'secondary'},[[2048,1940],[2048,2200]]],
]),tile);
assert.ok(urban.stations[0]<-39 && urban.stations.at(-5)>39,'include both confirmed land ramps');
assert.ok(urban.stations[3]<.4 && urban.stations.at(-2)<.4);
assert.ok(urban.stations.some((n,i)=>i%5===3&&n>5.9),'carry the deck over the crossing');
const footings=[];
for(let i=0;i<urban.position.length;i+=3)if(urban.position[i+1]<-20)footings.push(urban.position[i]);
assert.ok(footings.some(x=>x<-14) && footings.some(x=>x>14),'abutments at the two bridge limits');
console.log('PASS connected land ramps and abutments on a short overpass');

const crossing=[[2048,1930],[2048,2166]],long=[[1960,2048],[2136,2048]];
for(const lower of [{class:'primary'},road,{class:'primary',brunnel:'tunnel'}]) {
  const g=bridgeGeometry(vectors([ [{...road,layer:2},long],[lower,crossing] ]),tile);
  const feet=[];
  for(let i=0;i<g.spans.length;i+=12) {
    const a=g.spans[i+8]*5,b=g.spans[i+9]*5;
    if(Math.abs(g.stations[a+1])>1)continue;
    for(let j=a?g.stations[a-1]*3:0;j<g.stations[b-1]*3;j+=3)
      if(g.position[j+1]<-20)feet.push(g.position[j]);
  }
  assert.equal(feet.length,4,'keep the centre support on a two-bay viaduct');
  if(lower.brunnel==='tunnel')assert.ok(feet.every(x=>Math.abs(x)<3),'no displacement above a tunnel');
  else assert.ok(feet.every(x=>Math.abs(x)>5.5),'no column on the lower roadway');
}
console.log('PASS pier placement clears streets and low decks without following buried lines');

for(const wet of [false,true]) {
  const g=bridgeGeometry(vectors([
    [road,[[2000,2048],[2096,2048]]],
    [{...road,layer:2},[[2048,2000],[2048,2096]]]],
  wet?{water:[[{class:'river'},[[2020,2020],[2075,2020],[2075,2075],[2020,2075]],3]]}:{}),tile);
  const centers=[];
  for(let i=0;i<g.stations.length;i+=5) {
    if(Math.hypot(g.stations[i],g.stations[i+1])<.1)centers.push(g.stations[i+3]);
  }
  assert.equal(centers.length,2);
  assert.ok(Math.abs(centers[1]-centers[0])>6,'short stacked spans retain vertical clearance');
}
console.log('PASS layer separation at short road crossings over water and land');

const double=bridgeGeometry(vectors([[road,long],[{...road,layer:2},long.slice().reverse()]]),tile);
assert.equal(double.spans.length,24);
const floors=[];
for(let i=0;i<double.spans.length;i+=12) {
  const a=double.spans[i+8]*5,b=double.spans[i+9]*5;
  const side=[];
  for(let j=a?double.stations[a-1]*3:0;j<double.stations[b-1]*3;j+=3)
    if(double.position[j+1]<-20)side.push(double.position[j+2]);
  floors.push({y:double.stations[a+3],end:double.stations[b-2],side});
}
floors.sort((a,b)=>a.y-b.y);
assert.ok(floors[1].y-floors[0].y>6 && floors[1].end-floors[0].end>6,
  'the upper deck does not drop through the lower carriageway at coincident ends');
assert.ok(floors[1].side.length>=8 && floors[1].side.every(z=>Math.abs(z)>5.5),
  'the upper support straddles the mapped lower carriageway');
console.log('PASS two coincident levels with portal columns outside the lower road');

const upper=[[1450,2048],[2646,2048]];
const mainRoad=[{class:'primary'},upper];
const boulevard=bridgeGeometry(vectors([[road,upper],mainRoad]),tile);
const legs=[];
for(let i=0;i<boulevard.position.length;i+=3)if(boulevard.position[i+1]<-20)legs.push(boulevard.position[i+2]);
assert.ok(legs.length>=6*8,'a viaduct over a street needs repeated two-legged frames even at layer one');
assert.ok(legs.every(z=>Math.abs(z)>5.5));
const blocked=bridgeGeometry(vectors([[road,upper],mainRoad,
  [{class:'primary'},[[1450,2066],[2646,2066]]]]),tile);
assert.ok(!blocked.position.some((v,i)=>i%3===1&&v<-20),'a second street blocks a portal leg');
console.log('PASS long urban viaduct and blocked shoulder at layer one');

const offset=bridgeGeometry(vectors([
  [{...road,class:'motorway'},[[1450,2036],[2646,2036]]],
  [{...road,class:'motorway'},[[1450,2060],[2646,2060]]],
  [{class:'primary'},[[1450,2028],[2646,2028]]],
  [{class:'path',subclass:'cycleway'},upper],
]),tile);
const sideFeet=[];
for(let i=0;i<offset.position.length;i+=3)if(offset.position[i+1]<-20)sideFeet.push(offset.position[i+2]);
assert.ok(sideFeet.length>=6*4 && sideFeet.every(z=>z>1.35 && z<14.5),'only the clear shoulder can carry the pier');
console.log('PASS offset piers avoid both the cycleway and the parallel street');

const denseWay=Array.from({length:650},(_,i)=>[450+i*5,i<325?2048:2048+(i-325)]);
const compact=bridgeGeometry(vectors([[road,denseWay]]),{...tile,cityProfile:'software'});
assert.ok(compact,'a densely sampled street fits by retaining its bend and pier locations');
assert.ok(compact.stations.length/STATION<90);
assert.ok(compact.stations.some((x,i)=>i%STATION===0 && Math.abs(x-16.1)<.8 &&
  Math.abs(compact.stations[i+1])<.3),'the actual corner survives simplification');
console.log('PASS compact a collinear survey without losing a turn');

// Closely spaced turns can put the inside of a wide mitre behind the
// previous section. Keep each surveyed corner but never invert its faces.
for(const line of [
  [[1870,2048],[2050,2048],[2050,2054],[1960,2054]],
  [[1880,1950],[2000,1949],[2004,1950],[2012,1961],[2026,1990]],
  [[1810,2170],[1910,2170],[1912,2172],[1913,2176],[2010,2250]],
]) {
  const g=bridgeGeometry(vectors([[road,line]]),tile);
  const {position:p,stations:s}=g;
  for(let i=STATION;i<s.length;i+=STATION) {
    const a=i===STATION?0:3*s[i-1-STATION],b=3*s[i-1];
    const ux=p[a+3]-p[a],uz=p[a+5]-p[a+2],vx=p[b+3]-p[b],vz=p[b+5]-p[b+2];
    const dx=p[b]-p[a],dz=p[b+2]-p[a+2];
    assert.ok(ux*(dz+vz)-uz*(dx+vx)<0 && vx*dz-vz*dx<0,'both top triangles keep their winding');
  }
  const step=40030228.88*Math.cos(tile.lat*Math.PI/180)/16384/4096;
  for(const [x,z] of line)assert.ok(s.some((v,i)=>i%STATION===0&&
    Math.hypot(v-(x-2048)*step,s[i+1]-(z-2048)*step)<.005),'the centreline retains the turn');
}
console.log('PASS tight mitres preserve their surveyed centres and face winding');
