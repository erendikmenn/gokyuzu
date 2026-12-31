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
// id: height, width east-west, length north-south, in the site's own axes.
const sizes={
  'taj-mahal':[73,312,103],humayun:[47,98,98],'jama-masjid':[45,,],'qutub-minar':[72.5,14.3,14.3],'india-gate':[42,22,31],
  'lotus-temple':[34.3,,],'lahori-gate':[,,],rashtrapati:[64,,200],'gateway-of-india':[26,46,22],csmt:[61,76,106],
  'taj-palace':[76,80,159],antilia:[173,,],badshahi:[60.5,,186],'minar-e-pakistan':[70,56,56],'mazar-e-quaid':[43,,],
  'faisal-mosque':[90,282,163],'harmandir-sahib':[25.6,,],charminar:[48.7,28.5,28.5],'victoria-memorial':[56,106,80],
  'jatiya-sangsad':[46.6,,],'lotus-tower':[350,82.8,82.8],boudhanath:[36,83,83],
};
for(const [id,[h,w,l]] of Object.entries(sizes))probe(id,(m,detail)=>{
  // Finials are left out from afar.
  if(h)close(m.max.y,h,detail?Math.max(.8,h*.006):2.2,id+' height');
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
  ['taj-palace',359,(r,y)=>y>65],               // the tower, north of the old wing
  ['badshahi',259,(r,y)=>y>26&&r<85],           // domes on the side of Mecca
  ['mazar-e-quaid',237,(r,y)=>y>4.1&&y<4.3&&r>40],// the terrace
  ['faisal-mosque',72,(r,y)=>y>0&&y<7&&r>110],  // the court, to the east
  ['harmandir-sahib',301,(r,y)=>y>8&&r>40],     // the gate, before the Akal Takht
  ['jatiya-sangsad',178,(r,y)=>y>30.8&&y<31.2], // the mosque over the south entrance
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
  assert.ok(m.hit([40,29,0],[-1,0,0]).x>8.5,'attic');
});
probe('lotus-temple',m=>assert.ok(m.hit([0,8,80],[0,0,-1]).z>20&&m.roof(0,0)>25,'closed ranks of petals'));
probe('gateway-of-india',m=>{
  close(m.roof(3,2),24.8,1.4,'dome over the middle hall');
  close(m.roof(16,0),20.5,1.5,'side hall');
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
  close(m.roof(-43,0),.5,.1,'causeway');
  assert.ok(m.roof(-40,20)===undefined&&m.roof(0,20)===undefined,'open water around');
});
probe('charminar',m=>assert.ok(m.hit([0,5,40],[0,0,-1])===undefined&&m.hit([40,5,0],[-1,0,0])===undefined,'four open arches'));
probe('victoria-memorial',m=>assert.ok(m.roof(35,-3)===undefined&&m.roof(35,20)>12,'open courts between the ranges'));
probe('jatiya-sangsad',m=>{
  close(m.roof(0,0),46.6,.1,'assembly hall');
  for(const s of [-1,1])for(const t of [-1,1])close(m.roof(s*36,t*35),33.5,.1,'offices on the diagonals');
});
probe('lotus-tower',m=>{
  assert.ok(m.hit([0,120,60],[0,0,-1]).z<9.5&&m.hit([0,232,60],[0,0,-1]).z>19,'bud on its stem');
});
console.log('PASS landmarks of South Asia: heights, plans, bearings, facing');
