// The monuments of the Arabian peninsula against their published sizes.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { missions } from '../src/maps/world/challenges.js';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';

const top=(m,test)=>Math.max(...m.points.filter(test).map(p=>p.y));
const near=(x,z,r)=>p=>Math.hypot(p.x-x,p.z-z)<r;
const golden=([r,g,b])=>r>g&&g>2*b;
for(const detail of [false,true]) {
  const h=measure('masjid-al-haram',detail,false);
  close(h.site.lat,21.4225149,.000002);
  close(h.site.lon,39.8261826,.000002);
  // The Kaaba: 14 m of cloth, 12 by 10.7 m, the door in the north-eastern
  // wall next to the eastern corner, the Hijr before the north-western one.
  const wall=degrees=>{
    const a=degrees*Math.PI/180,u=Math.sin(a),v=-Math.cos(a),p=h.hit([u*30,6,v*30],[-u,0,-v]);
    return Math.hypot(p.x,p.z);
  };
  close(top(h,near(0,0,9)),14,.01,'the Kaaba');
  close(wall(55)+wall(235),10.7,.2,'between the door and the back');
  close(wall(145)+wall(325),12,.2,'between the corners of the door side');
  const a=55*Math.PI/180,n=[Math.sin(a),-Math.cos(a)],e=[Math.cos(a),Math.sin(a)];   // out of the door wall, and along it to the south-east
  const probe=(u,y)=>h.hit([n[0]*30+e[0]*u,y,n[1]*30+e[1]*u],[-n[0],0,-n[1]]);
  const depth=(u,y)=>{ const p=probe(u,y); return p.x*n[0]+p.z*n[1]; };
  assert.ok(depth(3.15,5)>5.42&&depth(-3.15,5)<5.4,'the curtain hangs beside the eastern corner');
  const hijr=h.hit([-Math.cos(a)*30,.7,-Math.sin(a)*30],[Math.cos(a),0,Math.sin(a)]);
  close(Math.hypot(hijr.x,hijr.z),15.2,.3,'the wall of the Hijr');
  close(h.roof(-Math.cos(a)*15,-Math.sin(a)*15),1.31,.02,'and its height');
  assert.ok(h.face([-Math.cos(a)*30,.7,-Math.sin(a)*30],[Math.cos(a),0,Math.sin(a)])<0,'seen from outside');
  for(const [x,z,height] of [[14.7,-163.3,137],[48.8,-156.1,137],[-155.5,-50.8,137],[-163,-16.1,137],[-51.4,152.7,137],[-15.6,159.9,137],
    [-225.5,125.5,98],[-206.9,153.8,98],[110.5,100.5,98],[-353.5,-120.3,135],[-226.6,-295.7,135],[-183.8,-324.1,135],[27.5,-373.7,135]])
    close(top(h,near(x,z,1.6)),height,.1,'minaret at '+x+','+z);
  // The roofs of the halls, 21, 30 and 42 m high,
  // the lower one with the extension of King Fahd.
  for(const [x,z,height] of [[-120,60,21],[90,0,21],[125,0,30],[-250,-200,42],[-200,60,21]])close(h.roof(x,z),height+.35-9,.01,'roof at '+x+','+z);
  // On them the domes of King Fahd and Safa and, near by, the stair heads. The
  // floor behind the arcade covers the hill.
  close(h.roof(-154.5,76),24,.3,'dome of King Fahd');close(h.roof(137.4,75.8),31,.3,'dome of Safa');
  close(h.roof(-285.7,-148.5),detail?37:33.35,.01,'stair head');
  assert.ok(h.roof(58,58)>2,'floor above the slope of Safa');
  // Each side of the Kaaba is drawn to be seen from outside, the roof from above.
  for(const d of [55,145,235,325]) {
    const t=d*Math.PI/180,u=Math.sin(t),v=-Math.cos(t);
    assert.ok(h.face([u*30,12,v*30],[-u,0,-v])<0,'the cloth faces outwards at '+d);
  }
  assert.ok(h.face([.3,60,.4],[0,-1,0])<0,'and the roof upwards');
  // The belt goes all round, two thirds up the black cloth.
  for(const d of [55,145,235,325]) {
    const t=d*Math.PI/180,u=Math.sin(t),v=-Math.cos(t),at=y=>h.colour([u*30,y,v*30],[-u,0,-v]);
    assert.ok(golden(at(9.8)),'belt at '+d);
    for(const y of [7.5,11.5])assert.ok(Math.max(...at(y))<.03,'black cloth at '+d+', '+y+' m');
  }
  if(detail) {
    // The Black Stone in its silver frame: only in the eastern corner, 100° from north.
    const corner=(p,q)=>[n[0]*5.35*p+e[0]*6*q,n[1]*5.35*p+e[1]*6*q].map(c=>c/Math.hypot(5.35,6));
    for(const p of [1,-1])for(const q of [1,-1]) {
      const [x,z]=corner(p,q),c=h.colour([x*30,1.55,z*30],[-x,0,-z]);
      assert.equal(Math.min(...c)>.1,p>0&&q>0,'silver frame of the Black Stone, corner '+p+','+q);
    }
    // The golden spout pours into the Hijr, over the north-western wall.
    for(const d of [55,145,235,325]) {
      const t=d*Math.PI/180,u=Math.sin(t),v=-Math.cos(t);
      assert.equal(golden(h.colour([u*30,13.4,v*30],[-u,0,-v])),d===325,'spout at '+d);
    }
    assert.ok(h.roof(n[0]*16.85+e[0]*1.2,n[1]*16.85+e[1]*1.2)>2.5,'the Station of Abraham before the door side');
  }
  close(h.roof(-59,37.2),7.6,.05,'roof of the arcade');
  // The floor behind it reaches the walls of the halls, also at the widest place.
  close(h.roof(-95,16),4.28,.1,'closed floor behind the arcade');
  // Bays in the wall round the mataf would stand below that floor, and only their tips, 6.7 m up, would show.
  assert.equal(h.points.filter(p=>Math.abs(p.y-6.7)<.05&&Math.abs(Math.hypot(p.x+14,p.z+1)-82)<30).length,0,'no tips of bays in the floor of the mataf');
  if(detail)assert.ok(h.points.some(p=>Math.abs(p.y-6.7)<.05),'bays on the street side');
  // The inner face of the Hijr, seen from the side of the Kaaba.
  const [u0,v0]=[-Math.cos(a),-Math.sin(a)],from=[u0*9+.2,.7,v0*9],inner=h.hit(from,[u0,0,v0]);
  close(Math.hypot(inner.x,inner.z),13.7,.1,'inner face of the Hijr');
  assert.ok(h.face(from,[u0,0,v0])<0,'drawn towards the Kaaba');
  for(const [x,z,height] of [[-169.4,-255.7,49],[-268.2,-140.3,41.4],[-245.5,-176.1,41.4],[-65.5,-295.7,41.4],[-22.5,-302.4,41.4]])
    close(h.roof(x+.7,z),height,.5,'dome of the northern extension at '+x+','+z);
  facing(h,'masjid-al-haram');h.dispose();
  lifted('masjid-al-haram',detail,9);

  const c=measure('makkah-clock',detail);
  close(c.max.y,601,.4,'crescent');
  // The square frames are 43 m wide on the long sides and 37 on the short.
  for(const [x,z,w,out] of [[0,1,43,22.6],[0,-1,43,22.6],[1,0,37,28.9],[-1,0,37,28.9]]) {
    const at=q=>x?q.x*x:q.z*z,across=q=>Math.abs(x?q.z:q.x);
    const frame=c.points.filter(q=>Math.abs(at(q)-out-.4)<.05&&q.y>426&&q.y<472).map(across);
    close(2*Math.max(...frame),w,.05,'frame towards '+x+','+z);
    const dial=c.points.filter(q=>at(q)-out>.6&&at(q)-out<5&&Math.abs(q.y-449)<19.8&&across(q)<w/2).map(across);
    assert.ok(2*Math.max(...dial)>.95*Math.min(39.4,w-1)*.95&&2*Math.max(...dial)<w,'the dial fits its frame');
  }
  for(const s of [1,-1])assert.ok(c.face([10.1,592,s*60],[0,0,-s])<0,'both sides of the crescent face outwards');
  assert.ok(c.min.y<80,'stands in the podium');
  facing(c,'makkah-clock');c.dispose();

  const p=measure('masjid-an-nabawi',detail);
  for(const [x,z] of [[-187.4,35.5],[-186.3,-159.1],[-26.7,-171.3],[38.1,-170.3],[199.1,-160.5],[199.1,37.4]])close(top(p,near(x,z,1)),103.9,.4,'great minaret');
  for(const [x,z,height] of [[-40.3,-68.7,72],[48.7,-68.7,72],[-34.6,98.5,47.5],[45.2,97.4,60]])close(top(p,near(x,z,1)),height,.1,'older minaret');
  // Base and shaft of the northern pair meet.
  for(const x of [-40.3,48.7])for(const y of [23.5,24.1,24.4,24.8])assert.ok(p.hit([x,y,-90],[0,0,1])?.z<-60,'no gap at '+y);
  assert.ok(p.roof(34.9,81.6)>p.roof(12.9,92.5)+4,'the Green Dome over the silver one');
  close(p.roof(0,-20),13.35,.01,'marble on the hall');
  const [r,green,b]=p.colour([37.9,60,81.6],[0,-1,0]),grey=p.colour([14.9,60,92.5],[0,-1,0]);
  assert.ok(green>1.4*r&&green>1.2*b,'the Green Dome is green');
  assert.ok(Math.max(...grey)<1.3*Math.min(...grey),'and its neighbour silver');
  // On a slope both keep their height over the roof: they share its ground.
  const whole=landmarkGeometry({...p.site,bearing:0},0,detail),at=whole.attributes.position;
  for(let i=0;i<at.count;i++)if(at.getY(i)>17&&(Math.hypot(at.getX(i)-34.9,at.getZ(i)-81.6)<8||Math.hypot(at.getX(i)-12.9,at.getZ(i)-92.5)<5.2)) {
    const seat=whole.userData.footings.find(f=>f.first<=i*3&&i*3<f.end);
    assert.ok(seat?.x===7.5&&seat.z===-38.6,'the domes stand on the roof of the hall');
  }
  whole.dispose();
  for(const [cx,cz,rows] of [[-122,-62,4],[131,-62,4],[4.5,-143,1]])for(let i=0;i<3;i++)for(let j=0;j<rows;j++)
    assert.ok(p.roof(cx+(i-1)*36+1,cz+(j-(rows-1)/2)*40)>20,'one of the 27 sliding domes');
  for(const [x,z] of [[239.5,-160],[-275.5,69.5],[-184,-209],[-86.25,134]])assert.ok(p.roof(x+1,z)>11&&p.roof(x+1,z)<15,'umbrella at '+x+','+z);
  // The cornice follows the wall: none in the air before a recess.
  assert.equal(p.roof(207,-85),undefined,'open sky in the eastern recess');
  facing(p,'masjid-an-nabawi');p.dispose();

  const z=measure('sheikh-zayed-mosque',detail);
  close(top(z,near(-94.8,40.4,1)),85,.1,'main dome');
  close(z.max.y,107,.1,'minarets');
  for(const [x,s] of [[90.6,-38.3],[90.6,121.2],[-43.2,-37.8],[-43.6,120.9]])close(top(z,near(x,s,1)),107,.1,'one of the four');
  for(const [x,s] of [[26.2,121],[26.4,-38.1],[90.4,68],[-43.3,70]])assert.ok(z.roof(x+.6,s)>28,'dome of the arcades');
  // The prayer hall, on the -X side, lies towards the Kaaba.
  const rad=Math.PI/180,dl=(39.8261826-z.site.lon)*rad,f1=z.site.lat*rad,f2=21.4225149*rad;
  const qibla=Math.atan2(Math.sin(dl)*Math.cos(f2),Math.cos(f1)*Math.sin(f2)-Math.sin(f1)*Math.cos(f2)*Math.cos(dl))/rad+360;
  close(z.site.bearing-90,qibla,3,'direction of prayer');
  const drum=z.hit([200,52.8,40.4],[-1,0,0]).x-z.hit([-200,52.8,40.4],[1,0,0]).x;
  close(drum,32.6,1.4,'main dome is 32.6 m wide');
  close(z.roof(24,60),4.6,.2,'open court, above the hill of the survey');
  facing(z,'sheikh-zayed-mosque');z.dispose();

  const k=measure('kingdom-centre',detail);
  close(k.site.bearing,333.75,.5);close(k.max.y,302,.1);close(k.max.x-k.min.x,76.8,.01);close(k.max.z-k.min.z,37.8,1.3);
  assert.equal(k.hit([0,260,100],[0,0,-1]),undefined,'open arch');
  assert.ok(k.hit([0,296,100],[0,0,-1])&&k.hit([0,190,100],[0,0,-1]),'under its bridge and over the offices');
  for(const s of [1,-1])assert.ok(k.face([0,297,s*100],[0,0,-s])<0,'the bridge faces outwards on both sides');
  facing(k,'kingdom-centre');k.dispose();

  const f=measure('al-faisaliah',detail);
  close(f.site.bearing,24.2,.5);close(f.max.y,267);
  const ball=f.points.filter(q=>q.y>186.8&&q.y<211.2&&Math.hypot(q.x,q.z)<12.1);
  assert.ok(ball.length>20,'the golden globe');
  close(Math.max(...ball.map(q=>q.y))-Math.min(...ball.map(q=>q.y)),24,.2,'24 m high');
  assert.ok(f.hit([0,120,100],[0,0,-1]).z<f.hit([0,20,100],[0,0,-1]).z-2,'narrows upwards');
  facing(f,'al-faisaliah');f.dispose();

  // A photograph from the south has the two needles on the sides which face
  // each other: north-west on the office tower, south-east on the hotel.
  for(const [id,height,lon,lat,east,south] of [['emirates-office',354.6,55.283633,25.2176175,-27.1,-15.2],['emirates-hotel',309,55.2823735,25.2175826,26.3,17.1]]) {
    const t=measure(id,detail);
    close(t.site.lon,lon,.000002);close(t.site.lat,lat,.000002);close(t.max.y,height,.01,id);
    const n=t.points.reduce((m,q)=>q.y>m.y?q:m),b=landmarkSites.find(s=>s.id===id).bearing*Math.PI/180;
    close(n.x*Math.cos(b)-n.z*Math.sin(b),.93*east,1.2,id+' needle, east');
    close(n.x*Math.sin(b)+n.z*Math.cos(b),.93*south,1.2,id+' needle, south');
    facing(t,id);t.dispose();
  }

  const d=measure('doha-tower',detail);
  close(d.site.lat,25.317431,.000002);close(d.site.lon,51.528346,.000002);   // OSM way 153463305
  close(d.max.y,238.1,.1);close(d.max.x-d.min.x,45,.6);facing(d,'doha-tower');d.dispose();
  const w=measure('tornado-tower',detail);
  close(w.max.y,195,.7);
  assert.ok(w.hit([100,80,0],[-1,0,0]).x<w.hit([100,190,0],[-1,0,0]).x-5,'waist');
  facing(w,'tornado-tower');w.dispose();
}

