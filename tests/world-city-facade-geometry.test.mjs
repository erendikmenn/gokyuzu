import assert from 'node:assert/strict';
import { fromHalfFloat } from 'three/src/extras/DataUtils.js';
import { fitToGrade } from '../src/maps/world/building-grade.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { cells,named } from '../src/maps/world/city-styles.js';

const ring=points=>[...points,points[0]].map(([x,y])=>({x:x+512,y:y+512}));
const rect=ring([[-30,-21],[30,-21],[30,21],[-30,21]]);
const block={key:0x86002010,cx:0,cz:0,corners:4,rings:[rect],area:2520,base:0,height:222,
  tags:{'building:material':'concrete','building:levels':55,colour:'#b3aca1'},zone:'commercial'};
const road=(x,z,nx,nz)=>nz<-.95?2:0;
const make=(plans,night=false)=>makeCityMesh(plans,{road},{lat:0,x:8192,size:768,night},1024,1024);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' != '+b);

// A signed-area total can hide a gap and an overlap of equal size.
// At every distinct height interval prove the panels partition the exact
// original wall segment once, including cutbacks and the negative skirt.
function inspect(mesh,b,index=0) {
  const {pos:p,normal,uv,layer,anchors,faces,ends}=mesh;
  const first=anchors[3*index-1]||0,end=anchors[3*index+2],start=first+b.corners;
  const edges=[];
  for(const r of b.rings)for(let i=1;i<r.length;i++) {
    const a=r[i-1],dx=r[i].x-a.x,dz=r[i].y-a.y,w=Math.hypot(dx,dz);
    edges.push({x:a.x-512,z:a.y-512,dx:dx/w,dz:dz/w,w,panels:[]});
  }
  for(let j=first;j<start;j++) {
    near(p[3*j],edges[j-first].x);near(p[3*j+2],edges[j-first].z);
    assert.equal(p[3*j+1],Math.fround(b.height));
    assert.equal(normal[j*3+1],127);
  }
  assert.equal((end-start)%4,0);
  let face=ends[index]-6*((end-start)/4);
  for(let j=start;j<end;j+=4) {
    const k=j*3,x=p[k+3],z=p[k+5],X=p[k],Z=p[k+2],y=p[k+1],Y=p[k+7];
    assert.ok(Y>y&&Math.hypot(X-x,Z-z)>.05);
    assert.deepEqual([...faces.slice(face,face+6)],[j,j+1,j+2,j,j+2,j+3]);
    face+=6;
    assert.deepEqual([p[k+6],p[k+8],p[k+9],p[k+11],p[k+4],p[k+10]],[x,z,X,Z,y,Y]);
    const edge=edges.find(e=>Math.abs((x-e.x)*e.dz-(z-e.z)*e.dx)<.0001&&
      Math.abs((X-e.x)*e.dz-(Z-e.z)*e.dx)<.0001&&(X-x)*e.dx+(Z-z)*e.dz>0&&
      (x-e.x)*e.dx+(z-e.z)*e.dz>=-.0001&&(X-e.x)*e.dx+(Z-e.z)*e.dz<=e.w+.0001);
    assert.ok(edge,'no panel protrudes from the measured polygon');
    const {dx,dz}=edge;
    const left=(x-edge.x)*dx+(z-edge.z)*dz,right=(X-edge.x)*dx+(Z-edge.z)*dz;
    const cell=cells[layer[2*j]];
    for(let i=j;i<j+4;i++) {
      assert.ok(normal[3*i]*dz-normal[3*i+2]*dx>126);
      assert.equal(layer[i*2],cell.index);
      assert.equal(layer[i*2+1],b.key>>>24);
    }
    const [u,v,U,,,V]=Array.from(uv.subarray(j*2,j*2+8),fromHalfFloat);
    assert.ok(Number.isFinite(u+v+U+V)&&U>u&&V>v,'finite, noncollapsed atlas coordinates');
    if(cell.floors&&y>=0)assert.ok(Number.isInteger(v*cell.floors)&&Number.isInteger(V*cell.floors));
    edge.panels.push({left,right,y,Y,cell,v,V,u,U,j});
  }
  for(const {panels,w} of edges) {
    const stops=[...new Set(panels.flatMap(q=>[q.y,q.Y]))].sort((a,b)=>a-b);
    near(stops[0],b.base||-Math.min(14,3+Math.sqrt(b.area)*.21));
    near(stops.at(-1),b.height);
    for(let i=1;i<stops.length;i++) {
      const mid=(stops[i-1]+stops[i])/2;
      let at=0;
      for(const q of panels.filter(q=>q.y<mid&&q.Y>mid).sort((a,b)=>a.left-b.left)) {
        near(q.left,at);at=q.right;
      }
      near(at,w);
    }
  }
  return edges.map(e=>e.panels);
}

