import assert from 'node:assert/strict';
import { fromHalfFloat } from 'three/src/extras/DataUtils.js';
import { cells } from '../src/maps/world/city-styles.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { roofAxis } from '../src/maps/world/city-roof.js';

const close=(a,b,eps=.003)=>assert.ok(Math.abs(a-b)<=eps,a+' != '+b);
const rotate=(x,y)=>({x:512+.8*x-.6*y,y:512+.6*x+.8*y});
const rect=[rotate(-10,-5),rotate(10,-5),rotate(10,5),rotate(-10,5),rotate(-10,-5)];
const build=(shape,key=0,more={},ring=rect)=>makeCityMesh([{
  rings:[ring],corners:4,cx:0,cz:0,height:9,base:0,area:200,key,zone:'residential',
  tags:{building:'house','roof:material':'tiles','roof:shape':shape,'roof:height':2,...more},
}],{road:()=>0},{lat:37,size:768,cityProfile:'high'},1024,1024);

const hip=build('hipped',128),gable=build('gabled'),flat=build('flat',128);
assert.equal(hip.pos.length,gable.pos.length);
const pyramid=build('pyramidal');
assert.equal(pyramid.pos.length,(12+16)*3);
for(let j=0;j<12;j+=3)assert.deepEqual([...pyramid.pos.slice(j*3+3,j*3+6)],[0,9,0]);
assert.equal(flat.pos.length,20*3);
assert.equal(build(undefined,128).pos.length,gable.pos.length);
assert.equal(build('dome').pos.length,flat.pos.length);
assert.equal(build('gabled',0,{},[rect[0],rect[1],rect[0],rect[3],rect[0]]),null);
const axis={};
roofAxis(axis,rect.slice(0,4).flatMap(p=>[p.x,p.y]).concat([4,1,412,80]),4);
close(axis.ux,.8);close(axis.uz,.6);
for(const [i,j,len] of [[0,1,20],[1,2,10]]) {
  const u=fromHalfFloat(flat.uv[2*i])-fromHalfFloat(flat.uv[2*j]);
  const v=fromHalfFloat(flat.uv[2*i+1])-fromHalfFloat(flat.uv[2*j+1]);
  close(Math.hypot(u,v)*6,len,.02);
  close(i?u:v,0);
}
for(const [mesh,count] of [[hip,0],[gable,2]]) {
  const {normal,pos,uv,layer}=mesh;
  assert.equal(Math.max(...pos.filter((v,i)=>i%3===1)),9);
  let side=0,area=0;
  for(let i=0;i<18;i+=3) {
    const x=pos[3*i],z=pos[3*i+2],ax=pos[3*i+3]-x,az=pos[3*i+5]-z;
    const bx=pos[3*i+6]-x,bz=pos[3*i+8]-z;
    const part=(az*bx-ax*bz)*.5;
    assert.ok(part>=-.0001);
    area+=part;
    if(normal[3*i+1]===0) {
      assert.equal(cells[layer[2*i]].name,'blank_stucco');
      side++;
    } else assert.equal(cells[layer[2*i]].name,'roof_tile');
    for(let k=i;k<i+3;k++) {
      const y=pos[k*3+1];
      assert.ok(y===7||y===9);
      if(y===7)close(fromHalfFloat(uv[k*2+1]),0);
    }
  }
  close(area,200);assert.equal(side,count);
  // The two long slopes agree across their common triangle diagonals.
  for(const i of [0,9])for(const [a,b] of [[0,3],[2,4]])for(let j=0;j<2;j++) {
    assert.equal(uv[(i+a)*2+j],uv[(i+b)*2+j]);
  }
}
close(6*fromHalfFloat(gable.uv[3]),Math.hypot(5,2));
assert.deepEqual(gable,build('gabled'));
console.log('PASS surveyed hip and gable outlines, eaves, rise, winding and slope-correct atlas coordinates');