// Holy places take no part in the game. Flares and display smoke read the mark
// (holy-places.test.mjs). That no mission or target names them today is what is
// checked here. The Clock Tower is a hotel, marked for where it stands.
const holy=landmarkSites.filter(s=>s.sacred).map(s=>s.id);
assert.deepEqual(holy.sort(),['makkah-clock','masjid-al-haram','masjid-an-nabawi','senso-ji','sheikh-zayed-mosque','zojo-ji']);
const root=new URL('../src/',import.meta.url);
// The map itself draws and names them, in these files and nowhere else.
const own=/^maps[\\/]world[\\/](city-regions|game-chart|game-landmarks|game-landmark-sites)\.js$/;
const texts=readdirSync(root,{recursive:true}).filter(f=>/\.(js|json)$/.test(f)&&!/^i18n[\\/]/.test(f)&&!own.test(f))
  .map(file=>[file,readFileSync(new URL(file.replaceAll('\\','/'),root),'utf8')]);
// One place is allowed: flights over Tokyo begin in the air, 780 m above Minato,
// 2 km from Zōjō-ji. It is where the player starts, not a target.
const start=[35.645,139.733];
const clear=(lat,lon,what)=>{
  if(/^maps[\\/]world[\\/]game-map\.js /.test(what)&&lat===start[0]&&lon===start[1])return;
  for(const s of landmarkSites)if(s.sacred)
    assert.ok(Math.hypot(lat-s.lat,(lon-s.lon)*Math.cos(s.lat*Math.PI/180))*111.2>3,what+' is within 3 km of '+s.id);
};
for(const [file,text] of texts) {
  for(const id of holy)assert.ok(!text.includes(id),file+' names '+id);
  // Nor is anything put there by its coordinates, written as lat and lon in
  // either order or as a pair.
  for(const [all,a,b] of text.matchAll(/(-?\d{1,3}\.\d+)\s*,\s*(?:["']?[a-z]+["']?\s*:\s*)?(?=(-?\d{1,3}\.\d+))/gi)) {
    clear(+a,+b,file+' '+all+b);clear(+b,+a,file+' '+all+b);
  }
}
for(const [id,{lat,lon}] of Object.entries(missions))clear(lat,lon,'photo task '+id);
console.log('PASS landmarks of Arabia: the Kaaba and the mosques, clock tower, towers of Riyadh, Dubai and Doha');
