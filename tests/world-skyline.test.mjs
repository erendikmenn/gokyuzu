import assert from 'node:assert/strict';
import { skylineUpdates, skylineParent } from '../tools/geo/world/skyline-updates.mjs';
import { gzipSync } from 'node:zlib';
import { skylineBlocks,tileSilhouettes,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';
import { styleFor } from '../src/maps/world/city-styles.js';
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
// A tower on a low podium, or without one, reaches the ground. A crown keeps
// its place on the tower. A canopy and a crown without its tower are left out.
{
  const part=(w,base,height,x=400,y=400)=>({...plan(x-w/2,y-w/2,w,w,height,9),base});
  const all=list=>skylineBlocks(list,1024,1024,48,2).map(b=>[b.base,b.height]);
  assert.deepEqual(all([part(30,140,200),part(30,6,141),part(20,200,215),part(60,0,6.5),
    part(40,30,36,700),part(2,0,31,700)]),[[140,200],[0,141],[200,215]]);
  assert.deepEqual(all([part(30,80,200),part(30,0,60)]),[[80,200],[0,60]],'open terrace');
  assert.deepEqual(all([part(30,30,200),part(30,0,10)]),[[0,200],[0,10]],'too low for drawn columns');
  assert.deepEqual(all([part(30,80,200),part(30,0,40)]),[[0,200],[0,40]]);
  // A shaft too thin for a silhouette comes with what it carries, but not
  // below a low roof, not from beside it and not as a mere pole.
  assert.deepEqual(all([part(30,140,200),part(5,0,141)]),[[140,200],[0,141]]);
  assert.deepEqual(all([part(30,38,39),part(5,0,38,390,390),part(5,0,38,410,410)]),[[38,39],[0,38],[0,38]],'a monument on legs');
  for(const list of [[part(30,20,21),part(5,0,20)],[part(30,38,39),part(5,0,38,440,400)],[part(30,38,39),part(2,0,38)],[part(30,38,39),part(5,0,30)],
    [part(30,38,39),{...part(5,8,38)}]])assert.deepEqual(all(list),[]);
  assert.deepEqual(all([part(30,38,39),part(5,0,38),part(20,39,45)]),[[38,39],[0,38],[39,45]],'a crown on it');
  assert.deepEqual(all([part(30,38,39),plan(398,412,4,9,38,9)]),[],'only half below');
  assert.deepEqual([all([part(30,26,27),part(5,0,26)]).length,all([part(30,24,25),part(5,0,24)]).length],[2,0],'a roof from 25 m up');
  assert.deepEqual(all([part(30,36,37),part(4,0,36)]),[[36,37],[0,36]],'16 square metres');
  assert.deepEqual(all([part(30,105,115),part(3,0,132)]),[[105,115],[0,132]],'9 square metres, the Olympic tower in Beijing');
  const columns=all([part(90,38,39),...Array.from({length:10},(_,i)=>part(5,0,38,365+i%5*15,380+Math.floor(i/5)*30))]);
  assert.deepEqual([columns.length,columns.filter(b=>!b[0]).length],[9,8]);
  assert.deepEqual(all([part(30,38,39),...Array(4095).fill(plan(0,0,5,5,5,1)),part(5,0,38)]),[],'the game reads 4096 ranks');
  assert.deepEqual(all([part(30,24,189)]),[[0,189]],'the podium is missing');
  assert.deepEqual(all([part(30,30,45),part(12,45,100)]),[[0,45],[45,100]],'the stack counts, not the part');
  assert.deepEqual(all([part(30,120,170),part(20,170,238)]),[[0,170],[170,238]],'4 m short of twice the gap');
  // Only what stands on the part counts: no tower beside it and none above
  // an open gap.
  for(const other of [part(30,45,140,700),part(12,60,140)])
    assert.ok(!all([part(30,30,45),other]).some(b=>b[1]===45));
  // A landmark that the map hides behind its parts carries them.
  const hidden=height=>skylineBlocks([part(30,40,60)],1024,1024,48,2,()=>[part(34,0,height)]).map(b=>[b.base,b.height]);
  assert.deepEqual([hidden(60),hidden(30)],[[[0,60]],[]]);
  // A canopy left out makes room for the next building. A podium that is
  // past the last block still carries its tower.
  const small=Array.from({length:255},(_,i)=>plan(20+i%16*20,20+Math.floor(i/16)*20,8,8,40,9));
  const fill=all([part(30,40,45,800,800),...small,plan(900,900,10,10,39,9),plan(930,930,10,10,38,9)]);
  assert.deepEqual([fill.length,fill.at(-1)],[256,[0,39]]);
  const high=all([part(30,106,169,800,800),...small,part(40,18,96,800,800)]);
  assert.equal(high.length,256);assert.ok(high.some(b=>b[1]===169));
  // A late building carries a part that was left out: 257 blocks. Fill the
  // places up to it, not one more and not a hundred less.
  const crowded=all([...Array.from({length:100},(_,i)=>part(9,40,45,20+i%32*30,600+Math.floor(i/32)*30)),part(20,45,60,900,900),
    ...small,plan(911,890,20,20,44,9)]);
  assert.equal(crowded.length,255);assert.ok(!crowded.some(b=>b[0]>4));
  // The shaft needs a place as well when the cell is full.
  const legged=all([part(30,38,39,800,800),part(5,0,38,800,800),...small,plan(900,900,10,10,39,9)]);
  assert.equal(legged.length,256);assert.ok(legged.some(b=>b[0]===38)&&legged.filter(b=>b[1]===38).length===1);
  // Nothing past the last rank that the game reads.
  assert.deepEqual(all([...Array(4096).fill(plan(0,0,5,5,5,1)),plan(100,100,30,30,90,2)]),[]);
  // A'DAM Toren: the map hides its shaft. tileSilhouettes() finds the outline,
  // which itself starts at 10 m, and the shaft takes no rank.
  const x=8415,y=5383,lat=52.38385*Math.PI/180;
  const u=Math.round(((4.9021+180)/360*16384-x)*4096),v=Math.round(((1-Math.asinh(Math.tan(lat))/Math.PI)*8192-y)*4096);
  const square=(r,properties)=>({type:3,properties,loadGeometry:()=>[[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]].map(([a,b])=>({x:u+a,y:v+b}))]});
  const features=[square(36,{render_height:64,render_min_height:10,hide_3d:true}),square(32,{render_height:83,render_min_height:66})];
  const {plans,blocks}=tileSilhouettes({building:{extent:4096,length:2,feature:i=>features[i]}},x,y);
  assert.equal(plans.length,1);assert.deepEqual(blocks.map(b=>[b.rank,b.base,b.height]),[[0,0,83]]);
  // Only a hidden outline reaches the ground, not a part that is drawn.
  const drawn=[square(36,{render_height:66,render_min_height:50}),square(32,{render_height:83,render_min_height:66})];
  assert.deepEqual(tileSilhouettes({building:{extent:4096,length:2,feature:i=>drawn[i]}},x,y).blocks,[]);
  assert.deepEqual(all([{...plan(300,390,200,20,60,9)},{...plan(390,300,20,200,140,9),base:60}]).sort((a,b)=>a[0]-b[0]),[[0,60],[60,140]],'outlines cross');
  // What carries the part is in the source, but not in the silhouette.
  const lost={...part(30,0,40),area:400,rings:[[[385,385],[415,415],[415,385],[385,400],[385,385]].map(([x,y])=>({x,y}))]};
  assert.deepEqual(all([part(30,40,45),lost]),[[0,45]]);
  assert.deepEqual(all([part(30,30,34),{...lost,base:20,height:30},{...lost,height:20}]),[[0,34]],'two parts carry it');
  assert.deepEqual(all([part(30,30,45),{...lost,height:10}]),[],'too low for drawn columns, and no tower');
  assert.deepEqual(all([part(30,40,70)]),[],'more than 4 m short of twice the gap');
  assert.deepEqual(all([part(30,30,45),part(12,53,140)]),[[0,140]],'8 m apart is no stack');
  // A bent podium around the tower does not touch it, only its bounds do.
  const bend=[[300,300],[500,300],[500,320],[320,320],[320,500],[300,500],[300,300]].map(([x,y])=>({x,y}));
  assert.deepEqual(all([part(30,60,140),{...plan(300,300,200,200,60,8),rings:[bend],area:7600}]),[[0,140],[0,60]]);
}
// Both sides of a recess lie on one line without touching. A real crossing
// and an edge that runs back over another one are not: a tower gets its hull
// where that adds little open ground, everything else is left out.
const outline=(points,area=5400,height=120)=>skylineBlocks([{...plan(400,400,90,60,height,7),area,rings:[[...points,points[0]].map(([x,y])=>({x,y}))]}],1024,1024,48,2)[0]?.points;
const ring=(...a)=>outline(...a)?1:0;
assert.equal(ring([[400,400],[430,400],[430,420],[460,420],[460,400],[490,400],[490,460],[400,460]]),1);
assert.equal(ring([[400,400],[460,400],[460,430],[440,430],[440,450],[460,450],[460,490],[400,490]]),1,'upright facade');
const crossing=[[400,400],[490,460],[490,400],[400,440]],folded=[[400,400],[460,400],[460,430],[430,430],[430,400],[490,400],[490,460],[400,460]];
assert.equal(ring(crossing,1500),0,'the hull is mostly open ground');
assert.equal(ring(folded,5400,30),0,'only towers get a hull');
assert.deepEqual(outline(folded),[{x:400,y:400},{x:490,y:400},{x:490,y:460},{x:400,y:460}]);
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
{
  // The towers of Miami keep their balconies from afar: the archive holds a
  // shared cell, the far layer has to find the wall of the detailed building.
  const x=4542,y=6978,lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI,lon=(x+.5)*360/16384-180;
  const towers=Array.from({length:48},(_,i)=>plan(30+i%8*120,40+(i>>3)*160,24,24,60+i,Math.imul(i+1,0x9e3779b1)>>>0));
  const cell=packCell(x,y,skylineBlocks(towers,1024,1024,lat,lon));
  const far=skylineMesh({x,y,count:cell.readUInt16LE(1),data:new DataView(cell.buffer,cell.byteOffset+5,cell.length-5)});
  let own=0;
  towers.forEach((p,i)=>{
    const {wall}=styleFor(p,lat,lon),used=new Set();
    for(let v=i?far.anchors[3*i-1]:0;v<far.anchors[3*i+2];v++)used.add(far.layer[2*v]);
    assert.ok(used.has(wall.index),'tower '+i+' in '+wall.name);
    if(wall.regional)own++;
  });
  assert.ok(own>12,own+' towers with balconies');
}
