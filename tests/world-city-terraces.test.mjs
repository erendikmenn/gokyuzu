import assert from 'node:assert/strict';
import { terraceFrames } from '../src/maps/world/city-terraces.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { named } from '../src/maps/world/city-styles.js';
import { pageSpan,skylinePage,skylineMesh } from '../src/maps/world/skyline.js';
import { packPage,packCell,skylineBlocks } from '../tools/geo/world/skyline-layout.mjs';

// A rotated Manhattan stack with sub-grid walls. The canopy has one
// extra point from a partition. © OpenStreetMap contributors, ODbL 1.0.
// Deliberately use the source order, in which the crown is drawn first.
const lat=Math.atan(Math.sinh(Math.PI*(1-6158.5/8192)))*180/Math.PI;
const span=pageSpan(lat)/8,scale=span/4096;
const key=2657131607;
const quad=[[3105,473],[3132,487],[3120,509],[3093,495]];
function block(base,height,corners=quad) {
  const ring=[...corners,corners[0]].map(([x,y])=>({x,y}));
  return {base,height,key,rings:[ring],tags:{render_height:height,render_min_height:base},
    cx:(3112.5-2048)*scale,cz:(491-2048)*scale,zone:'',area:156,corners:corners.length};
}
const top=block(262,263,[[3127,495],quad[2],quad[3],quad[0],quad[1]]);
const metal=block(222,238),deck=block(178,222),shaft=block(0,162);
const plans=[top,metal,deck,shaft];
const source=JSON.stringify(plans);
const frames=(p,budget=192)=>terraceFrames(p,scale,2048,budget,4824,6158);
const framesA=frames(plans),framesB=frames([...plans].reverse());
for(const f of [framesA,framesB]) {
  assert.equal(f.items.size,2);
  assert.equal(f.items.get(top).floor,238);
  assert.equal(f.items.get(deck).floor,162);
  assert.equal(f.items.get(deck).door,true);
  assert.equal(f.cost,88);
}
assert.equal(frames([top]),null);
assert.equal(frames([top,deck,metal]),null);
assert.equal(frames([shaft,block(162,212)]),null);
assert.equal(frames([shaft,block(192,202)]),null);
assert.equal(frames([shaft,{...deck,inferred:true}]),null);
assert.equal(frames([shaft,{...deck,base:164,cx:deck.cx+3}]),null);
assert.equal(frames([shaft,{...deck,key:5}]),null);
assert.equal(frames([shaft,block(175,220,[[3105,473],[3132,487],[3110,509],[3093,495]])]),null);
assert.equal(frames([shaft,{...deck,rings:[...deck.rings,...deck.rings]}]),null);
assert.equal(frames(Array.from({length:18},(_,i)=>i?deck:shaft)),null);
assert.equal(frames(plans,15),null);
for(let budget=16;budget<100;budget++)assert.ok(frames(plans,budget).cost<=budget);
const generic=terraceFrames([shaft,deck],scale,2048,100,1081,7400);
assert.equal(generic.items.get(deck).measured,false);
assert.equal(generic.cost,68);

function check(mesh,rank,bottom,base,expected) {
  const start=mesh.anchors[3*rank-1]||0,end=mesh.anchors[3*rank+2];
  const y=i=>mesh.pos[3*i+1];
  let ribs=0,underside=0;
  for(let i=start;i<end;i++) {
    if(y(i)<base){
      close(y(i),bottom);
      assert.equal(mesh.normal[3*i+1],0);
      assert.equal(mesh.layer[2*i],named.blank_stucco.index);
      ribs++;
    }
    if(mesh.normal[3*i+1]===-127) {close(y(i),base);underside++;}
  }
  assert.equal(ribs,expected*8);
  assert.equal(underside,4);
  // The thin frame shares the upper slab's draw and ground sample.
  for(let i=mesh.ends[rank-1]||0;i<mesh.ends[rank];i++) {
    const v=mesh.faces[i];
    assert.ok(v>=start&&v<end);
  }
}
function close(x,y){assert.ok(Math.abs(x-y)<.001);}
const make=cityProfile=>makeCityMesh(plans,{road:()=>0},{x:4824,y:6158,lat,size:768,cityProfile},span,4096);
const blocks=skylineBlocks(plans,4096,span,lat,-73.98);
const data=packPage(603,769,[packCell(4824,6158,blocks)]);
const [cell]=skylinePage(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),{x:603,y:769});
const sky=skylineMesh(cell);
assert.deepEqual([...sky.ranks],[0,1,2,3]);
for(const mesh of [make('software'),make('high'),sky]) {
  assert.equal(mesh.ends.length,4);
  assert.ok(mesh.faces instanceof Uint16Array);
  assert.equal(mesh.faces.length,mesh.ends.at(-1));
  assert.equal(mesh.anchors.at(-1),mesh.pos.length/3);
  check(mesh,0,238,262,2);
  check(mesh,2,162,178,3);
}
assert.equal(JSON.stringify(plans),source);
console.log('PASS World open terraces, measured returns, doorway, false positives, sparse skyline and rank ownership');