const city=make([block]);
assert.deepEqual(city,make([block],true));
const walls=inspect(city,block),front=walls[0];
assert.deepEqual(front.filter(p=>p.cell===named.gf_lobby).map(p=>[p.y,p.Y]),[[0,5]]);
assert.ok(!walls.slice(1).flat().some(p=>p.cell===named.gf_lobby));
const service=row=>row.filter(p=>p.cell===named.hvac).map(p=>[p.y,p.Y]);
const floors=service(front);
assert.equal(floors.length,2);
assert.ok(floors.every(([y,Y])=>Y-y>3.9&&Y-y<4.1&&y>50&&Y<180));
for(const side of walls)assert.deepEqual(service(side),floors);
const shaft=front.filter(p=>p.cell===named.grid_precast);
assert.equal(shaft.length,3);
assert.ok(shaft[0].V<shaft[1].v&&shaft[1].V<shaft[2].v,'night cells never restart at the service levels');
assert.ok(city.tint[4*shaft[0].j]<city.tint[4*shaft[2].j+8]);
assert.equal(front.find(p=>p.cell===named.piers_light).V*2,55,'reported floor count');
const piers=front.filter(p=>p.cell===named.blank_stucco&&p.Y-p.y>100);
assert.equal(piers.length,2);
near(piers[0].right,60-piers[1].left);
near(front.at(-1).Y-front.at(-1).y,1.1);

// Hold the site and envelope fixed. Stone has a paired-window transfer
// storey, glass uses a curtain return and apartments have balcony bays.
const profile=(tags,height=block.height)=>{
  const plan={...block,tags,height};
  return inspect(make([plan]),plan)[0].filter(p=>p.cell!==named.blank_stucco);
};
const stone=profile({'building:material':'granite'});
const curtain=profile({'building:material':'glass',colour:'#90b7de'});
const apartments=profile({building:'apartments','building:material':'glass'});
assert.ok(stone.some(p=>p.cell===named.office_granite));
assert.ok(!service(stone).length);
assert.equal(stone.filter(p=>p.cell===named.piers_light).length,2);
assert.ok(stone.find(p=>p.cell===named.piers_light).y>block.height*.62);
assert.ok(curtain.some(p=>p.cell===named.glass_sky));
assert.equal(curtain.at(-1).cell,named.glass_blue);
assert.ok(apartments.some(p=>p.cell===named.glass_res));
assert.equal(apartments.at(-1).cell,named.highrise_res);
const officeStop=service(profile({'building:material':'glass'},165));
const homeStop=service(profile({building:'apartments','building:material':'glass'},165));
assert.equal(officeStop.length,1);
assert.equal(homeStop.length,1);
assert.ok(officeStop[0][0]<165*.55&&homeStop[0][0]>165*.58);
for(const row of [stone,curtain,apartments]) {
  const last=row.at(-1);
  assert.ok(last.Y-last.y>=6&&last.Y-last.y<13);
}
const grade={};
fitToGrade(grade,{source:city,axes:[1,0,0,1],mesh:{position:{x:0,z:0}}},
  0,city.anchors[2],0,0,x=>x);
assert.ok(grade.extend>16&&grade.height===0,'all four roof corners still drive foundation extension');

