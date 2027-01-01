// Published heights and surveyed plans of the landmarks of Africa. Sources in
// docs/map/world-landmarks.md.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

// Thousands of rays look for faces turned inside out: once for a model.
const faced=new Set();
const probe=(id,check)=>{
  for(const detail of [false,true]) {
    const m=measure(id,detail),key=id+(m.site.detailM?detail:'');
    if(!faced.has(key))facing(m,id);
    faced.add(key);
    check(m,detail);
    m.dispose();
  }
};
// id: height, width east-west, length north-south, in the site's own axes.
const sizes={
  // Above the hill of the relief, and with the slope below the foot.
  'red-pyramid':[104-38,255.6,255.6],'bent-pyramid':[104.4-12,213.9,325.6],
  sphinx:[20.2,74.9,],'cairo-tower':[187,,],'muhammad-ali':[82,56.3,111.7],
  'hassan-ii':[210,268.6,],zaytuna:[43,74.7,78.4],'djamaa-el-djazair':[265,,],'maqam-echahid':[96,,],
  'necom-house':[160,42.3,],'national-theatre':[31,,],kicc:[105,138,100.3],'hillbrow-tower':[269,,],'ponte-city':[173,,],
  'cape-town-stadium':[,260.4,282.2],'clock-tower':[27.6,9.9,9.9],yamoussoukro:[158,,],'renaissance-monument':[50,,],
};
for(const [id,[h,w,l]] of Object.entries(sizes))probe(id,(m,detail)=>{
  if(h)close(m.max.y,h,Math.max(.8,h*.006),id+' height');
  const slack=detail?3:4.5;
  if(w)close(m.max.x-m.min.x,w,slack,id+' width');
  if(l)close(m.max.z-m.min.z,l,slack,id+' length');
});
probe('sphinx',m=>{
  assert.ok(m.hit([80,15,2],[-1,0,0]).x>16,'faces the rising sun');
  close(m.roof(-10,2),11.4,.8,'back');
  assert.ok(m.roof(33,2)===undefined||m.roof(33,2)<1,'open between the paws');
  for(const z of [-3,7.4])close(m.roof(30,z),4,.6,'paw');
});
probe('bent-pyramid',m=>{
  // 54 degrees below the bend, 43 above it.
  close(m.roof(77.5,0),24-12,3,'steep foot');close(m.roof(60,0),47-12,4,'bend');close(m.roof(30,0),76.6-12,3,'flat top');
  // Its satellite rises at 44.5 degrees from the ground at 17 m below.
  close(m.roof(13,175.7),13-16.5,2.5,'satellite');
});
// Lowest ground at the foot of each pyramid, from the relief: no daylight below.
for(const [id,edge,ground] of [['red-pyramid',110,-46.3],['bent-pyramid',94.7,-16.5],['khufu',115,-23.3],['khafre',107.5,-17.9],['menkaure',52.3,-10.8]])probe(id,m=>{
  for(const [x,z] of [[edge+2,0],[-edge-2,0],[0,-edge-2]])assert.ok(m.roof(x,z)<ground+12,id+' slope below the foot');
  assert.ok(m.points.filter(p=>Math.abs(p.x)>edge&&Math.abs(p.z)>edge&&p.z<edge+30&&p.y<ground-2).length>=4,id+' reaches the sand');
});
// measure() turns every model to the axes of its drawing. Here it stands on
// the map: compass bearing, from the site, of the middle of a part, as the
// footprints of OpenStreetMap have it (it has none for the Renaissance).
const degrees=180/Math.PI;
for(const [id,bearing,part] of [
  ['sphinx',99,(r,y)=>y>15],                        // the head, to the sunrise
  ['muhammad-ali',312,(r,y)=>y>60],                 // minarets on the courtyard, away from Mecca
  ['hassan-ii',5,(r,y)=>y>41&&y<61&&r>30],          // the hall, over the sea
  ['zaytuna',278,(r,y)=>y>25],                      // minaret at the west corner
  ['djamaa-el-djazair',114,(r,y)=>y>50&&y<68&&r>100],// the dome, east of its minaret
  ['necom-house',30,(r,y)=>y>5&&y<9&&r>30],         // the podium, away from the lagoon
  ['kicc',243,(r,y)=>y>18&&r>35&&r<66],             // the amphitheatre
  ['yamoussoukro',31,(r,y)=>y>35&&r>140],           // the forecourt
  ['renaissance-monument',241,(r,y)=>y>46],         // the child, on the arm to the Atlantic
])for(const detail of [false,true]) {
  const g=landmarkGeometry(measure(id,detail).site,0,detail),p=g.attributes.position;
  let east=0,south=0,n=0;
  for(let i=0;i<p.count;i++)if(part(Math.hypot(p.getX(i),p.getZ(i)),p.getY(i))) {east+=p.getX(i);south+=p.getZ(i);n++;}
  assert.ok(n>3,id+' part');
  const off=((Math.atan2(east,-south)*degrees-bearing+540)%360+360)%360-180;
  assert.ok(Math.abs(off)<8,id+' stands '+off.toFixed(1)+' degrees off its bearing');
  g.dispose();
}
probe('cairo-tower',m=>{
  close(m.roof(-10.4,10),20,.1,'entrance block');close(m.roof(-36,0),5,.1,'low range of the garden');
  assert.ok(m.points.filter(p=>Math.abs(p.y-80)<8&&Math.hypot(p.x,p.z)>7.2).length>=8,'lattice around the core');
  const wide=y=>Math.max(...m.points.filter(p=>Math.abs(p.y-y)<15).map(p=>Math.hypot(p.x,p.z)));
  assert.ok(wide(16)>8&&wide(90)<8.4&&wide(150)>10.5,'a stem that narrows below its flower');
});
probe('muhammad-ali',m=>{
  close(Math.max(...m.points.filter(p=>Math.hypot(p.x,p.z)<1).map(p=>p.y)),52,.8,'great dome with its finial');
  assert.ok(m.hit([-2,41,60],[0,0,-1]).z<11.7,'21 m across');
  for(const s of [-1,1])assert.ok(m.roof(s*22.1,22.1)>81,'minaret on the courtyard');
  assert.ok(m.roof(12,40)<.2,'open courtyard');
});
probe('hassan-ii',m=>{
  // A shaft of 25 m, its corner to the square, and the hall of 60 m behind.
  close(m.hit([0,60,60],[0,0,-1]).z,17.7,.5,'corner of the minaret');
  assert.ok(m.roof(4,-65)>60&&m.roof(4,-65)<65,'sliding roof');
  assert.ok(m.roof(0,30)===undefined,'open square');
});
probe('zaytuna',m=>{
  assert.ok(m.roof(-23.7,-22.7)>42,'minaret at the west corner of the court');
  assert.ok(m.roof(0,-2)===undefined,'court');
  for(const z of [18.6,45])assert.ok(m.roof(0,z)>14.5,'dome on the axis');
});
probe('djamaa-el-djazair',m=>{
  close(m.hit([0,120,60],[0,0,-1]).z,13.5,.6,'26.8 m wide');
  assert.ok(m.roof(213.5,32.2)>70,'dome of 70 m');
  close(m.hit([213.5,47.5,120],[0,0,-1]).z-32.2,25,.8,'50 m across');
  close(m.roof(150,-20),22.5,.1,'prayer hall');
});
probe('maqam-echahid',m=>{
  // Three leaves apart at the feet, one at the top.
  for(const a of [73,193,313]) {
    const u=Math.sin(a*Math.PI/180),v=Math.cos(a*Math.PI/180);
    assert.ok(m.hit([90*u,10,90*v],[-u,0,-v]).length()>28,'foot at '+a);
    const p=m.hit([-90*u,5,-90*v],[u,0,v]);
    assert.ok(p.x*u+p.z*v>25,'open between the feet');
  }
  close(Math.max(...m.points.filter(p=>Math.hypot(p.x,p.z)>6).map(p=>p.y)),92,.2,'tips of the leaves');
  assert.ok(m.roof(0,0)>75,'turret in the fork');
  for(const a of [73,193,313]) {
    // 22 m broad where the survey has the belly of the leaf.
    const u=Math.sin(a*Math.PI/180),v=Math.cos(a*Math.PI/180),at=w=>m.roof(20*u+w*v,20*v-w*u);
    assert.ok(at(9.5)>8&&at(-9.5)>8&&at(13)===undefined,'belly of the leaf at '+a);
  }
  for(const y of [55,62,67])for(const a of [13,133,253].map(d=>d*Math.PI/180)) {
    const u=Math.sin(a),v=Math.cos(a),p=m.hit([90*u,y,90*v],[-u,0,-v]);
    assert.ok(Math.hypot(p.x,p.z)<5.2,'turret between the leaves at '+y);
  }
});
probe('kicc',m=>{
  close(m.hit([0,60,60],[0,0,-1]).z,11.8,.7,'round tower');
  close(m.roof(-47.8,.2),31.5,1,'cone of the amphitheatre');
});
probe('ponte-city',m=>assert.ok(m.roof(0,0)<3,'open core'));
probe('cape-town-stadium',m=>{
  close(m.roof(0,0),11.9,.4,'pitch above the slope');
  const side=m.roof(112,0),end=m.roof(0,-123);
  assert.ok(side-end>7&&side<52,'the roof is a saddle: '+side+' '+end);
  assert.ok(m.hit([0,24,0],[1,0,0]).x<90,'stands under the roof');
});
probe('yamoussoukro',m=>{
  assert.ok(m.hit([0,61,120],[0,0,-1]).z>44.5,'a dome of 90 m');
  close(m.roof(0,-100),34.5,.1,'portico');
  for(const s of [-1,1])close(m.roof(s*128,-225),33,.2,'gallery of the forecourt');
  assert.ok(m.roof(0,-225)===undefined,'open forecourt');
});
probe('necom-house',m=>close(m.roof(12,0),109,.2,'slab'));
probe('renaissance-monument',m=>close(m.hit([0,32,-60],[0,0,1]).z,-3.5,1,'chest of the man'));
probe('hillbrow-tower',m=>assert.ok(m.hit([0,120,60],[0,0,-1]).z<7&&m.hit([0,216.8,60],[0,0,-1]).z>14.5,'shaft and restaurant'));
