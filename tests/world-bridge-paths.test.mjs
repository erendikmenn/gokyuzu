// Test the z14 transportation boundary with real protobuf geometry.
import assert from 'node:assert/strict';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { vectors, road, footway, tile } from './world-bridge-fixtures.mjs';

const across=[[1948,2048],[2148,2048]];
const skip=[{class:'primary'},{...road,brunnel:'tunnel'},{...road,brunnel:'ford'},
  {...road,layer:-1},{...road,indoor:1},{...road,class:'pier'},{...road,class:'motorway_construction'},
  {...road,class:'ferry'},{class:'bridge'},{...footway,subclass:'platform'}];
assert.equal(bridgePaths(vectors(skip.map(p=>[p,across])),tile).length,0);
const input=vectors([[road,[across,[[150,100],[150,260]]]]]);
assert.equal(bridgePaths(input,{...tile,z:13}).length,0);
const routes=bridgePaths(input,tile);
assert.equal(routes.length,2,'grouped ways remain independent');
const center=routes.find(r=>Math.abs(r.points[0].z)<1);
assert.ok(center);
assert.ok(Math.abs(center.length-119.3)<.2,'local metres at the equator');
assert.ok(center.width>=9 && center.width<=15);
assert.equal(center.wet,false,'land viaducts need no water');
console.log('PASS only identified z14 bridge ways, including grouped overpasses');

// Mixed feature as seen on real aprons at LTAC, LTBJ, KJFK and SBGR.
// Preserve the second path of that same feature if it misses the apron.
const air={aeroway:[[{class:'apron'},[[1800,1880],[2310,1880],[2310,2200],[1800,2200]],3]]};
const sleeve={...footway,level:2,access:'no'};
const outside=across.map(([x,y])=>[x,y+540]);
assert.equal(bridgePaths(vectors([[sleeve,across]],air),tile).length,0);
assert.equal(bridgePaths(vectors([[{...sleeve,access:'private'},across]],air),tile).length,0);
const mixed=bridgePaths(vectors([[sleeve,[across,outside]]],air),tile);
assert.equal(mixed.length,1);
assert.ok(mixed[0].points.every(p=>p.z>250));
for(const p of [{...sleeve,access:'yes'},{...sleeve,level:0},{...road,access:'no',level:2}])
  assert.equal(bridgePaths(vectors([[p,across]],air),tile).length,1);
assert.equal(bridgePaths(vectors([[sleeve,across]]),tile).length,1);
console.log('PASS no duplicate deck under jetways, preserving public, off-apron and motor traffic');

// Both neighbouring PBFs carry a clipped copy including a 64-unit margin.
// The road reverses direction in the eastern tile and touches the north edge.
const west=bridgePaths(vectors([[road,[[3900,0],[4030,130],[4160,260]]],
  [road,[[4096,500],[4096,750]]],[road,[[4100,2420],[4130,2420]]]]),{...tile,x:16383});
const east=bridgePaths(vectors([[road,[[196,392],[-64,132]]],
  [road,[[0,500],[0,750]]]]),{...tile,x:0});
assert.equal(west.length,1,'no ghost from the buffer or doubled boundary-aligned road');
assert.equal(east.length,2);
const a=west[0],b=east.find(r=>r.points.some(p=>p.x>-1200));
const half=1221.625;
assert.ok(Math.abs(a.points.at(-1).x-half)<.1 && Math.abs(b.points.at(-1).x+half)<.1);
assert.ok(Math.abs(a.points.at(-1).z-b.points.at(-1).z)<1e-6);
assert.ok(a.end.seam && b.end.seam,'the tile cut is not a road abutment');
const visits=bridgePaths(vectors([[road,[[3900,450],[4130,450],[4130,620],[3900,620]]]]),tile);
assert.equal(visits.length,2,'do not draw chords across a path outside the tile');
assert.ok(visits.every(r=>Math.abs(r.length-117)<.3));
console.log('PASS half-open edges, date line, clipped and re-entering paths');

const river=[[1920,1700],[2176,1700],[2176,2320],[1920,2320]];
const island=[[1975,1940],[1975,2130],[2110,2130],[2110,1940]];
const stream=[[1450,2200],[1450,2690]];
const terrain={water:[[{class:'river'},[river,island],3]],waterway:[
  [{class:'canal'},stream],[{class:'river',brunnel:'tunnel'},[[1150,2300],[1150,2690]]]]};
