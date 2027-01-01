// Published heights and surveyed plans of the landmarks of South Asia. Sources
// in docs/map/world-landmarks.md.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

// Thousands of rays look for faces turned inside out: once for a model.
const faced=new Set();
const probe=(id,check)=>{
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    if(!faced.has(id+detail))facing(m,id);
    faced.add(id+detail);
    check(m,detail);
    m.dispose();
  }
};
// Two roofs in one plane in different colours flicker, and nothing may hang
// in the air. Both are read from the triangles of the drawing.
function sound(m,detail,id) {
  const {geometry}=m,at=geometry.index,colour=geometry.attributes.color,P=m.points,tris=[];
  for(let i=0;i<at.count;i+=3)tris.push([at.getX(i),at.getX(i+1),at.getX(i+2)]);
  const step=Math.max(.5,(m.max.x-m.min.x)/400),wide=Math.ceil((m.max.x-m.min.x)/step)+1,top=new Map();
  for(const t of tris) {
    const [a,b,c]=t.map(i=>P[i]),area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    if(area>-.02)continue;                       // upright or looking down
    const slope=[((b.y-a.y)*(c.z-a.z)-(c.y-a.y)*(b.z-a.z))/area,((c.y-a.y)*(b.x-a.x)-(b.y-a.y)*(c.x-a.x))/area];
    const tone=[0,1,2].map(k=>colour.array[t[0]*3+k]);
    for(let i=Math.ceil((Math.min(a.x,b.x,c.x)-m.min.x)/step);m.min.x+i*step<=Math.max(a.x,b.x,c.x);i++)
      for(let j=Math.ceil((Math.min(a.z,b.z,c.z)-m.min.z)/step);m.min.z+j*step<=Math.max(a.z,b.z,c.z);j++) {
        const x=m.min.x+i*step+.013,z=m.min.z+j*step+.017;
        const u=((b.x-x)*(c.z-z)-(b.z-z)*(c.x-x))/area,v=((c.x-x)*(a.z-z)-(c.z-z)*(a.x-x))/area,w=1-u-v;
        if(u<0||v<0||w<0)continue;
        const y=u*a.y+v*b.y+w*c.y,key=j*wide+i,list=top.get(key)??Object.assign([],{at:x.toFixed(1)+', '+z.toFixed(1)});
        list.push([y,tone,slope]);top.set(key,list);
      }
  }
  let fights=0,where;
  for(const list of top.values()) {
    list.sort((p,q)=>q[0]-p[0]);
    const [p,q]=list;
    if(q&&p[0]-q[0]<.02&&Math.hypot(p[2][0]-q[2][0],p[2][1]-q[2][1])<.02&&p[1].reduce((s,c,k)=>s+Math.abs(c-q[1][k]),0)>6){fights++;where??=list.at+' at '+p[0].toFixed(1)+' m';}
  }
  assert.ok(fights*step*step<3,id+(detail?'':' from afar')+' roofs in one plane over '+(fights*step*step).toFixed(0)+' square metres, first at '+where);
  // Parts: triangles joined at their corners. Each must touch the ground or
  // the box around a part that does.
  const parent=new Map(),name=p=>p.x.toFixed(2)+'|'+p.y.toFixed(2)+'|'+p.z.toFixed(2);
  const root=k=>{while(parent.get(k)!==k)k=parent.get(k);return k;};
  for(const t of tris) {
    const keys=t.map(i=>name(P[i]));
    for(const k of keys)if(!parent.has(k))parent.set(k,k);
    for(const k of keys)parent.set(root(k),root(keys[0]));
  }
  const parts=new Map();
  for(const t of tris)for(const i of t) {
    const k=root(name(P[i])),b=parts.get(k)??[1/0,1/0,1/0,-1/0,-1/0,-1/0],v=[P[i].x,P[i].y,P[i].z];
    v.forEach((c,j)=>{b[j]=Math.min(b[j],c);b[j+3]=Math.max(b[j+3],c);});
    parts.set(k,b);
  }
  let loose=[...parts.values()],held=loose.filter(b=>b[1]<=.01);
  loose=loose.filter(b=>b[1]>.01);
  while(held.length) {
    const next=loose.filter(b=>held.some(h=>[0,1,2].every(j=>b[j]<=h[j+3]+.9&&b[j+3]>=h[j]-.9)));
    loose=loose.filter(b=>!next.includes(b));held=next;
  }
  assert.deepEqual(loose.map(b=>b.map(v=>+v.toFixed(1))),[],id+' parts in the air');
}
// id: height, width east-west, length north-south, in the site's own axes.
const sizes={
  'taj-mahal':[73,312,103],humayun:[47,98,98],'jama-masjid':[50.4,,],'qutub-minar':[72.5,14.3,14.3],'india-gate':[42,22,31],
  'lotus-temple':[40.8,,],'lahori-gate':[,,],rashtrapati:[64,,200],'gateway-of-india':[30.9,46,22],csmt:[57,76,106],
  'taj-palace':[76,80,159],antilia:[173,,],badshahi:[60.5,,186],'minar-e-pakistan':[70,56,56],'mazar-e-quaid':[43,,],
  'faisal-mosque':[90,282,163],'harmandir-sahib':[17.1,,],charminar:[48.7,28.5,28.5],'victoria-memorial':[56,106,80],
  'jatiya-sangsad':[46.6,,],'lotus-tower':[350,82.8,82.8],boudhanath:[36,83,83],
};
for(const [id,[h,w,l]] of Object.entries(sizes))probe(id,(m,detail)=>{
  sound(m,detail,id);
  // Finials are left out from afar. sinkM below zero lifts a model clear of the ground.
  if(h)close(m.max.y+(m.site.sinkM??0),h,detail?Math.max(.8,h*.006):2.2,id+' height');
  const slack=detail?3:4.5;
  if(w)close(m.max.x-m.min.x,w,slack,id+' width');
  if(l)close(m.max.z-m.min.z,l,slack,id+' length');
});
// measure() turns every model to the axes of its drawing. Here it stands on
// the map: compass bearing, from the site, of the middle of a part, as the
// footprints of OpenStreetMap have it.
const degrees=180/Math.PI;
function placed(id,detail,part) {
  const g=landmarkGeometry(measure(id,detail).site,0,detail),p=g.attributes.position,out=[];
  for(let i=0;i<p.count;i++)if(part(Math.hypot(p.getX(i),p.getZ(i)),p.getY(i)))out.push([p.getX(i),p.getZ(i)]);
  g.dispose();
  assert.ok(out.length>3,id+' part');
  return out;
}
const turn=(a,b,full=360)=>((a-b)%full+full*1.5)%full-full/2;
for(const [id,bearing,part] of [
  ['jama-masjid',268,(r,y)=>y>30],              // domes on the side of Mecca
  ['lahori-gate',93,(r,y)=>y>25],               // the gatehouse, behind its barbican
  ['rashtrapati',126,(r,y)=>y>43],              // the dome, towards the forecourt
  ['csmt',264,(r,y)=>y>45],                     // the dome, over the street
  ['taj-palace',359,(r,y)=>y>73.1],               // the tower, north of the old wing
  ['badshahi',259,(r,y)=>y>26&&r<85],           // domes on the side of Mecca
  ['mazar-e-quaid',237,(r,y)=>y>4.1&&y<4.3&&r>40],// the terrace
  ['faisal-mosque',72,(r,y)=>y>0&&y<7&&r>110],  // the court, to the east
  ['harmandir-sahib',304,(r,y)=>y>8&&r>40],     // the gate, before the Akal Takht
  ['jatiya-sangsad',178,(r,y)=>y>30.95&&y<31.05], // the mosque over the south entrance
])for(const detail of [false,true]) {
  const all=placed(id,detail,part),east=all.reduce((s,p)=>s+p[0],0),south=all.reduce((s,p)=>s+p[1],0);
  const off=turn(Math.atan2(east,-south)*degrees,bearing);
  assert.ok(Math.abs(off)<8,id+' stands '+off.toFixed(1)+' degrees off its bearing');
}
// Those with two like halves: the bearing of their long axis.
for(const [id,bearing,part] of [
  ['taj-mahal',90,r=>r>100],['india-gate',2,(r,y)=>y>4],['gateway-of-india',52,(r,y)=>y>3],['victoria-memorial',99.7,(r,y)=>y>18.5&&y<23.7&&r>40],
])for(const detail of [false,true]) {
  let u=0,v=0;
  for(const [x,z] of placed(id,detail,part)) { u+=z*z-x*x;v+=-2*x*z; }
  const off=turn(Math.atan2(v,u)*degrees/2,bearing,180);
  assert.ok(Math.abs(off)<5,id+' lies '+off.toFixed(1)+' degrees off its axis');
}
probe('taj-mahal',m=>{
  for(const s of [-1,1])for(const t of [-1,1])close(m.roof(s*47.3,t*47.3),42.5,2.5,'minaret on the corner of the plinth');
  close(m.roof(40,0),5.7,.1,'plinth');
  close(m.hit([0,45,80],[0,0,-1]).z,15,1.2,'bulb of the dome');
  assert.ok(m.hit([0,12,80],[0,0,-1]).z<30,'tomb behind an open terrace');
});
probe('humayun',m=>{
  close(m.roof(40,40),7,.6,'terrace');
  assert.ok(m.roof(15.4,16)>21&&m.roof(-17,-15.5)>21,'kiosks on the four corners');
});
probe('jama-masjid',m=>{
  assert.ok(m.roof(0,-15)<m.roof(-49,-1.6)-20,'open court before the great dome');
  for(const z of [-23.9,19.9])assert.ok(m.roof(-49,z)>20,'side dome');
});
probe('qutub-minar',m=>{
  const at=y=>m.hit([0,y,40],[0,0,-1]).z;
  assert.ok(at(3)>6.2&&at(3)<7.5&&at(69)<1.9,'14.3 m at the foot, 2.7 m at the top');
});
probe('india-gate',m=>{
  assert.ok(m.hit([40,12,0],[-1,0,0])===undefined,'arch from east to west');
  assert.ok(m.hit([40,25,0],[-1,0,0]).x>8.5,'wall over the arch');
  // Steps of the attic, as shares of the 27.4 m body, and the low dome.
  for(const [y,x,share] of [[29,0,.97],[32,0,.89],[36,6,.8],[39.7,0,.42]])close(m.hit([x,y,40],[0,0,-1]).z,share*13.7,.15,'attic at '+y+' m');
  for(const s of [-1,1])close(m.hit([0,36,s*40],[0,0,-s]).z*s,6.55,.3,'half-round niche');
  close(m.hit([0,40.3,40],[0,0,-1]).z,4.5,.2,'low dome');
});
probe('lotus-temple',(m,detail)=>{
  const up=-m.site.sinkM,turn=73.9*Math.PI/180,at=(r,k)=>[r*Math.sin(turn+k*Math.PI/9),r*Math.cos(turn+k*Math.PI/9)];
  assert.ok(m.roof(0,0)>25,'closed roof');
  for(let k=0;k<18;k++) {
    const roof=r=>(m.roof(...at(r,k))??0)-up,door=k%2===0;
    // 15 m leaves over the doors, 29.7 m petals between them: 7.8 and 22.5 m
    // above a podium of 7.2 m.
    if(door)assert.ok(roof(33.9)>12.5&&roof(33.9)<15.1,'leaf over door '+k+' at '+roof(33.9).toFixed(1));
    else {
      close(roof(31.5),7.2,.1,'podium');
      close(Math.max(...[17,17.3,17.6,18,18.4].map(roof)),29.7,1.3,'tip of an outer petal');
    }
    // The map draws the nine pools, from 32 m out.
    assert.equal(m.roof(...at(38,k)),undefined,'open water or a walk');
  }
});
probe('rashtrapati',m=>{
  for(const [x,z,name] of [[0,-60,'northern'],[28,-42,'northern'],[-24,-50,'northern'],[-28,2,'western'],[0,55,'southern']])
    assert.ok((m.roof(x,z)??0)<2,name+' court is open at '+x+', '+z);
  for(const [x,z] of [[0,-80],[0,-30],[-40,0],[36.5,-50],[-36,-50],[-19,2]])assert.ok(m.roof(x,z)>18,'wing at '+x+', '+z);
});
probe('gateway-of-india',m=>{
  // Three white domes in wells below the parapets: none of them breaks the
  // outline of the walls, seen from the quay. The middle one reaches 83 feet.
  for(const [x,z,r,well,rim,tip] of [[0,9.5,6.35,21.6,25.4,25.3],[15.45,6.75,5.35,17,20,19.8],[-15.45,6.75,5.35,17,20,19.8]]) {
    close(m.roof(x+.1,.1),tip,.15,'tip of a dome');
    for(const s of [-1,1])close(m.roof(x+.1,s*z),rim,.1,'parapet');
    assert.ok(m.roof(x+.1,.1)<rim,'dome stays below its parapet');
    assert.ok(m.roof(x+.1,r-.3)>well+.3&&m.roof(x+.1,r+.4)<well+.1,'dome no wider than '+2*r+' m');
  }
  assert.ok(m.hit([0,6,40],[0,0,-1])===undefined,'arch open to the sea');
  for(const s of [-1,1])for(const t of [-1,1])assert.ok(m.roof(s*8.9+.1,t*8.9)>29.5,'turret');
});
probe('taj-palace',m=>{
  assert.ok(m.roof(-34,20)===undefined,'court with the pool');
  assert.ok(m.roof(-34,-47)>24&&m.roof(-34,45)>24,'both wings');
  close(m.roof(-38,-83),76,.2,'tower');
});
probe('badshahi',m=>{
  for(const s of [-1,1])for(const t of [-1,1])assert.ok(m.roof(s*88+.6,t*88+.4)>54,'minaret on the corner');
  assert.ok(m.roof(20,20)<3,'open court');
});
probe('mazar-e-quaid',m=>close(m.hit([0,30,60],[0,0,-1]).z,11.4,2.6,'dome'));
probe('faisal-mosque',m=>{
  close(m.roof(0,0),41.5,7,'tent');
  for(const s of [-1,1])for(const t of [-1,1])assert.ok(m.roof(s*47,t*46)>89,'minaret');
});
probe('harmandir-sahib',m=>{
  close(m.roof(-43,0),1.5,.1,'causeway, above the water');
  close(m.roof(-2.9,0),18.1,.9,'dome over the western part');
  assert.ok(m.roof(10.5,0)>9&&m.roof(10.5,4)<9,'half a hexagon to the east');
  assert.ok(m.roof(-40,20)===undefined&&m.roof(0,20)===undefined,'open water around');
});
probe('charminar',m=>assert.ok(m.hit([0,5,40],[0,0,-1])===undefined&&m.hit([40,5,0],[-1,0,0])===undefined,'four open arches'));
probe('victoria-memorial',m=>assert.ok(m.roof(35,-3)===undefined&&m.roof(35,20)>12,'open courts between the ranges'));
probe('jatiya-sangsad',m=>{
  close(m.roof(0,0),46.3,.1,'parasol over the chamber');
  for(const [x,z] of [[-41,-39.5],[-40.6,38.3],[37.4,37],[36,-40.7]])close(m.roof(x,z),33.6,.15,'offices on the diagonals');
  // One mass: roof all the way round, between the blocks as well.
  for(let i=0;i<72;i++)assert.ok(m.roof(40*Math.sin(i*Math.PI/36),40*Math.cos(i*Math.PI/36))>26.9,'ring roof at '+i*5+' degrees');
  close(m.roof(-24.2,10.5)??0,43.5,.1,'light well');
  // Lake between the arms, inside the old slab.
  for(const [x,z] of [[-70,-60],[65,-60],[-72,50],[68,45],[-40,62],[40,62],[-22,75],[22,75]])assert.equal(m.roof(x,z),undefined,'water at '+x+', '+z);
});
probe('lotus-tower',m=>{
  assert.ok(m.hit([0,120,60],[0,0,-1]).z<9.5&&m.hit([0,232,60],[0,0,-1]).z>19,'bud on its stem');
});
console.log('PASS landmarks of South Asia: heights, plans, bearings, facing');
