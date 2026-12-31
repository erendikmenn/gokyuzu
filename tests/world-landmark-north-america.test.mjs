// Published heights and surveyed plans of the landmarks between Toronto and
// Miami. Sources in docs/map/world-landmarks.md.
import assert from 'node:assert/strict';
import { Group } from 'three';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

const probe=(id,check)=>{
  for(const detail of [false,true]) {
    const m=measure(id,detail,false);
    facing(m,id);
    check(m,detail);
    m.dispose();
  }
};
// id: height, width east-west, length north-south, in the site's own axes.
const sizes={
  'united-nations':[155.3,,],'hudson-yards':[387,,],
  'cn-tower':[553.3,,],'us-capitol':[87.8,,],'washington-monument':[169.3,,],
  'willis-tower':[527,75,76.7],'john-hancock':[457.2,81.6,51],'gateway-arch':[192,,192],
  'space-needle':[184.2,42,42],'los-angeles-city-hall':[138.4,80,131],'capitol-records':[73.9,,55],
  'griffith-observatory':[23.5,72,],
};
for(const [id,[h,w,l]] of Object.entries(sizes))probe(id,m=>{
  if(h)close(m.max.y,h,Math.max(.8,h*.004),id+' height');
  if(w)close(m.max.x-m.min.x,w,1.6,id+' width');
  if(l)close(m.max.z-m.min.z,l,1.8,id+' length');
});
probe('rockefeller',m=>{
  assert.ok(m.max.y>260&&m.max.y<267,'70 floors and the radar on the roof');
  close(m.hit([-10,200,60],[0,0,-1]).z-m.hit([-10,200,-60],[0,0,1]).z,31,1.5,'a slab');
  // It stands on the ground, and sixteen floors close the west end.
  for(const x of [36,40,46])assert.ok(m.hit([x,15,60],[0,0,-1]),'no gap above the podium at '+x);
  close(m.roof(-102,-8),70,.2,'the western wing');
});
probe('united-nations',m=>{
  // The Assembly sags to the dome in its middle; the pavilion lies beside it.
  close(m.roof(-42,-126),32.4,.5,'dome');
  close(m.roof(-42,-180),25,1.5,'north end');
  close(m.roof(-81,-88),4,.1,'pavilion');
  for(const z of [5,-111])close(m.roof(20,z),19.3,.1,'both ends of the Conference Building');
});
probe('hudson-yards',m=>{
  // The crown falls from the corner above the deck, which hangs on a wall.
  const [se,sw,ne,nw]=[[-9,13],[-43,13],[-5,-25],[-43,-25]].map(p=>m.roof(...p));
  assert.ok(se>383&&Math.max(sw,ne,nw)<360,'high in the south-east');
  close(m.roof(-30,25),310,.2,'the lower mass');
  close(m.roof(12,28),335,.2,'the Edge');
  close(m.hit([-36,334,60],[0,0,-1]).z,14.2,.4,'wall behind the deck');
});
probe('flatiron',m=>{
  close(m.max.y,93.6,.5,'22 storeys, 307 feet');
  const wide=z=>m.hit([60,40,z],[-1,0,0]).x-m.hit([-60,40,z],[1,0,0]).x;
  assert.ok(wide(-26)<10&&wide(20)>24,'the wedge');
});
probe('cn-tower',m=>{
  close(m.hit([60,346,0],[-1,0,0]).x,23,.6,'main deck');
  close(m.hit([60,447,0],[-1,0,0]).x,10.8,.9,'upper deck');
});
probe('rogers-centre',m=>{
  close(m.max.y,86,1.5,'282 feet');
  for(const z of [-60,-20,15,60])assert.ok(m.roof(0,z)>65,'closed roof at '+z);
  for(const [x,z] of [[-104,-6.5],[-101.4,-40],[-98,-94],[104,-98]])assert.ok(m.roof(x,z)>31,'no gap in the walls at '+x+','+z);
});
probe('toronto-city-hall',m=>{
  close(m.max.y,99.5,1.8,'the taller of two shells');
  for(const [x,z,y] of [[46,0,99.5],[-27,0,79.4]])close(m.roof(x,z),y,1.8,'shell at '+x);
  // The shells end in concrete, beside a strip of glass.
  for(const [x,z,u,v] of [[-21.8,18.8,.64,.77],[-.6,-38.6,.97,-.24],[34.5,26.75,-.74,.68],[10.35,-42,-.99,-.13]])
    for(let y=20;y<70;y+=1.7)assert.ok(m.colour([x+2*u,y,z+2*v],[-u,0,-v])[0]>.25,'blank end of the shell at '+x+','+y);
});
probe('us-capitol',m=>{
  // The colonnades of the wings stand on their basement, not in the air.
  for(const s of [-1,1]) {
    const z=s*90.3+(s>0?-.5:-1.6);
    assert.ok(m.hit([0,4,s*150],[0,0,-s]).z*s>z*s+23,'basement at the end of the wing');
    assert.ok(m.hit([-60,4,z],[1,0,0]).x<-41,'basement on the west side');
  }
});
probe('willis-tower',m=>{
  // Nine tubes of 75 feet end at 50, 66, 90 and 108 floors.
  for(const [x,z,y] of [[-23,-23,203.6],[23,23,203.6],[23,-23,269],[-23,23,269],[0,-23,365.6],[23,0,365.6]])
    close(m.roof(x,z),y,.6,'tube at '+x+','+z);
  assert.ok(m.roof(-23,4)>440&&m.roof(0,6)>440,'two tubes to the top');
});
probe('john-hancock',m=>{
  const at=y=>m.hit([90,y,2],[-1,0,0]).x;
  assert.ok(at(20)>39&&at(300)<27.5&&at(300)>24,'the walls lean in');
});
probe('marina-city',m=>{
  close(m.max.y,179,.1);
  for(const x of [0,54])close(m.roof(x,x?-27.8:0),179,.1,'both towers');
  assert.equal(m.roof(27,-60),undefined);
});
probe('gateway-arch',m=>{
  // As wide as high, open below, and a triangle of 54 feet that thins to 17.
  assert.equal(m.hit([60,100,0],[-1,0,0]),undefined,'open under the crown');
  assert.ok(m.hit([60,190,0],[-1,0,0]),'crown');
  close(m.max.x-m.min.x,16.5,.6,'thickest at the feet');
});
probe('space-needle',m=>{
  close(m.hit([0,157.4,60],[0,0,-1]).z,21,.8,'halo');
  assert.ok(m.hit([60,80,0],[-1,0,0]).x<7,'slender waist');
});
probe('freedom-tower',m=>{
  close(m.roof(0,0),80.6,.2,'255 feet and a finial');
  close(m.roof(-40,-12),19,1,'three storeys below');
  close(m.hit([60,35,.6],[-1,0,0]).x,6.2,.5,'shaft');
});
probe('fontainebleau',m=>{
  assert.ok(m.max.y>45.7&&m.max.y<52.2,'150 feet and the lift houses');
  // Convex to the city in the north-west, open to the garden and the ocean.
  close(m.roof(-21.8,-10),45.7,.1,'crescent');
  assert.ok(m.roof(20,-1)<8&&m.roof(10,-12)<8,'garden in the hollow');
});
probe('griffith-observatory',m=>{
  close(m.roof(0,11.8),23.5,.3,'main dome, 77 feet');
  for(const s of [-1,1])close(m.roof(s*29.4,-17.3),16.8,.6,'telescope dome, 55 feet');
  close(m.hit([0,11.3,80],[0,0,-1]).z-11.8,12.8,.5,'84 feet across');
});
probe('capitol-records',m=>close(m.roof(10,0),47.2,.3,'13 floors'));
probe('hollywood-sign',(m,detail)=>{
  close(m.max.y,15.5,.3,'letters of 45 feet on their posts');
  // Nine letters stand apart, 105 m from end to end.
  close(m.max.x-m.min.x,105.5,1.5);
  const rows=[];
  for(let x=-54;x<54;x+=.5)rows.push(!!m.hit([x,2.9,40],[0,-.0,-1])||!!m.hit([x,14.1,40],[0,0,-1]));
  assert.ok(rows.filter((v,i)=>v&&!rows[i-1]).length>=9,'gaps between the letters');
});

