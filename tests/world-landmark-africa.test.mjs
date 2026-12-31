// Published heights and surveyed plans of the landmarks of Africa. Sources in
// docs/map/world-landmarks.md.
import assert from 'node:assert/strict';
import { close, facing, measure } from './world-landmark-measure.mjs';

const probe=(id,check)=>{
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    facing(m,id);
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
probe('cairo-tower',m=>{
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
  assert.ok(m.roof(-23.7,-22.7)>42,'minaret at the north corner of the court');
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
});
probe('yamoussoukro',m=>{
  assert.ok(m.hit([0,61,120],[0,0,-1]).z>44.5,'a dome of 90 m');
  close(m.roof(0,-100),34.5,.1,'portico');
  for(const s of [-1,1])close(m.roof(s*128,-225),33,.2,'gallery of the forecourt');
  assert.ok(m.roof(0,-225)===undefined,'open forecourt');
});
probe('hillbrow-tower',m=>assert.ok(m.hit([0,120,60],[0,0,-1]).z<7&&m.hit([0,216.8,60],[0,0,-1]).z>14.5,'shaft and restaurant'));
