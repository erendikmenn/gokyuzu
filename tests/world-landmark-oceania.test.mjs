// Landmarks of Sydney, Melbourne, Auckland and Queenstown against their
// published sizes. Every model near and far.
import assert from 'node:assert/strict';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { floating, glowing } from './world-landmark-ground.mjs';
import { close, facing, measure } from './world-landmark-measure.mjs';
import { wall } from '../src/maps/world/landmark-architecture.js';

// id, latitude, longitude, bearing, height. A flagstaff and the finial of a
// clock are drawn near only.
const all=[
  ['sydney-tower',-33.870494,151.208945,0,309],['queen-victoria',-33.87177,151.206685,-2.72,60],['st-marys-sydney',-33.87123,151.213338,6.4,74.6],['crown-sydney',-33.862066,151.201012,0,271.3],
  ['eureka-tower',-37.821584,144.964535,33,297.3],['australia-108',-37.823152,144.963972,45,316.7],['arts-centre-melbourne',-37.821498,144.968427,17.5,162],['mcg',-37.82,144.9834,0,85],
  ['flinders-street',-37.818234,144.965637,-20.3,null],['royal-exhibition',-37.804745,144.971499,8,null],['shrine-melbourne',-37.830533,144.973446,-20.3,null],
  ['sky-tower',-36.848467,174.762185,0,328],['auckland-museum',-36.860751,174.77781,-.5,null],['skyline-queenstown',-45.02643,168.64924,-35,15.2],
];
for(const [id,lat,lon,bearing,height] of all) {
  const site=landmarkSites.find(s=>s.id===id),light=[];
  close(site.lat,lat,.000002,id);close(site.lon,lon,.000002,id);close(site.bearing,bearing,.05,id+' bearing');
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    if(height)close(m.max.y,height,.1,id);
    // The terminal stands on a steep slope.
    assert.ok(m.min.y<=(id==='skyline-queenstown'?-40:-12),id+' stands in the ground: '+m.min.y);
    assert.equal(m.empty(),0,id+' empty faces');
    facing(m,id);m.dispose();
    light.push(glowing(site,detail));
  }
  assert.ok(light[1]>0&&light[0]/light[1]>.6&&light[0]/light[1]<1.5,id+' light, far and near '+(light[0]/light[1]).toFixed(2));
  floating(site);
}
// Width of a round model between two heights.
const wide=(m,low,high,x=0,z=0,reach=1e9)=>2*Math.max(...m.points.filter(q=>q.y>low&&q.y<high&&Math.hypot(q.x-x,q.z-z)<reach).map(q=>Math.hypot(q.x-x,q.z-z)));
// Groups of points round the axis, more than some degrees apart.
const groups=(points,apart)=>{
  const a=points.map(p=>Math.atan2(p.x,p.z)*180/Math.PI).sort((a,b)=>a-b);
  return a.filter((v,i)=>v-(i?a[i-1]:a.at(-1)-360)>apart).length;
};
const high=(m,x,z,r)=>Math.max(...m.points.filter(q=>Math.hypot(q.x-x,q.z-z)<r).map(q=>q.y));
for(const detail of [false,true]) {
  const t=measure('sydney-tower',detail);
  close(wide(t,245,262),31,1,'turret');close(wide(t,-13,-11),6.7,.3,'shaft');
  // The cables spread to the roof of the shops and are narrow at the waist.
  assert.equal(groups(t.points.filter(q=>q.y>39&&q.y<41&&Math.hypot(q.x,q.z)>12),2),detail?56:18,'cables');
  assert.ok(wide(t,39,41)>25&&wide(t,188,196)<10,'hourglass of cables');t.dispose();

  const q=measure('queen-victoria',detail);
  close(q.max.z-q.min.z,190,4,'length of the arcade');close(wide(q,35.5,38.5),19.8,1,'central dome');
  let domes=0;
  for(const z of [-89.5,-79.4,-49,-39.2,-10.8,10.8,39.2,49,79.4,89.5])for(const x of [-10.8,10.8])if(high(q,x,z,1)>24)domes++;
  assert.equal(domes,20,'small domes');q.dispose();

  const s=measure('st-marys-sydney',detail);
  close(s.roof(-.6,10),30.3,.4,'ridge of the nave');
  for(const x of [-8.3,7.1])close(high(s,x,50.2,2),74.6,.1,'spire');
  close(Math.max(...s.points.filter(p=>Math.abs(p.z+14)<8).map(p=>p.y)),46.3,.1,'crossing tower');s.dispose();

  const c=measure('crown-sydney',detail);
  close(c.roof(25,25),110,1,'petal of the hotel');close(c.roof(0,90),27,.1,'podium');
  // The three crests turn by sixty degrees.
  const crest=y=>{ let best=0,at=0;for(let a=0;a<120;a++){const r=a*Math.PI/180,p=c.hit([200*Math.sin(r+Math.PI),y,200*Math.cos(r+Math.PI)],[-Math.sin(r+Math.PI),0,-Math.cos(r+Math.PI)]),d=Math.hypot(p.x,p.z);if(d>best){best=d;at=a;}}return at; };
  close((crest(250)-crest(40)+120)%120,60*210/271.3,4,'twist');c.dispose();

  const e=measure('eureka-tower',detail);
  const gold=e.colour([0,284,200],[0,0,-1]),blue=e.colour([10,150,200],[0,0,-1]),red=e.colour([-1,275,200],[0,0,-1]);
  assert.ok(gold[0]>2*gold[2]&&blue[2]>blue[0]&&red[0]>4*red[1],'gold crown, blue shaft and red stripe');
  close(e.roof(-20,8),177,1,'lower wing');close(e.roof(15,-15),207,1,'higher wing');e.dispose();

  const a=measure('australia-108',detail);
  close(wide(a,209,219)-wide(a,150,205),2*5.5,4,'overhang of the starburst');
  const star=a.colour([0,212,200],[0,0,-1]);assert.ok(star[0]>2*star[2],'golden starburst');a.dispose();

  const r=measure('arts-centre-melbourne',detail);
  assert.ok(wide(r,10,24)>75&&wide(r,60,70)<9,'skirt and slender spire');r.dispose();

  const g=measure('mcg',detail);
  // An arena of 174 by 149 metres under the sky, a ring of roofs round it.
  for(const [x,z] of [[5,10],[88,-1.5],[-78,-1.5],[5,70],[5,-72]])assert.ok(g.roof(x,z)<2,'open field at '+x+' '+z);
  for(const [x,z] of [[130,-5],[-130,-5],[0,105],[0,-125]])assert.ok(g.roof(x,z)>40,'roof at '+x+' '+z);
  assert.equal(groups(g.points.filter(p=>p.y>84.9),20),6,'six light towers');
  const head=(low,high)=>g.points.filter(p=>p.y>low&&p.y<high&&p.x>140).map(p=>p.x);
  assert.ok(Math.min(...head(84.9,86))<Math.min(...head(71.9,72.1))-2,'the lamps look down on the field');g.dispose();

  const f=measure('flinders-street',detail);
  close(f.roof(137.6,5.4),50,.2,'dome');close(wide(f,20.9,26.5,137.6,5.4,10),18,1.2,'drum of the dome');close(f.roof(-53.9,-5.8),49.5,.2,'clock tower');
  assert.ok(f.roof(-120,-5)<21&&f.roof(100,-5)<25,'long wings');
  // Both slopes over the great arch, which are too small for `facing`.
  const corner=wall(143.6,-2.8,.69,-.724);
  for(const u of [-8,-4,4,8]){const [x,,z]=corner(u,0,-1);assert.ok(f.face([x,300,z],[0,-1,0])<-.5,'gable over the arch at '+u);}
  f.dispose();

  const x=measure('royal-exhibition',detail);
  close(high(x,0,0,2.5)-(detail?10.4:0),68,.3,'dome of the hall');assert.ok(x.max.x-x.min.x>150,'length of the hall');x.dispose();

  const h=measure('shrine-melbourne',detail);
  // The skylight is 20.4 metres above the floor of the sanctuary at 5.2.
  close(h.roof(0,0),31.3,.2,'symbol of glory');assert.ok(h.roof(0,1.4)>25.6&&h.roof(0,1.4)<29,'skylight');
  close(high(h,0,19,1),detail?19.1:17.9,1,'pediment');
  // The sloping cornices of both porticoes show their front.
  for(const s of [-1,1])for(const u of [-1,1]) {
    const p=h.face([u*5.2,16.5,s*200],[0,0,-s]);
    assert.ok(p<-.5,'cornice of the pediment at '+u+' '+s+': '+p);
  }
  h.dispose();

  const k=measure('sky-tower',detail);
  close(wide(k,-14,-11,0,0,7),12,1,'shaft');close(wide(k,186,191),33,1,'pod');close(k.roof(4.8,0),229,3,'upper deck');
  assert.ok(wide(k,290,326)<3,'mast');k.dispose();

  const u=measure('auckland-museum',detail);
  close(u.roof(-.4,30.5),21.4,1.5,'dome over the court');close(u.roof(0,-54.5),22.1,.1,'attic');
  // Eight columns with daylight between them and the wall.
  const gaps=Array.from({length:7},(_,i)=>u.hit([-12.9+i*4.3,8,-200],[0,0,1]).z);
  for(let i=0;i<8;i++)assert.ok(u.hit([-15.05+i*4.3,8,-200],[0,0,1]).z<-66,'column '+i);
  for(const z of gaps)assert.ok(z>-62.5,'open between the columns');u.dispose();
}
console.log('landmarks of Australia and New Zealand OK');
