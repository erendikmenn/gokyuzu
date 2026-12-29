import assert from 'node:assert/strict';
import {routeProjection} from '../src/maps/world/game-route.js';
import {airborneShots,capturePose,tagPair,installFrameContext,correlateFrames} from '../tools/qa/pair-track.mjs';

// Rendered coordinates are east / south. Exercise the date line and a
// high-latitude crossing, including a still spanning two geodetic longitudes.
for (const [start,end,first,last] of [
  [[4.76389,52.308601],[2.55,49.01],[3.818,50.911],[3.817,50.909]],
  [[-122.375,37.619],[139.78,35.55],[-179.9992,46.5],[179.9992,46.5]],
  [[-74,40.6],[104.15,30.58],[12.55,88.91],[12.56,88.91]],
]) {
  const anchors=[start,end].map(([lon,lat])=>({lon,lat}));
  const projection=routeProjection(...anchors);
  const xy=p=>{
    const [x,north]=projection.fwd(...p);
    return {x,z:-north};
  };
  const samples=[xy(start),xy(end)], menu={label:'menu'};
  const frame={label:'air001',before:xy(first),after:xy(last)};
  tagPair({anchors,metrics:{samples},screenshots:[menu,frame]});
  assert.deepEqual(samples.map(p=>[p.lon,p.lat]),[start,end]);
  assert.deepEqual([frame.before,frame.after].map(p=>[p.lon,p.lat]),[first,last]);
  assert.deepEqual(menu,{label:'menu'});
}
assert.throws(()=>tagPair({anchors:[]}),/anchors/);
for (const n of [-1,1.5,201,NaN]) assert.throws(()=>airborneShots(n));
const shot=airborneShots(4);
assert.deepEqual([NaN,100,88,80,80,99,75,35,34,12,1,0].map(shot),[
  undefined,undefined,undefined,'air001',undefined,undefined,undefined,'air003',undefined,'air004',undefined,undefined,
]);
assert.equal(airborneShots(0)(100),undefined);
console.log('PASS distance-based stills and georeferenced flight QA across the date line and high latitudes');

// The program counter changes during the frame that *causes* the next
// slow timestamp. Nearest field and nearest stand need not be the same.
const renderer={info:{programs:{length:40}}};
let fieldReads=0;
const airfields=[
  {id:'PORT',x:30,z:40},
  {x:510,z:0,elevation:100,gate:{icao:'EHAM',id:'E20',x:0,z:3000}},
  {x:0,z:600,elevation:140,gate:{icao:'OTHER',ref:'A',x:0,z:3020}},
];
const terrain={stats:{colourSource:'s2/20',heightSource:'dem',regionBlend:.42},
  get fields() { fieldReads++;return airfields; }};
const scope={__game:{renderer,view:{position:{x:0,z:0,y:4100},agl:3999.997,
  altitude:4100,autopilot:{mode:'NAV DES'},onGround:false},world:{terrain}}};
installFrameContext(scope);
renderer.info.programs.length++;
assert.equal(scope.__pairFrame(false),undefined);
assert.equal(fieldReads,0,'no airport work on the common path');
renderer.info.programs.length+=2;
const gap=scope.__pairFrame(true);
assert.deepEqual([gap.programs,gap.programDelta,gap.previousProgramDelta],[43,2,1]);
assert.deepEqual([gap.nearestField,gap.fieldDistanceM,gap.nearestGateField,gap.gate],['PORT',50,'EHAM','E20']);
assert.deepEqual([gap.gateDistanceM,gap.gateSlantM,gap.ap,gap.agl],[3000,5000,'NAV DES',4000]);
assert.deepEqual([gap.colourSource,gap.heightSource,gap.regionBlend],['s2/20','dem',.42]);
airfields.length=0;
delete renderer.info.programs;
const missing=scope.__pairFrame(true);
for (const k of ['nearestField','nearestGateField','gate','fieldDistanceM','gateDistanceM','gateSlantM','programs','programDelta']) {
  assert.equal(missing[k],null,k);
}
const stall={start:350,end:550,x:0,z:0};
const report={anchors:[{lat:1,lon:2},{lat:3,lon:4}],screenshots:[
  {label:'before',start:300,end:350},{label:'service',start:349,end:352}],
  metrics:{samples:[],stalls:[stall],longFrames:[
    {start:300,duration:50},{start:314,duration:90},{start:435,duration:132.25},{start:550,duration:80},
  ]}};
tagPair(report);
correlateFrames(report);
assert.deepEqual([stall.lat,stall.lon],[1,2]);
assert.deepEqual(stall.captures,['service']);
assert.deepEqual(stall.longFrames,[
  {index:1,durationMs:90,overlapMs:54},{index:2,durationMs:132.25,overlapMs:115},
]);
console.log('PASS slow-frame positions, surface sources, program changes, slant and wall-clock overlap');

// A chase camera looking east while an aircraft flies north must not
// report its nose direction as the view direction.
{
  const plane={heading:355,simTime:3,position:{x:8,y:15,z:-4},altitude:15};
  const tags=[{x:-1,y:-1,z:0,w:0},{x:240,y:317,z:.75,w:2}];
  const terrain={stats:{colourSource:'survey-4',colourPage:'s2/4/240/317.webp'},
    surveyPages:{uPhotoPage:{value:tags}}};
  const matrix=[0,0,1,0, 0,1,0,0, -1,0,0,0, 0,10,-10,1];
  const scene={__game:{readyAt:1,view:plane,camera:{matrixWorld:{elements:matrix},fov:63},
    cameraRig:{mode:'chase'},world:{terrain,runways:{headingOffset:()=>10}}}};
  const {pose}=capturePose(scene);
  assert.equal(pose.trueHeading,5);
  assert.equal(pose.camera.trueHeading,100);
  assert.equal(pose.camera.mode,'chase');
  assert.equal(pose.surface.source,'survey-4');
  matrix[8]=0;matrix[9]=-1;tags[1].x=-1;
  assert.equal(pose.camera.matrix[8],-1);
  assert.deepEqual(pose.surface.images,[[1,240,317,.75,2]]);
  assert.equal(capturePose(scene).pose.camera.trueHeading,null);
  assert.equal(capturePose({}).pose,undefined);
}
console.log('PASS optional camera and page tags in stills');
