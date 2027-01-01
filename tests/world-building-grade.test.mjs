import assert from 'node:assert/strict';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { fitToGrade,followGrade } from '../src/maps/world/building-grade.js';

const entry={axes:[1,0,0,1],mesh:{position:{x:220,z:-110}},source:{
  pos:new Float32Array([-8,4,-2, 8,4,-2, 8,4,2, -8,4,2, -8,-3,-2, 8,-3,-2, 8,4,-2, -8,4,-2]),
  normal:new Int8Array([0,127,0,0,127,0,0,127,0,0,127,0,0,0,-127,0,0,-127,0,0,-127,0,0,-127]),
}};
const grade={};
fitToGrade(grade,entry,0,8,0,19,()=>19);
assert.deepEqual(grade,{height:19,extend:0,steep:false});
const slope=x=>19+.75*(x-220);
fitToGrade(grade,entry,0,8,0,19,slope);
assert.ok(Math.abs(grade.height+4-slope(228)-1.65)<1e-6);
assert.ok(Math.abs(grade.height-3-grade.extend-slope(212)+.25)<1e-6);
const previous=grade.height;
for(let i=1;i<24;i+=3)entry.source.pos[i]+=previous-(entry.source.pos[i]<0?grade.extend:0);
fitToGrade(grade,entry,0,8,previous,19,slope);
assert.ok(Math.abs(grade.height-previous)<1e-5);
assert.ok(grade.extend<1e-5);
entry.axes=[0,1,-1,0];
fitToGrade(grade,entry,0,8,previous,19,(_x,z)=>19+.75*(z+110));
assert.ok(Math.abs(grade.height-previous)<1e-5);
entry.source.pos[13]=previous+2;
fitToGrade(grade,entry,0,8,previous,19,()=>50);
assert.deepEqual(grade,{height:19,extend:0,steep:false},'authored elevated structure');
// The down-slope gable faces are vertical but still belong to the roof.
// Put the uphill corner after them in draw order. A model that stops on
// the first vertical face leaves the far eave below the hillside.
for(const [shape,unique] of [['gabled',6],['hipped',6],['pyramidal',5],['flat',4]]) {
  const ring=[[502,507],[522,507],[522,517],[502,517],[502,507]].map(([x,y])=>({x,y}));
  const source=makeCityMesh([{rings:[ring],corners:4,cx:0,cz:0,height:9,base:0,
    area:200,key:0,zone:'residential',tags:{building:'house','roof:shape':shape,'roof:height':2}}],
    {road:()=>0},{lat:37,size:768},1024,1024);
  const lot={source,axes:[1,0,0,1],mesh:{position:{x:0,z:0}}};
  const probes=[];
  fitToGrade(grade,lot,0,source.pos.length/3,0,25,(x,z)=>{
    probes.push(x+','+z);
    return 25+2*z;
  });
  assert.equal(probes.length,unique,shape);
  assert.equal(new Set(probes).size,unique,shape);
  const eave=shape==='flat'?9:7;
  assert.ok(Math.abs(grade.height+eave-36.65)<1e-5,shape);
  assert.ok(grade.height+Math.min(...source.pos.filter((_,i)=>i%3===1))-grade.extend<=14.76);
}
console.log('PASS flat and sloped pads, roof headroom, retaining skirt, re-sampling and rotated projection');

// A town wall takes the slope below each corner and keeps its height.
{
  const source={pos:new Float32Array([-200,10,0, 200,10,0, -200,-5,0, 200,-5,0])};
  const wall={source,axes:[1,0,0,1],mesh:{position:{x:0,z:0}}},ground=new Float32Array(4);
  const hill=x=>200+x/4;
  assert.equal(followGrade(wall,0,4,ground,hill),true);
  assert.deepEqual([1,4,7,10].map(i=>source.pos[i]),[160,260,145,245]);
  assert.equal(followGrade(wall,0,4,ground,hill),false,'settled wall stays');
  assert.equal(followGrade(wall,0,4,ground,()=>NaN),false,'missing ground');
  followGrade(wall,0,4,ground,()=>0);
  assert.deepEqual([1,4,7,10].map(i=>source.pos[i]),[10,10,-5,-5],'no drift');
}
