// CPU only. Houses on a slope: the walls below the entrance.
import assert from 'node:assert/strict';
import { DataUtils, ShaderLib } from 'three';
import { cityMaterialLayers } from '../src/world-sf/city_material.js';
import { applyCityFoundation } from '../src/maps/world/city-foundation.js';
import { extendWalls, fitToGrade, markWalls } from '../src/maps/world/building-grade.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { cells, layerName, named } from '../src/maps/world/city-styles.js';

const half=DataUtils.fromHalfFloat;
const ring=[[502,507],[522,507],[522,517],[502,517],[502,507]].map(([x,y])=>({x,y}));
const house=(tags,height,zone='residential',road=0,base=0,lat=37,k=.8)=>makeCityMesh([{rings:[ring.map(({x,y})=>({x:512+k*(x-512),y:512+k*(y-512)}))],corners:4,cx:0,cz:0,height,base,
  area:200*k*k,key:0,zone,tags}],{road:()=>road},{lat,size:768},1024,1024);
// Every wall quad: [bottom, top, V at the bottom, V at the top, alpha, layer].
function walls({pos,uv,normal,tint,layer}) {
  const out=[];
  for(let i=0;i+3<pos.length/3;i++) {
    if(normal[i*3+1]||pos[i*3+1]!==pos[i*3+4]||!(pos[i*3+7]>pos[i*3+1]))continue;
    assert.equal(uv[i*2+1],uv[i*2+3],'both ends of a wall');
    out.push([pos[i*3+1],pos[i*3+7],half(uv[i*2+1]),half(uv[i*2+5]),tint[i*4+3],layer[i*2]]);
    i+=3;
  }
  return out;
}

// The mark: only walls with windows that start at the ground have it.
let marked=0,shops=0;
for(const [tags,height,zone,road,base] of [[{building:'house'},6],[{building:'apartments'},15],[{building:'apartments'},15,'residential',2],
  [{building:'retail'},12,'commercial',2],[{building:'office'},60,'commercial',2],[{building:'warehouse'},9,'industrial'],[{building:'apartments'},24,'residential',0,9]])for(const lat of [37,48.8]) {
  const source=house(tags,height,zone,road,base,lat),list=walls(source);
  assert.ok(list.length>=4);
  for(const [bottom,top,lo,,alpha,index] of list) {
    if(alpha===255)continue;
    marked++;
    assert.ok(bottom<0&&top>0&&lo<0,'stands on its foundation');
    assert.ok([0,1,66].includes(alpha),'masonry under a small plan');
    if(alpha===0)shops++;
    if(index<cells.length) {
      assert.ok(cells[index].floors,'no windows on '+layerName(index));
      if(alpha)assert.equal(alpha,cells[index].floors>1?1:66,'one floor of '+layerName(index));
    }
  }
  if(base)assert.ok(list.every(wall=>wall[4]===255),'a raised part has none');
  for(let i=0;i<source.pos.length/3;i++)if(source.normal[i*3+1])assert.equal(source.tint[i*4+3],255,'nor has a roof');
}
assert.ok(marked>20&&shops>0,'houses and shops');

// Down a slope the picture keeps its scale, the entrance stays where it was.
const source=house({building:'apartments'},15),{pos,uv,tint}=source,before=walls(source),roof=[...uv];
const end=pos.length/3;
for(const extend of [6.5,.4,11]) {
  extendWalls(pos,uv,tint,0,end,0,extend);
  for(let i=1;i<pos.length;i+=3)if(pos[i]<-.1)pos[i]-=extend;
}
for(const [i,[bottom,top,lo,hi]] of walls(source).entries()) {
  const [y,Y,v,V]=before[i];
  assert.equal(top,Y);assert.equal(hi,V);
  if(y>=0) {assert.equal(bottom,y);assert.equal(lo,v);continue;}
  assert.ok(Math.abs(bottom-y+17.9)<1e-4);
  assert.ok(Math.abs((hi-lo)/(top-bottom)-(V-v)/(Y-y))<2e-4,'the scale of the picture');
}
for(let i=0;i<end;i++)if(source.normal[i*3+1])assert.equal(uv[i*2+1],roof[i*2+1],'the roof keeps its picture');

