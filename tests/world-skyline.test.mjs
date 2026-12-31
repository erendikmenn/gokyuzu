import assert from 'node:assert/strict';
import { skylineUpdates, skylineParent } from '../tools/geo/world/skyline-updates.mjs';
import { gzipSync } from 'node:zlib';
import { skylineBlocks,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';
import { skylineRanks,skylinePage,skylineMesh,skylineStart,skylinePlan,readSkyline,pageSpan } from '../src/maps/world/skyline.js';

function plan(x,y,w,h,height,key) {
  const ring=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([x,y])=>({x,y}));
  return {rings:[ring],height,base:0,area:w*h,cx:x+w*.5-512,cz:y+h*.5-512,key,zone:'',tags:{}};
}
const plans=[
  plan(432,489,24,16,96,0x12345678),
  plan(456,489,22,16,83,0x72345678),
  plan(455,455,16,18,19,0x33333333),
  plan(471,455,16,18,17,0x12121212),
  plan(493,455,16,18,17,0x21212121),
  plan(224,300,178,26,9,0x11113333),
  plan(750,750,12,12,5,0x22115566)
];
const blocks=skylineBlocks(plans,1024,1024,48,2);
assert.equal(blocks.length,5);
assert.equal(blocks[0].height,96);
assert.equal(blocks[1].height,83,'abutting towers remain independent');
assert.equal(blocks[2].height,18,'same-height-band neighbours become one block weighted by roof area');
assert.equal(blocks[2].members,2);
assert.equal(blocks[3].members,1,'preserve the street gap');
// A tower on a low podium reaches the ground, a crown keeps its place on the
// tower, and a canopy on columns is left out.
{
  const part=(w,base,height,x=400)=>({...plan(x-w/2,400-w/2,w,w,height,9),base});
  const list=skylineBlocks([part(30,140,200),part(30,6,141),part(20,200,215),part(60,0,6.5),
    part(40,30,36,700),part(3,0,31,700)],1024,1024,48,2);
  assert.deepEqual(list.map(b=>[b.base,b.height]).slice(0,3),[[140,200],[0,141],[200,215]]);
  assert.ok(!list.some(b=>b.height===36));
  assert.deepEqual(skylineBlocks([part(30,80,200),part(30,0,60)],1024,1024,48,2).map(b=>b.base),[80,0],'open terrace');
  assert.deepEqual(skylineBlocks([part(30,80,200),part(30,0,40)],1024,1024,48,2).map(b=>b.base),[0]);
  assert.deepEqual(skylineBlocks([part(30,140,200),part(5,0,141)],1024,1024,48,2),[]);
}
// Both sides of a recess lie on one line without touching. A real crossing
// and an edge that runs back over another one are still refused.
const ring=points=>skylineBlocks([{...plan(400,400,90,60,120,7),rings:[[...points,points[0]].map(([x,y])=>({x,y}))]}],1024,1024,48,2).length;
assert.equal(ring([[400,400],[430,400],[430,420],[460,420],[460,400],[490,400],[490,460],[400,460]]),1);
assert.equal(ring([[400,400],[490,460],[490,400],[400,440]]),0);
assert.equal(ring([[400,400],[460,400],[460,430],[430,430],[430,400],[490,400],[490,460],[400,460]]),0);
const t={x:1024,y:1024,key:'skyline52/1024-1024'},cell=packCell(8192,8192,blocks);
const bytes=packPage(t.x,t.y,[packCell(8193,8195,blocks),cell]);
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length);
const page=skylinePage(buffer,t);
assert.deepEqual(page.map(c=>c.key),['8192-8192','8193-8195']);
const mesh=skylineMesh(page[0]);
assert.equal(mesh.ends.length,5);
assert.equal(mesh.pos[1],96);
assert.equal(mesh.layer[1],0x12);
assert.equal(mesh.layer[0],blocks[0].style.roof.index);
assert.deepEqual([...mesh.ranks],[0,1,2,4,5]);
const ranks=skylineRanks(page[0]);
assert.equal(ranks.byteLength,512);
assert.equal(ranks[0],55,'the exact primary ranks survive the handoff, including holes');
assert.equal(ranks,skylineRanks(page[0]),'a cell is scanned only once');
assert.equal(skylineStart(mesh.ranks,3),3);
assert.equal(skylineStart(mesh.ranks,4),3);
assert.equal(skylineStart(mesh.ranks,5),4);
assert.equal(skylineStart(mesh.ranks,512),5);
assert.equal(skylineStart(mesh.ranks,0),0);
assert.equal(skylineMesh(page[0],2).ends.length,2);
assert.throws(()=>skylinePage(buffer,{...t,x:0}));
assert.throws(()=>skylinePage(buffer.slice(0,-1),t));
const invalid=new DataView(buffer.slice(0));
invalid.setUint8(14,37);
assert.throws(()=>skylineMesh(skylinePage(invalid.buffer,t)[0]));
assert.throws(()=>skylineRanks(skylinePage(invalid.buffer,t)[0]));
assert.equal(skylinePlan({lat:89,lon:89},5000,()=>true).length,0);
const path=skylinePlan({lat:0,lon:179.99},13000,()=>true);
assert.equal(new Set(path.map(t=>t.slot)).size,path.length);
assert.ok(path.some(t=>t.x===2047)&&path.some(t=>t.x===0));
assert.ok(pageSpan(0)>19000&&pageSpan(65)<9000);
assert.equal(skylinePlan({lat:23,lon:41},12500,()=>false).length,0);
globalThis.irtifaSurface=async key=>{assert.equal(key,t.key);return gzipSync(bytes);};
const ctrl=new AbortController();
assert.equal((await readSkyline(t,ctrl.signal)).cells.length,2);
ctrl.abort();
assert.equal(await readSkyline(t,ctrl.signal),null);
delete globalThis.irtifaSurface;
const near=[String(1).repeat(24),0,140],next=[near[0],140,212];
const grid={'osm/8192-8192':near,'osm/8199-8199':next,'osm/8200-8199':near,
  'osm/16383-0':next,'skyline52/1024-1024':near};
const change={'osm/8192-8192':[next,[...near]]};
const delta=skylineUpdates(grid,[change,{'osm/16383-0':[near,next]}]);
assert.deepEqual(delta.groups,['skyline52/1024-1024','skyline52/2047-0']);
assert.deepEqual(Object.keys(delta.cells),['osm/8192-8192','osm/8199-8199','osm/16383-0']);
assert.throws(()=>skylineUpdates(grid,[]),/No skyline/);
assert.throws(()=>skylineUpdates(grid,[{'osm/8192-8192':[near,next]}]),/Stale footprint/);
assert.throws(()=>skylineUpdates(grid,[{'osm/9-12':[near,next]}]),/Stale footprint/);
for(const key of ['osm/0-16384','osm/16384-0','osm/00-0','osm/0-0/','osm/-1-0']) {
  assert.throws(()=>skylineParent(key),/Bad footprint/);
}
console.log('PASS skyline preservation, partial replacement, height grouping, exact coverage handoff, date line, cancellation, gzip and corrupt ranges');
