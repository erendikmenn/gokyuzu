// What reaches the GPU in one frame. A small stand-in for the renderer
// sends a mesh the way three does: whole buffers once, then ranges.
import assert from 'node:assert/strict';
import * as T from 'three';
import { gameCity } from '../src/maps/world/game-city.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { partEnd,partBytes,growthBytes,indexBytes } from '../src/maps/world/city-parts.js';

const lat0=48.85,X=8300,Y=5636;
const lonOf=x=>(x+.5)*360/16384-180,latOf=y=>Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
const lat=latOf(Y),lon=lonOf(X),span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
const utm={fwd:(u,v)=>[(u-lon)*111195*Math.cos(lat0*Math.PI/180),(v-lat)*111195]};
// A dense block: 3,600 houses with twelve corners each.
function dense() {
  const plans=[];
  for(let id=0;id<3600;id++) {
    const u=40+id%60*66,v=40+Math.floor(id/60)*66,ring=[];
    for(let i=0;i<=12;i++)ring.push({x:Math.round(u+24+22*Math.cos(i*Math.PI/6)),y:Math.round(v+24+22*Math.sin(i*Math.PI/6))});
    plans.push({rings:[ring],corners:12,area:380,cx:(u+24-2048)*span/4096,cz:(v+24-2048)*span/4096,key:id,zone:'',height:14,base:0,tags:{}});
  }
  return makeCityMesh(plans,{road:()=>0},{lat,x:X,size:768},span,4096);
}
const plan=dense();
assert.ok(plan.pos.length/3>150000,'the block must be as heavy as a central Paris tile');

// Parts cover every building once, and none exceeds the frame limit.
let parts=0;
for(let j=0;j<plan.ends.length;parts++) {
  const to=partEnd(plan,j);
  assert.ok(to>j);
  assert.ok(partBytes(plan,j,to)<=growthBytes*1.15,'part '+j+'-'+to);
  j=to;
}
assert.ok(parts>4&&parts<12,'few draw calls: '+parts);