// The audit against the map does not notice when one of these is turned: the
// letters read from the south, the door of the observatory opens to the north,
// two tubes of Willis Tower end first in the north-west and south-east, and the
// long side of Los Angeles City Hall lies along Spring Street.
for(const [id,bearing] of [['hollywood-sign',0],['griffith-observatory',0],['willis-tower',-1],['los-angeles-city-hall',37.7]])
  close(landmarkSites.find(s=>s.id===id).bearing,bearing,.5,id+' bearing');
// The lawn of the observatory lies higher than the centre of its plan.
for(const detail of [false,true])lifted('griffith-observatory',detail,3.4);
// The pavilion and the flags on First Avenue stand on their own ground.
for(const detail of [false,true]) {
  const g=landmarkGeometry(landmarkSites.find(s=>s.id==='united-nations'),0,detail);
  assert.equal(g.userData.footings?.length,detail?32:2,'pavilion, strip and flags');
  g.dispose();
}

// Each letter follows the slope below it.
{
  const site=landmarkSites.find(s=>s.id==='hollywood-sign'),group=new Group();
  const layer=gameLandmarks(group,freeGrid(site),0,(x,z)=>400-.5*z);
  for(let i=0;i<70;i++)layer.update({x:0,z:0,altitudeM:450});
  const mesh=group.getObjectByName('world-landmark-hollywood-sign'),f=mesh.geometry.userData.footings;
  assert.equal(f.length,9);
  const flat=landmarkGeometry(site,0,true).attributes.position,p=mesh.geometry.attributes.position;
  for(const b of f)close(p.getY(b.first/3)-flat.getY(b.first/3),-.5*b.z,.05,'footing');
  layer.dispose();
}

// After dark the floodlit stone, not a beacon alone, carries the monuments.
for(const [id,y0,y1] of [['us-capitol',30,80],['washington-monument',10,140],['los-angeles-city-hall',50,130],['griffith-observatory',2,12],['freedom-tower',20,60],['gateway-arch',10,180]])
  for(const detail of [false,true]) {
    const g=landmarkGeometry(landmarkSites.find(s=>s.id===id),1,detail),{position:p,color:c}=g.attributes;
    let lit=0,all=0;
    for(let i=0;i<p.count;i++)if(p.getY(i)>=y0&&p.getY(i)<=y1){all++;if(c.getX(i)>.12)lit++;}
    assert.ok(lit>all*.3,id+' floodlit '+lit+' of '+all);
    g.dispose();
  }
console.log('PASS 20 landmarks from Toronto to Miami: heights, plans, slopes and floodlight');