// On a deep drop more floors keep their windows, always whole ones, and five
// metres or more above the ground are plain. The way down makes no difference.
let deep=0;
for(const [tags,height,road] of [[{building:'apartments'},15,0],[{building:'apartments'},15,2],[{building:'house'},6,0],[{building:'office'},60,0],[{building:'retail'},12,2]])
for(const depth of [.5,4,9,17,46,150]) {
  const ways=[[depth],[depth*.3,depth*.25,depth*.45]].map(steps=>{
    const made=house(tags,height,'residential',road),n=made.pos.length/3,first=walls(made);
    for(const step of steps) {
      const marks=[...made.tint],more=extendWalls(made.pos,made.uv,made.tint,0,n,0,step);
      assert.equal(more,marks.some((x,i)=>x!==made.tint[i]),'says what it changed');
      for(let i=1;i<made.pos.length;i+=3)if(made.pos[i]<-.1)made.pos[i]-=step;
    }
    return walls(made).map(([bottom,top,lo,hi,alpha],i)=>{
      const old=first[i][4],rows=alpha&63,unit=old&64?2:1;
      if(old===255||!old) {assert.equal(alpha,old,'no windows, or a shop front');return alpha;}
      assert.equal(alpha&192,old&192);
      assert.ok(rows>=unit&&rows%unit===0,'whole floors');
      const rate=(hi-lo)/(top-bottom),plain=-bottom-rows/2/rate,storey=unit/2/rate;
      if(rows>unit)assert.ok(plain>4.9,'a plain foot of '+plain+' m');
      if(rows+unit<64)assert.ok(plain<5.1+storey,plain+' m of plain wall');
      if(rows>unit)deep++;
      return alpha;
    });
  });
  assert.deepEqual(ways[1].map(a=>a===255?a:a&192),ways[0].map(a=>a===255?a:a&192));
  ways[0].forEach((a,i)=>assert.ok(a===255||Math.abs((a&63)-(ways[1][i]&63))<=(a&64?2:1),'in one step or in three'));
}
assert.ok(deep>20);

// Under a large plan the windows go on until its ground is known to be steep,
// and return when better relief says otherwise.
{
  const large=house({building:'apartments'},15,'residential',0,0,48.8,3),n=large.pos.length/3;
  const marks=[...large.tint],entry={source:large,axes:[1,0,0,1],mesh:{position:{x:0,z:0}}},grade={};
  const flat=walls(large).map(wall=>wall[4]);
  assert.ok(flat.some(alpha=>alpha===129||alpha===194)&&flat.every(alpha=>alpha>=128));
  const steep=slope=>{
    fitToGrade(grade,entry,0,n,0,0,x=>slope*(x-large.anchors[0]));
    return grade.steep;
  };
  assert.equal(steep(.1),false,'a low hill');
  assert.equal(steep(.6),true);
  markWalls(large.pos,large.tint,0,n,0,true);
  assert.deepEqual(walls(large).map(wall=>wall[4]),flat.map(alpha=>alpha===255?255:alpha-128));
  for(let i=0;i<n;i++)assert.equal(large.tint[i*4+3],marks[i*4+3]===255?255:marks[i*4+3]-128,'all four corners');
  assert.equal(steep(.1),false);
  markWalls(large.pos,large.tint,0,n,0,false);
  assert.deepEqual([...large.tint],marks);
}

// The shader: read the two rules and run them.
const layers=cityMaterialLayers([],{nightWin:true,litSpread:true,winGain:1,streetBounce:true},true);
for(const m of [layers.material,layers.materialFar]) {
  const key=m.customProgramCacheKey();
  applyCityFoundation(m);
  assert.notEqual(m.customProgramCacheKey(),key);
  const s={...ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(s);
  const limit=new Function('aTint','const {floor}=Math,mod=(a,b)=>a%b;return '+/vFooting = (.*);/.exec(s.vertexShader)[1]);
  const plain=new Function('vFooting','vFacade','return '+/bool footing=(.*);/.exec(s.fragmentShader)[1]);
  const stone=(alpha,y)=>plain(limit({a:alpha/255}),{y});
  for(const alpha of [255,128,129,140,194])assert.ok(!stone(alpha,-9),'an unmarked wall and no steep slope');
  assert.ok(!stone(0,.01)&&stone(0,-.01),'below a shop');
  assert.ok(!stone(1,-.49)&&stone(1,-.51),'one of two floors keeps its windows');
  assert.ok(!stone(66,-.99)&&stone(66,-1.01),'a picture of one floor');
  assert.ok(!stone(7,-3.49)&&stone(7,-3.51)&&!stone(126,-30.9)&&stone(126,-31.1),'a deep drop');
  // All three samples follow, so no window is lit at night.
  const at=s.fragmentShader.indexOf('if(footing)cityUV.z='+named.blank_stucco.index+'.;');
  assert.ok(at>0);
  for(const name of ['tCityAlbedo','tCityMat','tCityNrm'])assert.ok(s.fragmentShader.indexOf('texture('+name+', cityUV)')>at,name);
  assert.ok(s.fragmentShader.includes('if(footing)cityTint='));
  const reach=new Function('vFooting','vFacade','const {abs,max}=Math;return '+/float low = exp2\(-0.74 \* (.*)\);/.exec(s.fragmentShader)[1]);
  for(const alpha of [0,1,66,127,128,129,194,254])assert.deepEqual([reach(limit({a:alpha/255}),{y:-3}),reach(limit({a:alpha/255}),{y:2})],[0,2],'the street lights a foundation');
  assert.deepEqual([reach(limit({a:1}),{y:-3}),reach(limit({a:1}),{y:2})],[3,2],'and no blank wall, hall or roof');
}
console.log('PASS foundations: marked walls, picture scale down a slope, whole floors of windows and plain masonry');