const atrium=ring([[-12,-10],[-12,9],[10,9],[10,-10]]);
const cutback=ring([[-30,-21],[27,-24],[30,17],[15,19],[15,25],[-35,21]]);
for(const key of [0x5e009819,0x87020244,0x81010101,0x9d709e00]) {
  const raised={...block,base:33.5,height:189.6,rings:[cutback,atrium],corners:10,key,
    tags:{building:'apartments','building:material':'glass'}};
  const panels=inspect(make([raised]),raised);
  assert.ok(panels.flat().every(p=>p.y>=raised.base&&p.cell!==named.gf_lobby));
  assert.ok(panels.slice(6).every(row=>row.length===1),'no atrium ornament');
}
const round=ring(Array.from({length:48},(_,i)=>[19*Math.cos(i*Math.PI/24),19*Math.sin(i*Math.PI/24)]));
const drum={...block,rings:[round],corners:48,tags:{'building:material':'glass',colour:'#52799a'}};
const arc=inspect(make([drum]),drum);
assert.ok(arc.every(row=>row.some(p=>p.cell===named.glass_blue&&p.Y-p.y>100)));
for(let i=1;i<arc.length;i++)near(arc[i-1][0].u,arc[i][0].U);
near(arc.at(-1)[0].u,Math.round(arc.at(-1)[0].u));
// Wider facets on a round plan still form one continuous curtain.
// Use the same circuit for podium, shaft and the metal grilles, which
// all have different physical repeat lengths.
const drum12={...drum,key:0x88002010,corners:12,rings:[ring(Array.from({length:12},(_,i)=>
  [18*Math.cos(i*Math.PI/6),18*Math.sin(i*Math.PI/6)]))]};
const drummed=makeCityMesh([drum12],{road:()=>0},{lat:0,size:768},1024,1024);
const curve=inspect(drummed,drum12);
for(const cell of [named.glass_blue,named.hvac]) {
  const row=curve.map(edges=>edges.find(p=>p.cell===cell));
  for(let i=1;i<row.length;i++)near(row[i-1].u,row[i].U);
  near(-row.at(-1).u,Math.round(12*36*Math.sin(Math.PI/12)/cell.width));
}
// Short faceted bays fit a full mullion. The one metre right-angled
// returns between them are opaque, with no compressed window texture.
const teeth=ring([[-30,-21],[-27.5,-21],[-27.5,-22],[-24.5,-22],[-24.5,-21],[30,-21],[30,21],[-30,21]]);
const stepped={...drum,rings:[teeth],corners:8};
const saw=inspect(make([stepped]),stepped);
assert.ok([0,2].every(i=>saw[i].some(p=>p.cell===named.glass_blue)));
assert.ok([1,3].every(i=>saw[i].every(p=>p.cell===named.blank_stucco)));

// Regression for the 395 m Manhattan wall. The top of the neighbour
// and a service floor can snap to the same float on the way to the worker.
const tower={...block,height:395,key:4279644762,tags:{colour:'#5a81a0'}};
const neighbour={...block,rings:[ring([[30,-21],[50,-21],[50,21],[30,21]])],
  height:140,cx:40,area:840,key:98};
const joint=make([tower,neighbour]);
const right=inspect(joint,tower)[1];
assert.ok(right.some(p=>p.cell===named.blank_stucco&&p.y<0&&p.Y>=140));
inspect(joint,neighbour,1);
const parapet={...tower,base:128,height:129};
assert.ok(inspect(make([parapet]),parapet).flat().every(p=>p.cell.floors===0));
for(const [base,height] of [[456.38,456.6],[999.89,1000],[900,903.2]]) {
  const sill={...tower,base,height};
  const row=inspect(make([sill]),sill).flat();
  assert.ok(row.every(p=>p.v>=12&&p.V>p.v));
  assert.ok(row.every(p=>p.cell.floors===(height-base<2.6?0:2)));
}
console.log('PASS World facade partition, bays, floors, supports, night cells, curves, atriums and party cuts');
