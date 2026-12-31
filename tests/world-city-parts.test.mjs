// What reaches the GPU in one frame. A small stand-in for the renderer
// sends a mesh the way three does: whole buffers once, then ranges.
import assert from 'node:assert/strict';
import * as T from 'three';
import { gameCity } from '../src/maps/world/game-city.js';
import { gzipSync } from 'node:zlib';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { skylinePage,skylineMesh } from '../src/maps/world/skyline.js';
import { skylineBlocks,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';
import { radialCoverage } from '../src/maps/world/city-density.js';
import { partEnd,partBytes,growthBytes,indexBytes } from '../src/maps/world/city-parts.js';

const lat0=48.85,X=8300,Y=5636;
const lonOf=x=>(x+.5)*360/16384-180,latOf=y=>Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
const lat=latOf(Y),lon=lonOf(X),span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
const east=111195*Math.cos(lat0*Math.PI/180);
let shift=0; // a new local grid moves every coordinate
const utm={fwd:(u,v)=>[(u-lon)*east+shift,(v-lat)*111195]};
const at=(x,altitudeM,z=120)=>({x:x+shift,z,altitudeM,lon:lon+x/east,lat:lat-z/111195});
// A dense block: 3,600 houses with twelve corners each.
function dense(height=()=>14) {
  const plans=[];
  for(let id=0;id<3600;id++) {
    const u=40+id%60*66,v=40+Math.floor(id/60)*66,ring=[];
    for(let i=0;i<=12;i++)ring.push({x:Math.round(u+24+22*Math.cos(i*Math.PI/6)),y:Math.round(v+24+22*Math.sin(i*Math.PI/6))});
    plans.push({rings:[ring],corners:12,area:380,cx:(u+24-2048)*span/4096,cz:(v+24-2048)*span/4096,key:id,zone:'',height:height(id),base:0,tags:{}});
  }
  dense.plans=plans;
  return makeCityMesh(plans,{road:()=>0},{lat,x:X,size:768},span,4096);
}
const plan=dense();
// Equipment on every fifth roof.
plan.roofs=new Float32Array(720*8);
for(let i=0;i<720;i++)plan.roofs.set([i*5,plan.anchors[i*15],plan.anchors[i*15+1],14,0,4,3,1],i*8);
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
  const seen=new WeakMap(),held=new WeakMap(),known=new Set();
  const send=attr=>{
    let bytes=0;
    if(!seen.has(attr))bytes=attr.array.byteLength;
    else if(seen.get(attr)!==attr.version)
      bytes=attr.updateRanges.reduce((n,r)=>n+r.count*attr.array.BYTES_PER_ELEMENT,0)||attr.array.byteLength;
    else return 0;
    // Keep what the GPU would hold.
    if(!held.has(attr)||bytes===attr.array.byteLength)held.set(attr,attr.array.slice());
    else for(const {start,count} of attr.updateRanges)held.get(attr).set(attr.array.subarray(start,start+count),start);
    seen.set(attr,attr.version);known.add(attr);
    if(bytes!==attr.array.byteLength)attr.clearUpdateRanges();
    attr.onUploadCallback();
    return bytes;
  };
  // `facing` stands for the camera frustum.
  const draw=(facing=true)=>{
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
  draw.held=attr=>held.get(attr);
  return draw;
}
const cells=[];
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)cells.push([i,j]);
function scene({playable=true,ground=()=>30,night=false,scale=.75,excluded=()=>false}={}) {
  const group=new T.Group(),stats={},ctx={playable,quality:{cityLodScale:scale,cityShadows:true}};
  const city=gameCity(group,utm,ground,excluded,night,stats,undefined,ctx);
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
      assert.equal(part.mesh.material,e.mesh.material);
      assert.equal(part.mesh.castShadow,e.mesh.castShadow);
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
    let worst=0,index=0,move=0,most=0,late=0,seen=0,roofs=0,cast=0;
    for(let f=0;f<1500;f++) {
      s.city.update(at(-3600+f*250/60,600),1/60);
      const got=s.draw();
      {worst=Math.max(worst,got.made);index=Math.max(index,got.index);move=Math.max(move,got.position);}
      most=Math.max(most,s.stats.cityUploadQueue);
      for(const e of s.entries)if(e.mesh.visible&&e.loaded<e.target)late++;
      seen=Math.max(seen,s.stats.buildings);
      if(f%20===0)check(s.entries);
      // No equipment above a building that is not drawn yet.
      for(const e of s.entries)if(e.roof?.visible&&e.mesh.visible){roofs++;if(e.parts.length>1&&e.mesh.castShadow)cast++;assert.equal(e.roofN,e.held);}
    }
    if(scale>=.75)assert.ok(roofs>100&&night===!cast,roofs+' '+cast);
    const label=(night?'night ':'day ')+scale;
    assert.ok(seen>500,label+' draws a city: '+seen);
    assert.ok(worst>0&&worst<=growthBytes*1.15,label+' new buffers '+worst);
    // One list can run over what was left, never more than one part.
    assert.ok(index<=indexBytes+72000*2*2,label+' index '+index);
    assert.ok(move<2e6,label+' moved vertices '+move);
    console.log(label,'en çok yeni',(worst/1e6).toFixed(2),'MB, sıra',(index/1e6).toFixed(2),'MB, kuyruk',most,'bekleyen karo karesi',late);
    // Stop, and every list catches up with the full target.
    for(let f=0;f<240;f++){s.city.update(at(0,600),1/60);s.draw();}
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
    for(let f=0;f<1500;f++){s.city.update(at(0,4500-f*2.8),1/60);made+=s.draw().made;}
    const held=s.entries.flatMap(e=>e.parts).reduce((n,p)=>n+p.bytes,0);
    assert.ok(s.entries.some(e=>e.parts.length>4));
    assert.equal(made,held);
    s.city.dispose();
  }
  // Parts created behind the camera are sent then, not at the next turn.
  {
    const s=scene();
    for(let f=0;f<300;f++){s.city.update(at(0,300),1/60);s.draw(false);}
    assert.equal(s.draw(true).made,0);
    s.city.dispose();
  }
  // Settling costs CPU time, so many short lists wait behind the index limit.
  // The equipment must follow the list, not the buildings already sampled.
  for(const [speed,night] of [[250,false],[400,true]]) {
    const s=scene({night,scale:1.25,ground:()=>{now+=.0008;return 30;}});
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)if(Math.max(Math.abs(i),Math.abs(j))===2) {
      const slot=s.entries.length;
      s.entries.push(s.city.install({x:X+i,y:Y+j,key:'t'+slot,slot},structuredClone(plan)));
    }
    let behind=0;
    for(let f=0;f<6000/speed*30;f++) {
      s.city.update(at(-3500+f*speed/30,300),1/30);s.draw();
      for(const e of s.entries)if(e.roof?.visible&&e.mesh.visible) {
        if(e.held<Math.min(e.ready,e.target))behind++;
        assert.equal(e.roofN,e.held);
      }
    }
    assert.ok(behind>0,'a list was behind the sampled buildings');
    s.city.dispose();
  }
  // WebGPU never reports an upload. Everything can be culled all the same.
  {
    const s=scene();
    for(let f=0;f<400;f++)s.city.update(at(0,300),1/60);
    for(const e of s.entries)for(const {mesh} of e.parts)if(e.mesh.visible&&mesh.visible)assert.ok(mesh.frustumCulled);
    s.city.dispose();
  }
  // The loading screen and a teleport have no upload limit.
  for(const [start,from] of [['loading'],['jump',-60000],['new grid',-60000],['camera cut',-700],['zoom',0]]) {
    const s=scene({playable:start!=='loading'});
    if(from)for(let f=0;f<300;f++)s.city.update(at(from,300),1/60);
    if(start==='zoom')for(let f=0;f<300;f++)s.city.update(at(0,3000),1/60);
    if(start==='new grid'){shift=5e5;s.city.reproject();}
    s.city.update(at(0,300),1/60);
    assert.ok(s.entries.every(e=>e.loaded>=e.target&&e.ready>=e.target&&e.held===e.target),start);
    assert.equal(s.stats.cityUploadQueue,0);
    s.city.dispose();shift=0;
  }
  // The tiles of a distant place arrive after the jump, a few per frame.
  {
    const s=scene({scale:1.25});
    for(let slot=0;slot<9;slot++)s.city.install({slot},null);
    s.city.update(at(-60000,300),1/60);
    s.stats.coverRequests=3;
    s.city.update(at(0,300),1/60);
    for(let slot=0;slot<9;slot++) {
      const [i,j]=cells[slot],e=s.city.install({x:X+i,y:Y+j,key:'t'+slot,slot},structuredClone(plan));
      s.stats.coverRequests=8-slot;
      s.city.update(at(0,300),1/60);
      assert.ok(e.held===e.target&&e.target>0,'complete in its first frame: '+slot);
    }
    s.city.dispose();
  }
  // Continuous flight at 16x is no jump, whatever the frame rate.
  for(const fps of [20,60]) {
    const s=scene();
    let queued=0;
    for(let f=0;f<4*fps;f++){s.city.update(at(-8000+f*4000/fps,600),1/fps);if(f>5)queued=Math.max(queued,s.stats.cityUploadQueue);}
    assert.ok(queued>0,fps+' fps keeps its limits');
    s.city.dispose();
  }
  // Tiles that wait behind a hidden globe do not arrive in one frame.
  {
    const s=scene();
    s.group.visible=false;
    for(let f=0;f<20;f++)s.city.update(at(0,300),1/60);
    s.group.visible=true;
    let worst=0;
    for(let f=0;f<300;f++){s.city.update(at(0,300),1/60);worst=Math.max(worst,s.draw().made);}
    assert.ok(worst<=growthBytes*1.15,'hidden tiles '+worst);
    assert.ok(s.entries.every(e=>e.held===e.target));
    s.city.dispose();
  }
  // Relief that arrives later moves the buildings of every part on the GPU.
  {
    let height=30;
    const s=scene({ground:()=>height});
    for(let f=0;f<400;f++){s.city.update(at(0,300),1/60);s.draw();}
    height=75;
    for(let f=0;f<600;f++){s.city.update(at(0,300),1/60);s.draw();}
    const near=s.entries[4];
    assert.ok(near.parts.length>4);
    for(const {mesh} of near.parts) {
      const {position}=mesh.geometry.attributes,index=mesh.geometry.index,n=mesh.geometry.drawRange.count;
      assert.deepEqual(s.draw.held(position),position.array);
      assert.deepEqual(s.draw.held(index).subarray(0,n),index.array.subarray(0,n));
      assert.ok(position.array[1]>75);
    }
    s.city.dispose();
  }
  // A slow device gets larger steps, but one long frame alone does not.
  for(const slow of [false,true]) {
    const s=scene({scale:1.25});
    let worst=0;
    for(let f=0;f<400;f++) {
      const dt=slow||f%50===49?.05:1/60;
      s.city.update(at(0,Math.max(300,4000-Math.max(0,f-150)*100)),dt);
      if(f>149)worst=Math.max(worst,s.draw().made);else s.draw();
    }
    if(slow)assert.ok(worst>growthBytes*1.5,'slow '+worst);
    else assert.ok(worst<=growthBytes*1.3,'hitch '+worst);
    s.city.dispose();
  }
  // A jump lifts the limits only until the view is complete.
  {
    const s=scene({scale:1.25});
    for(let f=0;f<60;f++)s.city.update(at(-9000,300),1/60);
    s.city.update(at(-1800,300),1/60);
    assert.equal(s.stats.cityUploadQueue,0);
    let queued=0;
    for(let f=1;f<150;f++){s.city.update(at(-1800+f*400/60,300),1/60);queued=Math.max(queued,s.stats.cityUploadQueue);}
    assert.ok(queued>0,'limits return within the first seconds');
    s.city.dispose();
  }
  // Every buffer is released with its tile.
  {
    const s=scene();
    for(let f=0;f<400;f++)s.city.update(at(0,300),1/60);
    const all=s.entries.flatMap(e=>e.parts);
    let freed=0;
    for(const p of all)p.mesh.geometry.addEventListener('dispose',()=>freed++);
    assert.ok(all.length>30);
    for(let f=0;f<1500;f++)s.city.update(at(0,4600),1/60);
    assert.ok(freed>0&&freed===all.length-s.entries.flatMap(e=>e.parts).length,'shrinking releases parts');
    s.city.dispose();
    assert.equal(freed,all.length);
  }
  for(const release of [s=>s.city.dispose(),s=>s.city.install({x:X,y:Y,key:'t4',slot:4},null)]) {
    const s=scene();
    for(let f=0;f<400;f++)s.city.update(at(0,300),1/60);
    const {parts}=s.entries[4];
    let freed=0;
    for(const p of parts)p.mesh.geometry.addEventListener('dispose',()=>freed++);
    assert.ok(parts.length>4);
    release(s);
    assert.equal(freed,parts.length);
    s.city.dispose();
  }
  // A new silhouette can own towers the list has dropped. Do not wait.
  {
    const s=scene(),e=s.entries[4],[part]=e.parts;
    for(let f=0;f<200;f++)s.city.update(at(0,300),1/60);
    e.cameraX=e.cameraZ=9000;
    const run=budget=>radialCoverage(e,e.ready,300,1,part,budget);
    run({left:Infinity,waiting:0,clock:0});
    const few=part.shown,spent={left:0,waiting:0,clock:1};
    e.skylineRanks=new Uint8Array(512).fill(255);
    run(spent);
    assert.equal(spent.waiting,0);
    assert.ok(part.shown>few);
    s.city.dispose();
  }
  // A single new exclusion while the index limit is spent in every frame.
  {
    let ban=null;
    const s=scene({scale:1.25,excluded:(x,z)=>ban&&Math.hypot(x-ban.x,z-ban.z)<60});
    let busy=0,checked=0;
    for(let f=0;f<900;f++) {
      const x=-1800+f*250/60;
      s.city.update(at(x,300),1/60);
      if(f%60===0)ban={x:x+500,z:120};
      if(s.stats.cityUploadQueue)busy++;
      for(const e of s.entries)if(e.hidden.size)for(const part of e.parts) {
        const g=part.mesh.geometry,n=g.drawRange.count;
        for(const j of e.hidden)if(j>=part.from&&j<part.to) {
          const lo=(j?e.anchors[j*3-1]:0)-part.base,hi=e.anchors[j*3+2]-part.base;
          for(let i=0;i<n;i+=3)assert.ok(g.index.array[i]<lo||g.index.array[i]>=hi,'an excluded building is drawn');
          checked++;
        }
      }
    }
    assert.ok(busy>100&&checked>100,'busy '+busy+' checked '+checked);
    s.city.dispose();
  }
  // A runway exclusion never waits for the index limit.
  {
    let closed=false;
    const s=scene({excluded:()=>closed});
    for(let f=0;f<400;f++){s.city.update(at(0,300),1/60);s.draw();}
    closed=true;
    s.city.reproject(true);
    s.city.update(at(0,300),1/60);
    assert.equal(s.stats.buildings,0);
    assert.ok(s.entries.every(e=>!e.mesh.visible||e.parts.every(p=>!p.mesh.geometry.drawRange.count)));
    closed=false;
    s.city.reproject(true);
    for(let f=0;f<240;f++)s.city.update(at(0,300),1/60);
    assert.ok(s.stats.buildings>3000);check(s.entries);
    s.city.dispose();
  }
  // The far silhouette takes over exactly where the list of the tile ends:
  // no tower is missing or doubled in any frame, on any device.
  {
    const tall=dense(id=>id%12?6:90),pages=new Map();
    for(const [i,j] of cells) {
      const x=X+i,y=Y+j,key='skyline52/'+(x>>3)+'-'+(y>>3);
      if(!pages.has(key))pages.set(key,[]);
      pages.get(key).push(packCell(x,y,skylineBlocks(dense.plans,4096,span,lat,lon)));
    }
    globalThis.irtifaHasAsset=k=>pages.has(k);
    globalThis.irtifaSurface=async k=>gzipSync(packPage(...k.slice(10).split('-').map(Number),pages.get(k)));
    const packed=packPage(1024,1024,[packCell(8192,8192,skylineBlocks(dense.plans,4096,span,lat,lon))]);
    const [cell]=skylinePage(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.length),{x:1024,y:1024});
    assert.ok(cell.count>200);
    const buildingAt=(anchors,v)=>{let a=0,b=anchors.length/3;while(a<b){const m=(a+b)>>1;if(anchors[m*3+2]<=v)a=m+1;else b=m;}return a;};
    const lists=new WeakMap();
    // Buildings in the index of a part, read back as the GPU would.
    const listed=(e,part)=>{
      const g=part.mesh.geometry,{start,count}=g.drawRange,tag=g.index.version+'/'+start+'/'+count,old=lists.get(g);
      if(old?.tag===tag)return old.set;
      const set=new Set(),{array}=g.index;
      for(let i=start;i<start+count;) {
        const j=buildingAt(e.anchors,array[i]+part.base);
        set.add(j);
        i+=e.ends[j]-(j?e.ends[j-1]:0);
      }
      lists.set(g,{tag,set});
      return set;
    };
    for(const [fps,speed,scale,back] of [[60,250,1],[30,250,1.25],[60,4000,1.25],[20,130,1],[60,250,.4],[60,250,1,true]]) {
      const silhouette=skylineMesh(cell,Math.ceil(cell.count*Math.min(1,scale*scale)));
      const group=new T.Group(),stats={},ctx={playable:true,quality:{cityLodScale:scale,cityShadows:false}};
      const city=gameCity(group,utm,()=>30,()=>false,false,stats,undefined,ctx);
      const entries=cells.map(([i,j],slot)=>city.install({x:X+i,y:Y+j,key:(X+i)+'-'+(Y+j),slot},structuredClone(tall)));
      for(let f=0;f<200&&stats.skylineCells!==9;f++) {
        city.update(at(-4500,450),1/60);
        await new Promise(resolve=>setTimeout(resolve,1));
      }
      assert.equal(stats.skylineCells,9);
      for(let f=0;f<9;f++)city.update(at(-4500,450),1/60);
      group.traverseVisible(m=>{if(/^world-skyline-/.test(m.name))assert.ok(m.frustumCulled);});
      let waits=0,seen=0;
      for(let f=0;f<9000/speed*fps;f++) {
        const x=f*speed/fps-4500;
        city.update(at(back?-x:x,450),1/fps);
        if(stats.cityUploadQueue)waits++;
        for(const e of entries) {
          const far=group.getObjectByName('world-skyline-'+e.key);
          if(!far)continue;
          const near=new Set();
          if(e.mesh.visible)for(const part of e.parts)for(const j of listed(e,part))near.add(j);
          // Ranks of the towers in the silhouette, and those it draws now.
          const {start,count}=far.geometry.drawRange,sky=silhouette.ranks,ends=silhouette.ends;
          if(!far.visible&&!e.mesh.visible)continue;
          const drawn=new Set();
          if(far.visible)for(let k=0;k<sky.length&&ends[k]<=start+count;k++)if((k?ends[k-1]:0)>=start)drawn.add(sky[k]);
          for(const j of drawn)assert.ok(!near.has(j),`tower ${j} is drawn twice, frame ${f}, ${fps} fps, ${speed} m/s, ${scale}`);
          const top=Math.max(-1,...drawn);
          for(const j of sky) {
            if(j>=Math.max(top+1,e.held))break;
            assert.ok(near.has(j)||drawn.has(j),`tower ${j} is missing, frame ${f}, ${fps} fps, ${speed} m/s, ${scale}`);
            seen++;
          }
          // Between the tile and the first tower of the silhouette, nothing is lost.
          if(far.visible&&start)assert.ok(sky[ends.indexOf(start)+1]>=e.held&&sky[ends.indexOf(start)]<e.held);
        }
      }
      assert.ok(seen>1000,'towers were compared');
      if(scale>=1&&fps>20)assert.ok(waits>0,`the limits were in use, ${fps} fps, ${speed} m/s, ${scale} ${back}`);
      city.dispose();
    }
    delete globalThis.irtifaSurface;delete globalThis.irtifaHasAsset;
  }
} finally {Object.defineProperty(globalThis,'performance',real);}
console.log('PASS city uploads stay within the frame limit by day, night, distance and quality');