const crossings=bridgePaths(vectors([
  [road,[[1550,1800],[2500,1800]]],[road,[[2010,2000],[2060,2000]]],
  [road,[[1300,2430],[1500,2430]]],[road,[[1050,2560],[1250,2560]]],
],terrain),tile).sort((a,b)=>a.points[0].z-b.points[0].z);
assert.deepEqual(crossings.map(r=>r.wet),[true,false,true,false]);
console.log('PASS water polygons, islands, narrow open canals and buried streams');

// One carriageway is split. Another runs the other way, with a duplicate
// and a sidewalk. The stacked flyover and the distant parallel road survive.
const lane={...road,oneway:1};
const ways=[
  [lane,[[1100,2000],[2050,2000]]],[lane,[[2900,2000],[2050,2000]]],
  [lane,[[2900,2020],[1100,2020]]],[lane,[[1100,2020],[2900,2020]]],
  [footway,[[1100,1989],[2900,1989]]],
  [{...lane,layer:2},[[1100,2000],[2900,2000]]],
  [lane,[[1100,2130],[2900,2130]]],
];
for(const input of [ways,[...ways].reverse()]) {
  const routes=bridgePaths(vectors(input),tile);
  assert.equal(routes.length,3);
  const pair=routes.find(r=>r.width>20);
  assert.ok(pair && pair.level===1 && pair.width<29);
  assert.ok(Math.abs(pair.points[0].z+23)<2 && Math.abs(pair.length-1074)<1);
  assert.ok(routes.some(r=>r.level===2));
}
const ramp=bridgePaths(vectors([[lane,[[900,1720],[1900,1720]]],
  [{...lane,layer:2},[[1900,1720],[2800,1720]]]]),tile);
assert.equal(ramp.length,2);
assert.ok(ramp.some(r=>r.start.joint>0)&&ramp.some(r=>r.end.joint>0),'joined levels do not restart at grade');
console.log('PASS fragments, opposite carriageways, sidewalks, levels and separated corridors');

const shell=[{class:'bridge',layer:1,brunnel:'bridge'},[[1850,2026],[2250,2026],[2250,2070],[1850,2070]],3];
const deck=bridgePaths(vectors([shell,[road,[[1850,2045],[2250,2045]]],
  [footway,[[1850,2028],[2250,2028]]],[footway,[[2250,2068],[1850,2068]]]]),tile);
assert.equal(deck.length,1,'do not build independent decks for a bridge outline and attached footways');
assert.ok(Math.abs(deck[0].width-26.25)<.5);
assert.ok(Math.abs(deck[0].points[0].z)<.25);
assert.equal(bridgePaths(vectors([shell]),tile).length,0,'no invented centreline from an unconnected outline');
console.log('PASS measured deck envelope and sidewalks');

const approaches=bridgePaths(vectors([shell,[road,[[1850,2048],[2250,2048]]],
  [footway,[[1828,2018],[1850,2027],[2250,2027],[2265,2018]]],
  [{...road,class:'transit',subclass:'tram'},[[1850,2054],[2250,2054]]]]),tile);
assert.equal(approaches.length,1,'flared footways and tracks share the same mapped structure');
console.log('PASS one physical deck for a shared structure');

// A matching name and plausible footprint cannot by themselves prove the
// tower pair. Do not invent a landmark in a partial or newer extract.
const brooklyn=[[608,1190],[2210,2880]];
const partial=bridgePaths(vectors([
  [{class:'bridge',layer:3,brunnel:'bridge'},[[587,1210],[629,1170],[2231,2860],[2189,2900]],3],
  [{...road,layer:3},brooklyn],
],{transportation_name:[[{name:'Brooklyn Bridge'},brooklyn]],
  water:[[{class:'river'},[[970,1100],[1800,1100],[1800,3100],[970,3100]],3]]}),
{...tile,x:4824,y:6160});
assert.equal(partial.length,1);
assert.ok(partial[0].wet && partial[0].width>24 && partial[0].length>1000);
assert.equal(partial[0].suspension,undefined);
console.log('PASS no invented suspension structure with missing tower data');

const water={water:[[{class:'river'},[[1990,1890],[2100,1890],[2100,2250],[1990,2250]],3]]};
const withRoad=bridgePaths(vectors([[road,across],[{class:'primary'},[[1948,2048],[1910,2040]]],
  [{class:'primary'},[[2148,2048],[2148,2160]]]],water),tile)[0];
assert.ok(withRoad.start.approach.x<withRoad.points[0].x-5);
assert.equal(withRoad.end.approach,undefined,'do not extend onto a transverse quay');
console.log('PASS only aligned connecting roads carry bank transitions');

