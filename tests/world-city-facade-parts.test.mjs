import assert from 'node:assert/strict';
import { towerFronts } from '../src/maps/world/city-facade-parts.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { named } from '../src/maps/world/city-styles.js';

function block(key,x,y,w,d,height,base=0,tags={}) {
  const ring=[[x,y],[x+w,y],[x+w,y+d],[x,y+d],[x,y]].map(([x,y])=>({x,y}));
  return {key,rings:[ring],corners:4,cx:x+w/2-512,cz:y+d/2-512,area:w*d,
    zone:'commercial',height,base,tags};
}
const inspect=plans=>towerFronts(plans,34,-118,1,512);
const parent=block(0x11334567,100,100,56,48,126);
const inset=block(0xa35a12bc,108,104,48,40,154,0,{colour:'#545547'});
const summit=block(0x60203040,114,110,26,24,198,154);
const next=block(0xb8201234,156,100,40,48,150);
const over=block(0xe6010064,110,110,24,20,314,300);
const plans=[parent,inset,summit,next,over];
const before=structuredClone(plans);
for(const order of [plans,plans.toReversed()]) {
  const f=inspect(order),main=f.get(parent);
  assert.equal(main.group,f.get(inset).group);
  assert.equal(main.group,f.get(summit).group);
  assert.equal(main.group.key,parent.key);
  assert.equal(main.group.height,198);
  assert.equal(main.style.wall,f.get(inset).style.wall);
  assert.deepEqual(main.style.tint,f.get(summit).style.tint);
  assert.notEqual(main.group,f.get(next).group,'adjoining lots remain independent');
  assert.notEqual(main.group,f.get(over).group,'a gap in height is not a setback');
  assert.equal(main.party[1],150);
  assert.equal(f.get(next).party[3],126);
}
const alternate={...inset,tags:{colour:'#102030'}};
const cited={...parent,tags:{colour:'white'}};
const pair=inspect([alternate,cited]);
assert.notDeepEqual(pair.get(alternate).style.tint,pair.get(cited).style.tint,'preserve an explicit contrasting material');
const glazed={...parent,tags:{'building:material':'glass'}};
const grey={...inset,tags:{'building:material':'glass',colour:'#11181e'}};
const second={...summit,tags:{'building:material':'glass'}};
const panels=inspect([second,glazed,grey]);
for(const b of [second,glazed,grey]) {
  assert.equal(panels.get(b).style.wall,named.glass_dark);
  assert.deepEqual(panels.get(b).style.tint,panels.get(grey).style.tint);
}
const cap={...summit,tags:{'building:material':'granite'}};
assert.equal(inspect([glazed,grey,cap]).get(cap).style.wall,named.office_granite);
const hole=block(2,110,110,30,28,105);
const court={...parent,rings:[...parent.rings,hole.rings[0].toReversed()],corners:8};
const inCourt=inspect([court,hole]);
assert.notEqual(inCourt.get(court).group,inCourt.get(hole).group);
assert.equal(inCourt.get(hole).party[1],126);

// A shared side may have a survey vertex on just one polygon. Only
// close segments covered to their far end, never a partial overlap.
const split={...parent,corners:5,rings:[[...parent.rings[0].slice(0,2),
  {x:156,y:121},...parent.rings[0].slice(2)]]};
const different=inspect([split,next]);
assert.deepEqual(different.get(split).party.slice(1,3),[150,150]);
assert.equal(different.get(next).party[3],126);
const partial=block(0x40,156,100,32,32,96);
const overlap=inspect([parent,partial]);
assert.equal(overlap.get(parent).party?.[1],undefined);
assert.equal(overlap.get(partial).party[3],126);
const skew={...partial,rings:[partial.rings[0].map((p,i)=>i===3?{x:157,y:p.y}:p)]};
assert.equal(inspect([parent,skew]).get(skew).party?.[3],undefined);