function gpu(group) {
  const seen=new WeakMap(),known=new Set();
  const send=attr=>{
    let bytes=0;
    if(!seen.has(attr))bytes=attr.array.byteLength;
    else if(seen.get(attr)!==attr.version)
      bytes=attr.updateRanges.reduce((n,r)=>n+r.count*attr.array.BYTES_PER_ELEMENT,0)||attr.array.byteLength;
    else return 0;
    seen.set(attr,attr.version);known.add(attr);
    if(bytes!==attr.array.byteLength)attr.clearUpdateRanges();
    attr.onUploadCallback();
    return bytes;
  };
  // `facing` stands for the camera frustum.
  return (facing=true)=>{
    const out={made:0,index:0,position:0};
    group.traverseVisible(m=>{
      if(!m.isMesh||!/^world-city-/.test(m.name)||!facing&&m.frustumCulled)return;
      const g=m.geometry,fresh=!known.has(g.attributes.position);
      let n=0;
      for(const attr of Object.values(g.attributes))n+=send(attr);
      const i=send(g.index);
      if(fresh)out.made+=n+i;else {out.position+=n;out.index+=i;}
    });
    return out;
  };
}
const cells=[];
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)cells.push([i,j]);
function scene({playable=true,night=false,scale=.75,excluded=()=>false}={}) {
  const group=new T.Group(),stats={},ctx={playable,quality:{cityLodScale:scale,cityShadows:false}};
  const city=gameCity(group,utm,()=>30,excluded,night,stats,undefined,ctx);
  const entries=cells.map(([i,j],slot)=>city.install({x:X+i,y:Y+j,key:'t'+slot,slot},structuredClone(plan)));
  return {group,stats,ctx,city,entries,draw:gpu(group)};
}
// Every listed triangle belongs to a sampled building, exactly once.
function check(entries) {
  for(const e of entries) {
    if(!e.mesh.visible)continue;
    for(const part of e.parts) {
      const g=part.mesh.geometry,n=g.drawRange.count,limit=e.anchors[Math.max(e.ready,1)*3-1]-part.base;
      assert.ok(n<=g.index.count);
      // A short attribute makes the GPU refuse the whole draw call.
      for(const [name,attr] of Object.entries(g.attributes))assert.equal(attr.count,g.attributes.position.count,name);
      for(let i=0;i<n;i+=97)assert.ok(g.index.array[i]<limit,'an unsampled vertex is drawn');
    }
  }
}
const real=Object.getOwnPropertyDescriptor(globalThis,'performance');
let now=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
try {
  // Fast flight over the block, by day and night, on desktop and phone.
  for(const night of [false,true])for(const scale of [.4,.75,1.25]) {
    const s=scene({night,scale});
    let worst=0,index=0,most=0,late=0,seen=0;
    for(let f=0;f<1500;f++) {
      const p={x:-3600+f*250/60,z:120,altitudeM:600};
      s.city.update(p,1/60);
      const got=s.draw();
      if(f>10){worst=Math.max(worst,got.made);index=Math.max(index,got.index);}
      most=Math.max(most,s.stats.cityUploadQueue);
      for(const e of s.entries)if(e.mesh.visible&&e.loaded<e.target)late++;
      seen=Math.max(seen,s.stats.buildings);
      if(f%60===0)check(s.entries);
    }
    const label=(night?'night ':'day ')+scale;
    assert.ok(seen>500,label+' draws a city: '+seen);
    assert.ok(worst>0&&worst<=growthBytes*1.15,label+' new buffers '+worst);
    // One list can run over what was left, never more than one part.
    assert.ok(index<=indexBytes+72000*2*2,label+' index '+index);
    console.log(label,'en çok yeni',(worst/1e6).toFixed(2),'MB, sıra',(index/1e6).toFixed(2),'MB, kuyruk',most,'bekleyen karo karesi',late);
    // Stop, and every list catches up with the full target.
    for(let f=0;f<240;f++){s.city.update({x:0,z:120,altitudeM:600},1/60);s.draw();}
    assert.equal(s.stats.cityUploadQueue,0);
    assert.ok(s.entries.every(e=>!e.mesh.visible||e.ready>=e.target));
    check(s.entries);
    s.city.dispose();
    assert.equal(s.group.children.length,0);
  }
  // Nothing on the GPU is sent twice while a tile comes closer.
  {
    const s=scene();
    let made=0;
    for(let f=0;f<1500;f++){s.city.update({x:0,z:120,altitudeM:4500-f*2.8},1/60);made+=s.draw().made;}
    const held=s.entries.flatMap(e=>e.parts).reduce((n,p)=>n+p.bytes,0);
    assert.ok(s.entries.some(e=>e.parts.length>4));
    assert.equal(made,held);
    s.city.dispose();
  }
  // Parts created behind the camera are sent then, not at the next turn.
  {
    const s=scene();
    for(let f=0;f<300;f++){s.city.update({x:0,z:120,altitudeM:300},1/60);s.draw(false);}
    assert.equal(s.draw(true).made,0);
    s.city.dispose();
  }
  // The loading screen and a teleport have no upload limit.
  for(const start of ['loading','jump']) {
    const s=scene({playable:start==='jump'});
    if(start==='jump')for(let f=0;f<5;f++)s.city.update({x:-60000,z:0,altitudeM:300},1/60);
    s.city.update({x:0,z:120,altitudeM:300},1/60);
    assert.ok(s.entries.every(e=>e.loaded>=e.target),start);
    assert.equal(s.stats.cityUploadQueue,0);
    s.city.dispose();
  }
  // A runway exclusion never waits for the index limit.
  {
    let closed=false;
    const s=scene({excluded:()=>closed});
    for(let f=0;f<400;f++){s.city.update({x:0,z:120,altitudeM:300},1/60);s.draw();}
    closed=true;
    s.city.reproject(true);
    s.city.update({x:0,z:120,altitudeM:300},1/60);
    assert.equal(s.stats.buildings,0);
    assert.ok(s.entries.every(e=>!e.mesh.visible||e.parts.every(p=>!p.mesh.geometry.drawRange.count)));
    closed=false;
    s.city.reproject(true);
    for(let f=0;f<240;f++)s.city.update({x:0,z:120,altitudeM:300},1/60);
    assert.ok(s.stats.buildings>3000);check(s.entries);
    s.city.dispose();
  }
} finally {Object.defineProperty(globalThis,'performance',real);}
console.log('PASS city uploads stay within the frame limit by day, night, distance and quality');
