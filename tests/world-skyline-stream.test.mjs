import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import * as T from 'three';
import { gameCity } from '../src/maps/world/game-city.js';
import { skylineCount } from '../src/maps/world/game-skyline.js';
import { skylineMesh,skylinePage,pageSpan } from '../src/maps/world/skyline.js';
import { skylineBlocks,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { styleFor } from '../src/maps/world/city-styles.js';

// The layer leaves work for the next frame once a frame has used its share of
// real time. A busy machine must not decide which frame this test looks at.
performance.now=()=>0;

const plans=Array.from({length:6},(_,k)=>{
  const u=500+25*k,v=511;
  const ring=[[u,v],[u+15,v],[u+15,v+12],[u,v+12],[u,v]].map(([x,y])=>({x,y}));
  return {rings:[ring],zone:'',tags:{},corners:4,height:80-k,area:180,base:0,key:k,cx:u+7.5-512,cz:5};
});
// Towers whose crown comes before the shaft that carries it. For each
// number of blocks, how low does the first tower reach?
{
  const block=(u,base,height,size=15,v=511)=>({...plans[0],base,height,area:400,cx:u+size/2-512,cz:v+size/2-512,
    rings:[[[u,v],[u+size,v],[u+size,v+size],[u,v+size],[u,v]].map(([x,y])=>({x,y}))]});
  const unit=pageSpan(0)/8/1024;
  // Not through skylineBlocks: it has rules of its own for raised parts.
  const cell=list=>{
    const blocks=list.map((p,rank)=>({points:p.rings[0].slice(0,-1),height:p.height,base:p.base,rank,seed:rank,style:styleFor(p,0,0,false)}));
    return skylinePage(Uint8Array.from(packPage(1024,1024,[packCell(8192,8192,blocks)])).buffer,{x:1024,y:1024})[0];
  };
  const mesh=(...list)=>{
    const m=skylineMesh(cell(list));
    assert.deepEqual([...m.ranks],list.map((_,i)=>i));
    assert.equal(m.faces.length,m.ends.at(-1));
    assert.equal(m.anchors.at(-1),m.pos.length/3);
    list.forEach((p,i)=>{
      // Each block has its own place on the ground, and a copy settles with its crown.
      assert.ok(Math.abs(m.anchors[3*i]/unit-p.cx)<1&&Math.abs(m.anchors[3*i+1]/unit-p.cz)<1,'place of block '+i);
      for(const v of m.faces.subarray(i?m.ends[i-1]:0,m.ends[i]))assert.ok(v>=(i?m.anchors[3*i-1]:0)&&v<m.anchors[3*i+2],'vertices of block '+i);
    });
    return m;
  };
  const lowest=(m,n,left=-13,right=4)=>{
    let y=Infinity;
    for(const v of m.faces.subarray(0,m.ends[n-1])) {
      const x=m.pos[3*v]/unit;
      if(x>left&&x<right)y=Math.min(y,m.pos[3*v+1]);
    }
    return Math.max(0,Math.round(y));
  };
  const reach=(...list)=>{const m=mesh(...list);return list.map((_,i)=>lowest(m,i+1,-13,90));};
  // The metro station below Connaught Place is in the archive and not drawn.
  {
    const lat=28.63317,lon=77.21932,fx=(lon+180)/360*16384,fy=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192,x=Math.floor(fx),y=Math.floor(fy);
    const at=(u,v,height,rank)=>({points:[[-30,-30],[30,-30],[30,30],[-30,30]].map(([a,b])=>({x:Math.round(u+a),y:Math.round(v+b)})),height,base:0,rank,seed:rank,style:styleFor(block(0,0,9),0,0,false)});
    const list=[at(300,300,40,0),at((fx-x)*1024,(fy-y)*1024,10.5,1),at(700,200,9,2)];
    const page=skylinePage(Uint8Array.from(packPage(x>>3,y>>3,[packCell(x,y,list)])).buffer,{x:x>>3,y:y>>3})[0];
    assert.deepEqual([...skylineMesh(page).ranks],[0,2]);
  }
  const house=block(700,0,90),crown=block(500,100,140),shaft=block(503,0,100,10);
  assert.deepEqual(reach(crown,house,shaft),[0,0,0]);
  assert.deepEqual(reach(block(500,140,180),house,crown,shaft),[0,0,0,0],'the crown stands on a part that is raised too');
  assert.deepEqual(reach(crown,house,block(503,0,96,10)),[0,0,0],'a gap of one storey');
  assert.deepEqual(reach(crown,house,block(503,0,95,10)),[100,100,0],'nothing reaches the crown');
  assert.deepEqual(reach(crown,house,block(560,0,100)),[100,100,0],'a shaft beside it carries nothing');
  assert.deepEqual(reach(crown,house,block(560,0,100,15,570)),[100,100,0],'nor one across the corner');
  assert.deepEqual(reach(crown,house,block(513,0,100)),[100,100,0],'nor one that only touches the edge');
  assert.deepEqual(reach(crown,house,block(509,0,100)),[0,0,0],'more than a quarter');
  assert.deepEqual(reach(block(500,20,90),house,block(500,0,20)),[0,0,0]);
  assert.deepEqual(reach(block(500,19,90),house,block(500,0,19)),[19,19,0],'a low gap does not show from afar');
  // A wide house next to the tower overlaps it too. The shaft fits better.
  assert.equal(lowest(mesh(crown,block(505,0,110,40),block(500,0,100)),1,-13,-9),0);
  // An arch: both legs come with the top.
  const arch=mesh(block(500,40,50,30),house,block(500,0,40,10),block(520,0,40,10));
  assert.equal(lowest(arch,1,-13,-1),0);
  assert.equal(lowest(arch,1,7,19),0);
  // Pylons through the deck, two halves, and thin shafts just outside the slab.
  const around=(size,top,...at)=>at.map(([u,v])=>block(500+u,0,top,size,511+v)),corners=[[0,0],[34,0],[0,34],[34,34]];
  const feet=(m,at,size)=>at.forEach(([u,v])=>{
    let y=Infinity;
    for(const i of m.faces.subarray(0,m.ends[0])) {
      const a=m.pos[3*i]/unit+12-u,b=m.pos[3*i+2]/unit+1-v;
      if(a>-.1&&a<size+.1&&b>-.1&&b<size+.1)y=Math.min(y,m.pos[3*i+1]);
    }
    assert.ok(y<1,'leg at '+u+','+v+': '+y);
  });
  for(const top of [50,62])feet(mesh(block(500,40,50,40),house,...around(6,top,...corners)),corners,6);
  const outside=[[-1,10],[40,10]];   // a unit is 2.4 m here
  feet(mesh(block(500,40,50,40),house,...around(1,40,...outside)),outside,1);
  {
    const half=(u,base,height,w)=>{const p=block(u,base,height,40);return {...p,rings:[[[u,511],[u+w,511],[u+w,551],[u,551],[u,511]].map(([x,y])=>({x,y}))],cx:u+w/2-512};};
    for(const top of [40,50])feet(mesh(half(500,40,50,40),house,half(500,0,top,20),half(520,0,top,20)),[[0,0],[20,0]],20);
  }
  // The box of an L-shaped neighbour covers the crown, the L does not.
  {
    const ring=[[480,480],[540,480],[540,490],[490,490],[490,540],[480,540],[480,480]].map(([x,y])=>({x,y}));
    const bent={...block(480,0,120,60,480),rings:[ring],corners:6};
    assert.equal(lowest(mesh(block(500,100,140,16,500),house,bent,block(500,0,100,16,500)),1,-12,4),0);
    // One that stands 2 m beside a deck does not carry it either.
    const close=[[489,500],[499,500],[499,552],[540,552],[540,562],[489,562],[489,500]].map(([x,y])=>({x,y}));
    feet(mesh(block(500,40,50,40),house,{...block(489,0,60,62,500),rings:[close],corners:6,cx:2.5},...around(6,40,...corners)),corners,6);
  }
  // A diagonal bridge over a quarter of low houses brings its two ends only.
  {
    const ring=[[400,400],[406,400],[520,514],[520,520],[514,520],[400,406],[400,400]].map(([x,y])=>({x,y}));
    const bridge={...block(400,40,50,120,400),rings:[ring],corners:6},houses=[];
    for(let u=410;u<520;u+=18)for(let v=410;v<520;v+=18)if(Math.abs(u-v)>17)houses.push(block(u,0,52-houses.length/10,8,v));
    const ends=[block(401,0,40,5,401),block(514,0,40,5,514)];
    const size=(...list)=>mesh(...list).ends[0];
    assert.equal(size(bridge,...houses,...ends),size(bridge,house,...ends));
    assert.ok(size(bridge,house,...ends)>size(bridge,house));
  }
  // Two bars that cross: no corner of one is near the other.
  {
    const bar=(w,h,base,top)=>({...block(500,base,top,40),rings:[[[520-w,520-h],[520+w,520-h],[520+w,520+h],[520-w,520+h],[520-w,520-h]].map(([x,y])=>({x,y}))],cx:8,cz:8});
    assert.equal(lowest(mesh(bar(20,10,100,140),house,bar(10,20,0,100)),1,-12,29),0);
  }
  // The walls of a copy lie inside its own block in a court as well.
  {
    const ring=[[500,500],[540,500],[540,540],[530,540],[530,510],[510,510],[510,540],[500,540],[500,500]].map(([x,y])=>({x,y}));
    const bent={...block(500,0,100,40,500),rings:[ring],corners:8},m=mesh({...bent,base:100,height:140},house,bent);
    const inner=new Set();
    for(const v of m.faces.subarray(0,m.ends[0]))if(m.pos[3*v+1]<99.95){const x=m.pos[3*v]/unit+12;if(x>5&&x<20)inner.add(+((10-x)*unit).toFixed(1));}
    assert.deepEqual([...inner],[.8],'inset of the court');
  }
  // Every copy has room for its walls, also when only the first block is asked for.
  {
    const eight=[0,12,24,34].flatMap(u=>[[u,0],[u,34]]),list=[block(500,40,50,40),house,...around(6,40,...eight)];
    const one=skylineMesh(cell(list),1),all=mesh(...list);
    assert.equal(one.ends[0],all.ends[0]);
    feet(one,eight,6);
  }
  // The shaft comes once, with the first crown that needs it. Anything else that ends there stays behind.
  const size=(m,i)=>m.ends[i]-(i?m.ends[i-1]:0);
  const two=mesh(crown,block(500,100,130),house,shaft);
  assert.ok(size(two,0)>size(two,1));
  const full=block(500,0,100);
  assert.equal(size(mesh(crown,house,full,block(500,0,97,8)),0),size(mesh(crown,house,full),0));
  // The copy stays inside its own block, which can follow later.
  {
    const m=mesh(crown,house,full),box=(i,low)=>{
      let x=Infinity,y=-Infinity;
      for(const v of m.faces.subarray(i?m.ends[i-1]:0,m.ends[i]))if(m.pos[3*v+1]<101&&(!low||m.pos[3*v+1]<99.95)){x=Math.min(x,m.pos[3*v]);y=Math.max(y,m.pos[3*v+1]);}
      return [x,y];
    };
    const [x,y]=box(0,true),[X,Y]=box(2);
    assert.ok(x-X>.7&&x-X<.9,'inset '+(x-X));
    assert.ok(Y-y>.2&&Y-y<.4,'top '+(Y-y));
  }
  // It takes no detail from the others, and each block keeps its own place on the ground.
  const a=mesh(crown,house,full),b=mesh(full,crown,house);
  assert.equal(size(a,1),size(b,2));
  assert.deepEqual([...a.anchors.subarray(3,5)],[...b.anchors.subarray(6,8)]);
  assert.ok(Math.abs(a.anchors[3]/unit-(707.5-512))<1);
}

const lon=.5*360/16384,lat=Math.atan(Math.sinh(-Math.PI/16384))*180/Math.PI;
const key='skyline52/1024-1024';
const blocks=skylineBlocks(plans,1024,1024,lat,lon);
let buf=gzipSync(packPage(1024,1024,[packCell(8192,8192,blocks)]));
let calls=0,origin=0,gnd=37,avoid=false;
globalThis.irtifaHasAsset=k=>k===key;
globalThis.irtifaSurface=async k=>{assert.equal(k,key);calls++;return buf;};
const group=new T.Group(),stats={},ctx={quality:{cityLodScale:1}};
const utm={fwd:(u,v)=>[(u-lon)*111195+origin,(v-lat)*111195]};
const layer=gameCity(group,utm,()=>gnd,()=>avoid,false,stats,null,ctx);
const run=(alt=100,dt=.1)=>layer.update({lon,lat,x:origin,z:0,altitudeM:alt},dt);
run();
for(let j=0;j<50&&stats.skylineBlocks!==6;j++) {
  await new Promise(resolve=>setTimeout(resolve,5));
  run();
}
assert.equal(stats.skylineBlocks,6);
assert.equal(stats.skylinePages,1);
assert.equal(calls,1);
const far=group.getObjectByName('world-skyline-8192-8192');
assert.ok(far.visible);
assert.equal(far.geometry.attributes.position.getY(0),117);
const total=far.geometry.drawRange.count;
const tile={key:'8192-8192',x:8192,y:8192,slot:0};
const detailed=n=>makeCityMesh(plans.slice(0,n),{road:()=>0},{x:tile.x,lat,size:768},1024,1024);
layer.install(tile,detailed(2));
run();
assert.equal(stats.buildings,2);
assert.equal(stats.skylineBlocks,4);
assert.ok(far.geometry.drawRange.start>0);
assert.equal(far.geometry.drawRange.count+far.geometry.drawRange.start,total);
// The outline of a palace in front and an added house behind are not in the archive. They take no far building away.
layer.install(tile,makeCityMesh([{...plans[0],place:0},...plans.slice(0,2).map((p,i)=>({...p,place:i+1})),{...plans[5],height:6,inferred:true}],
  {road:()=>0},{x:tile.x,lat,size:768},1024,1024));
run();
assert.equal(stats.buildings,4);
assert.equal(stats.skylineBlocks,4,'far buildings behind a palace');
layer.install(tile,detailed(6));
run();
assert.equal(stats.skylineBlocks,0);
assert.equal(far.visible,false);
layer.install(tile,null);
run();
assert.equal(stats.skylineBlocks,6);
assert.equal(far.geometry.drawRange.start,0);
origin=2500;gnd=46;
layer.reproject();run(150,2);
assert.ok(Math.abs(far.matrix.elements[12]-origin)<.001);
assert.equal(far.geometry.attributes.position.getY(0),126);
avoid=true;run(150,2);
assert.equal(stats.skylineBlocks,0);
avoid=false;
ctx.quality.cityLodScale=.55;run();
assert.equal(stats.skylineBlocks,2);
run(14000,3);
assert.equal(stats.skylineBlocks,0);
assert.equal(stats.skylineCells,0);
assert.equal(group.children.length,0);
run();
assert.equal(calls,1,'a climb retains the same compact page without keeping its geometry');
assert.equal(stats.skylineBlocks,2);
group.visible=false;run();
assert.equal(group.children.length,0);
layer.dispose();
{
  // In low quality two of these six blocks fit, and no more. The first is a crown. Its shaft is the fifth.
  const list=plans.map((p,i)=>i===0?{...p,base:60}:i===4?{...p,rings:plans[0].rings,cx:plans[0].cx}:p);
  buf=gzipSync(packPage(1024,1024,[packCell(8192,8192,skylineBlocks(list,1024,1024,lat,lon))]));
  origin=0;
  const view=new T.Group(),seen={},city=gameCity(view,utm,()=>gnd,()=>false,false,seen,null,{quality:{cityLodScale:.55}});
  for(let j=0;j<50&&!seen.skylineBlocks;j++) {
    city.update({lon,lat,x:0,z:0,altitudeM:100},.1);
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.equal(seen.skylineBlocks,2);
  const {geometry:g}=view.getObjectByName('world-skyline-8192-8192');
  const low=Math.min(...Array.from(g.index.array.subarray(0,g.drawRange.count),v=>g.attributes.position.getY(v)));
  assert.ok(low<gnd,'the shaft reaches the ground: '+low);
  city.dispose();
}
delete globalThis.irtifaSurface;delete globalThis.irtifaHasAsset;
let n=256;
for(let m=0;m<=14000;m++) {
  const count=skylineCount(256,m,14000);
  assert.ok(count<=n&&n-count<=1);
  n=count;
}
assert.equal(n,0);
console.log('PASS skyline load, rank handoff, reprojection, ground resample, exclusion, altitude, lower quality, cache reuse, cleanup and taper');