// The same split as the 268 / 245 / 268 m assembly in central LA:
// a straight wall on one side, three turning returns on the other.
function wing(key,points,height,tags={}) {
  const ring=[...points,points[0]].map(([x,y])=>({x,y}));
  let area=0;
  for(let j=1;j<ring.length;j++)area+=(ring[j-1].x*ring[j].y-ring[j].x*ring[j-1].y)/2;
  const z=points.map(p=>p[1]);
  return {...block(key,80,Math.min(...z),54,Math.max(...z)-Math.min(...z),height,0,tags),
    area,rings:[ring],corners:points.length};
}
const slab=block(0x86203041,80,80,54,14,268);
const core=wing(0x40302010,[[80,94],[134,94],[134,105],[116,108],[98,109],[80,105]],245,{colour:'#545547'});
const curved=wing(0x40201020,[[80,105],[98,109],[116,108],[134,105],[134,114],[116,117],[98,118],[80,114]],268);
const straight=inspect([slab,core]);
assert.notEqual(straight.get(slab).group,straight.get(core).group,'even a long straight party wall is ambiguous');
for(const parts of [[slab,curved,core],[curved,core,slab]]) {
  const linked=inspect(parts);
  for(const p of parts) {
    const face=linked.get(p);
    assert.equal(face.group,linked.get(slab).group);
    assert.equal(face.group.key,slab.key);
    assert.equal(face.style.wall,linked.get(core).style.wall);
  }
}
// Supply a full neighbourhood for the ordinary detail budget.
const houses=Array.from({length:400},(_,i)=>block(i,200+i%20*22,130+Math.floor(i/20)*22,14,10,8));
const assemble=lots=>makeCityMesh([slab,curved,core,...lots],{road:()=>0},{lat:0,size:768},1024,1024);
const multi=assemble(houses);
const grilles=(mesh,i)=>{
  const cuts=new Set();
  for(let j=(mesh.anchors[3*i-1]||0);j<mesh.anchors[3*i+2];j++) {
    if(mesh.layer[j*2]===named.hvac.index)cuts.add(mesh.pos[j*3+1]);
  }
  return [...cuts].sort((a,b)=>a-b);
};
assert.equal(grilles(multi,0).length,4);
assert.deepEqual(grilles(multi,0),grilles(multi,1),'each exposed wing meets the same mechanical floors');
// A sparse tile has room for fewer whole rings. Never spend the last
// one on the first wing and leave unmatched grilles on its neighbour.
for(const n of [0,64,91,120,154,175,210,250,291,345]) {
  const small=assemble(houses.slice(0,n));
  assert.deepEqual(grilles(small,0),grilles(small,1),'paired service floors at '+n);
  const plain=(slab.corners+curved.corners+core.corners+4*n)*5;
  assert.ok(small.pos.length/3<=plain+Math.max(192,Math.floor(plain*.12)));
  assert.equal(small.ends.length,3+n);
}

// Even if a road probe behind the neighbour returns primary, the common
// wall must remain solid, grounded and present when the neighbour drops out.
const city=makeCityMesh([parent,next],{road:()=>2},{lat:0,size:768},1024,1024);
let joint=0,doors=0;
for(let i=0;i<city.anchors[2];i++) {
  const k=3*i;
  assert.equal(city.layer[2*i+1],parent.key>>>24);
  if(city.layer[2*i]===named.gf_lobby.index)doors++;
  if(city.normal[k]!==127)continue;
  assert.equal(city.pos[k],156-512);
  assert.equal(city.layer[2*i],named.blank_stucco.index);
  joint++;
}
assert.ok(joint>=4&&doors>0);
assert.equal(city.ends.length,2);
assert.equal(city.pos[1],parent.height);
assert.equal(city.pos[3*city.anchors[2]+1],next.height);
assert.deepEqual(plans,before);
console.log('PASS nested, raised and adjoining World towers, surveyed finishes, courtyard and solid party wall');
