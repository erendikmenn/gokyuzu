import assert from 'node:assert/strict';
import { Group } from 'three';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { vertexBudget } from '../src/maps/world/city-profile.js';
import { named } from '../src/maps/world/city-styles.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { pageSpan,skylineMesh,skylinePage } from '../src/maps/world/skyline.js';
import { skylineBlocks,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';

function block(i,height=18,w=10) {
  const x=10+i%140*28,y=10+Math.floor(i/140)*28;
  const ring=[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]].map(([x,y])=>({x,y}));
  return {key:Math.imul(i+1,0x9e3779b9)>>>0,rings:[ring],cx:x+w/2-2048,cz:y+w/2-2048,
    corners:4,area:w*w,base:0,height,tags:{},zone:'commercial'};
}
const make=(plans,cityProfile='high',size=768,road=0)=>makeCityMesh(plans,{road:()=>road},
  {x:8192,lat:0,cityProfile,size},4096,4096);
const district=Array.from({length:18000},(_,i)=>block(i,i<125?227-i:18));
// At the exact limit every survey must still be present. At other
// thresholds an added course must not cost a single lower-ranked house.
for(const [id,size,n] of [['software',768,1800],['high',512,3276],['low',768,4800],
  ['medium',768,9000],['high',768,18000]]) {
  const m=make(district,id,size);
  assert.equal(m.ends.length,n);
  assert.equal(m.pos.length,3*20*n);
  assert.ok(m.pos.length/3<=vertexBudget(size===512,id));
  for(let i=0;i<n;i++) {
    assert.equal(m.anchors[3*i],district[i].cx);
    assert.equal(m.anchors[3*i+1],district[i].cz);
    assert.equal(m.anchors[3*i+2],(i+1)*20);
    assert.equal(m.pos[i*60+1],district[i].height);
  }
}
const streets=make(district.slice(0,1000),'software',768,2);
assert.equal(streets.ends.length,1000);
assert.equal(streets.pos.length/3,36000);
assert.equal(streets.layer.filter((x,i)=>i%2===0&&x===named.gf_lobby.index).length,125*16);
const almost=make(district.slice(0,3250));
assert.ok(almost.pos.length/3>65000&&almost.pos.length/3<=65535);
assert.ok(almost.faces instanceof Uint16Array);

// Z14 drawn and uploaded in a single material range, without a renderer.
const lone=make([block(0,226,52)],'low');
assert.ok(lone.pos.length/3>20&&lone.pos.length/3<=20+192);
const view=new Group(),layer=gameCity(view,{fwd:()=>[0,0]},()=>0,()=>false,false,{});
layer.install({x:8192,y:8192,key:'facade',slot:0},lone);
const drawn=view.getObjectByName('world-city-facade');
assert.equal(view.children.length,1);
assert.equal(drawn.geometry.groups.length,0);
assert.equal(drawn.geometry.drawRange.count,lone.faces.length);
assert.ok(!Array.isArray(drawn.material));
assert.deepEqual(Object.keys(drawn.geometry.attributes).sort(),['aFacade','aLayer','aTint','normal','position']);
layer.dispose();

// Exercise the actual SKY1 pack and unpack path. The tower near the end
// of the rank order must retain its crown even after the large blocks.
const distant=Array.from({length:256},(_,i)=>block(i,i===255?356:120,20));
const blocks=skylineBlocks(distant,4096,4096,0,0);
const packed=packPage(1024,1024,[packCell(8192,8192,blocks)]);
const [cell]=skylinePage(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),
  {x:1024,y:1024});
const sky=skylineMesh(cell);
assert.equal(sky.ends.length,256);
assert.deepEqual([...sky.ranks],distant.map((_,i)=>i));
assert.ok(sky.pos.length/3<=256*20+512);
const last=sky.anchors.at(-4);
assert.equal(sky.pos[last*3+1],356);
assert.equal(sky.pos.length/3-last,36,'one broad upper course, no small near-only strips');
assert.ok(sky.layer.every((v,i)=>i%2===1||v!==named.hvac.index&&v!==named.gf_lobby.index));
assert.equal(sky.layer[2*last+1],distant.at(-1).key>>>24);
assert.equal(sky.layer[2*(last+4)],blocks.at(-1).style.wall.index);
assert.notEqual(sky.layer[2*(last+8)],sky.layer[2*(last+4)]);
// At the LOD handoff the expensive piers and coping disappear. The
// visible start of the broad crown and its atlas layer stay put.
const near=make([distant.at(-1)]);
const crown=sky.pos[3*(last+8)+1],upper=sky.layer[2*(last+8)];
assert.ok(356-crown>=6&&356-crown<14);
assert.ok(near.pos.some((v,i)=>i%3===1&&v===crown&&near.layer[2*((i-1)/3)]===upper));

// A slab's return must not change finish just because the long walls
// lose their corner piers at distance. Use the real z14 scale here.
const slab=block(5,182,112),ring=slab.rings[0],span=pageSpan(0)/8;
slab.key=0x86002010;
slab.tags={'building:material':'glass',colour:'#5a81a0'};
ring[2].y=ring[3].y=ring[0].y+32;
slab.cz=ring[0].y+16-2048;
slab.area=112*32*(span/4096)**2;
const local=makeCityMesh([slab],{road:()=>0},{x:8192,lat:0,size:768},span,4096);
const encoded=packPage(1024,1024,[packCell(8192,8192,skylineBlocks([slab],4096,span,0,0))]);
const [far]=skylinePage(encoded.buffer.slice(encoded.byteOffset,encoded.byteOffset+encoded.byteLength),
  {x:1024,y:1024});
for(const mesh of [local,skylineMesh(far)]) {
  const side=[];
  for(let i=4;i<mesh.pos.length/3;i+=4) {
    if(mesh.normal[i*3]===127&&mesh.pos[i*3+1]<55&&mesh.pos[i*3+7]>55)side.push(mesh.layer[2*i]);
  }
  assert.deepEqual(side,[named.glass_dark.index]);
}
console.log('PASS World facade budgets, saturated profiles, index width, one material range and skyline rank handoff');