const publicWays=bridgePaths(vectors([
  [{...road,class:'bus_guideway'},across],
  [{...road,class:'raceway'},[[1820,1820],[1960,1820]]],
  [{...footway,subclass:'stop_area'},[[1180,2300],[1310,2300]]],
  [{...footway,subclass:'corridor'},[[1210,2510],[1320,2510]]],
]),tile);
assert.equal(publicWays.length,2);
assert.ok(publicWays.every(r=>r.kind==='road'));
assert.deepEqual(bridgePaths(input,{...tile,x:16384}),[],'a valid tile coordinate is required');
assert.deepEqual(bridgePaths(input,{...tile,y:NaN}),[]);
console.log('PASS positive guideway and raceway data, no platforms or malformed tile addresses');

const segments=[
  [road,[[1130,800],[1230,800]]],
  [road,[[1230,800],[1130,800]]],
  [road,[[1230,800],[1550,800]]],
];
for(const order of [segments,segments.slice().reverse()]) {
  const single=bridgePaths(vectors(order),tile);
  assert.equal(single.length,1,'a repeated segment cannot introduce a fork');
  assert.ok(single[0].length>250 && single[0].length<251);
  assert.ok(!single[0].start.joint && !single[0].end.joint);
}

const bypass=bridgePaths(vectors([
  [road,[[800,2000],[1150,2200],[1500,2000]]],
  [road,[[800,2000],[1500,2000]]],
]),tile);
assert.equal(bypass.length,2,'a straight chord is not a duplicate of a bent crossing');
const beside=bridgePaths(vectors([
  [road,[[800,2000],[818,2000],[1360,2000]]],
  [road,[[738,2018],[1250,2018]]],
]),tile);
assert.equal(beside.length,2,'a short second segment cannot hide a longitudinal offset');
console.log('PASS reversed duplicate at a joint, alternative curved route and offset parallel ends');

const linked=bridgePaths(vectors([[road,[[1750,2048],[1900,2048]]],
  [{class:'primary'},[[1900,2048],[1930,2048]]],
  [road,[[1930,2048],[2070,2048]]]]),tile).sort((a,b)=>a.points[0].x-b.points[0].x);
assert.equal(linked.length,2);
assert.ok(linked[0].end.approach && linked[1].start.approach);
assert.ok(Math.abs(linked[0].end.approach.x-linked[1].start.approach.x)<.01,
  'sharing a short link must not make the ramps overlap');
console.log('PASS two adjacent bridges share the available road between them');

const exit=[road,[[1960,2048],[2030,2048]]];
const merging=[{...road,ramp:1},[[1960,2048],[2030,2056]]];
assert.equal(bridgePaths(vectors([exit,merging]),tile).length,1,'the ramp stays inside the carriageway');
assert.equal(bridgePaths(vectors([exit,[merging[0],[[1960,2048],[2030,2070]]]]),tile).length,2,
  'a diverging ramp outside the deck remains a separate structure');
console.log('PASS merge a narrow feeder only within the mapped road width');

// Two independent ways across the footprint of the existing Pont d'Iéna.
const besideModel=bridgePaths(vectors([
  [road,[[1159,1249],[1288,1374],[1417,1499]]],
  [{...road,layer:2},[[1413,1245],[1288,1374],[1163,1503]]],
  [footway,[[1300,1362],[1276,1386]]],
]),{...tile,x:8296,y:5636});
assert.equal(besideModel.length,1);
assert.equal(besideModel[0].level,2);
assert.ok(besideModel[0].length>135);
console.log('PASS a transverse crossing survives outside the owned span and its service links');

const plaza=bridgePaths(vectors([
  [{class:'bridge',brunnel:'bridge'},[[1900,2008],[2280,2008],[2280,2088],[1900,2088]],3],
  [footway,[[2110,2013],[2140,2013],[2140,2017],[2120,2018]]],
]),tile);
assert.equal(plaza.length,1);
assert.ok(plaza[0].width<5,'a short side passage cannot establish the width of the whole station');
assert.ok(Math.abs(plaza[0].points[0].z+20.88)<.1,'a turn stays on its actual surveyed axis');
console.log('PASS a short passage does not inherit the enclosing plaza');

const retraced=[[1600,2048],[2048,2048],[2048,1930],[2048,2048],[2500,2048]];
for(const line of [retraced,retraced.slice().reverse()]) {
  const r=bridgePaths(vectors([[footway,line]]),tile);
  const metres=r.reduce((n,s)=>n+s.length,0);
  assert.ok(Math.abs(metres-1018*40030228.88/16384/4096)<.05,'a dead end is one span, not two coincident directions');
  assert.equal(r.filter(s=>s.points.some(p=>p.z< -60)).length,1);
}
console.log('PASS a retraced spur has one physical slab in either direction');
