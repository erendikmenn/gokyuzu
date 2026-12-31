// The monuments of the Arabian peninsula against their published sizes.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';

const top=(m,test)=>Math.max(...m.points.filter(test).map(p=>p.y));
const near=(x,z,r)=>p=>Math.hypot(p.x-x,p.z-z)<r;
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
  close(Math.hypot(hijr.x,hijr.z),15.8,.3,'the wall of the Hijr');
  close(h.roof(-Math.cos(a)*15,-Math.sin(a)*15),1.31,.02,'and its height');
  close(top(h,near(14.7,-163.3,1)),84.4,.9,'an old minaret');
  close(top(h,near(-353.5,-120.3,1)),132.6,1,'a new minaret');
  assert.equal(h.roof(90,0),undefined,'the gallery of the sa’y stays with the city');
  facing(h,'masjid-al-haram');h.dispose();
  lifted('masjid-al-haram',detail,9);

  const c=measure('makkah-clock',detail);
  close(c.max.y,601,3.5,'crescent');
  for(const [x,z,w] of [[0,1,43],[1,0,37]]) {
    const face=c.hit([x*200+z*8,449,z*200+x*8],[-x,0,-z]);
    assert.ok(face,'a dial towards '+x+','+z);
    close(top(c,p=>Math.abs(x?p.x-29.3:p.z-23)<.9&&p.y<470&&p.y>428)-429,41,3,'frame of '+w+' m');
  }
  assert.ok(c.min.y<80,'stands in the podium');
  facing(c,'makkah-clock');c.dispose();

  const p=measure('masjid-an-nabawi',detail);
  for(const [x,z] of [[-187.4,35.5],[-186.3,-159.1],[-26.7,-171.3],[38.1,-170.3],[199.1,-160.5],[199.1,37.4]])close(top(p,near(x,z,1)),103.9,.4,'great minaret');
  for(const [x,z] of [[-40.3,-68.7],[48.7,-68.7],[-34.6,98.5],[45.2,97.4]])close(top(p,near(x,z,1)),70,.2,'older minaret');
  assert.ok(p.roof(34.9,81.6)>p.roof(12.9,92.5)+4,'the Green Dome over the silver one');
  facing(p,'masjid-an-nabawi');p.dispose();

  const z=measure('sheikh-zayed-mosque',detail);
  close(top(z,near(-94.8,40.4,1)),85,.1,'main dome');
  close(z.max.y,107,.1,'minarets');
  assert.ok(z.count(q=>q.y>106.9)>=4,'four of them');
  const drum=z.hit([200,52.8,40.4],[-1,0,0]).x-z.hit([-200,52.8,40.4],[1,0,0]).x;
  close(drum,32.6,1.4,'main dome is 32.6 m wide');
  close(z.roof(24,60),1.2,.2,'open court');
  facing(z,'sheikh-zayed-mosque');z.dispose();

  const k=measure('kingdom-centre',detail);
  close(k.max.y,302,.1);close(k.max.x-k.min.x,76.8,.01);close(k.max.z-k.min.z,37.8,1.3);
  assert.equal(k.hit([0,260,100],[0,0,-1]),undefined,'open arch');
  assert.ok(k.hit([0,296,100],[0,0,-1])&&k.hit([0,190,100],[0,0,-1]),'under its bridge and over the offices');
  facing(k,'kingdom-centre');k.dispose();

  const f=measure('al-faisaliah',detail);
  close(f.max.y,267);
  const ball=f.points.filter(q=>q.y>190&&q.y<211&&Math.hypot(q.x,q.z)<11.5);
  assert.ok(ball.length>20,'the golden globe');
  assert.ok(f.hit([0,120,100],[0,0,-1]).z<f.hit([0,20,100],[0,0,-1]).z-2,'narrows upwards');
  facing(f,'al-faisaliah');f.dispose();

  for(const [id,height,lon] of [['emirates-office',354.6,55.283633],['emirates-hotel',309,55.2823735]]) {
    const t=measure(id,detail);
    close(t.site.lon,lon,.000002);close(t.max.y,height,.01,id);
    close(t.points.reduce((m,q)=>q.y>m.y?q:m).z,28.8,.4,'needle over one corner');
    facing(t,id);t.dispose();
  }
  assert.equal(landmarkSites.find(s=>s.id==='emirates-hotel').bearing,180,'the hotel turns its needle north');

  const d=measure('doha-tower',detail);
  close(d.max.y,238.1,.1);close(d.max.x-d.min.x,45,.6);facing(d,'doha-tower');d.dispose();
  const w=measure('tornado-tower',detail);
  close(w.max.y,195,.7);
  assert.ok(w.hit([100,80,0],[-1,0,0]).x<w.hit([100,190,0],[-1,0,0]).x-5,'waist');
  facing(w,'tornado-tower');w.dispose();
}

// Holy places take no part in the game: they carry the mark which keeps the
// weapons away, and no mission or target names them.
const holy=landmarkSites.filter(s=>s.sacred).map(s=>s.id);
assert.deepEqual(holy.sort(),['makkah-clock','masjid-al-haram','masjid-an-nabawi','sheikh-zayed-mosque']);
const root=new URL('../src/',import.meta.url);
for(const file of readdirSync(root,{recursive:true})) {
  if(!/\.(js|json)$/.test(file)||/^maps[\\/]world[\\/]|^i18n[\\/]/.test(file))continue;
  const text=readFileSync(new URL(file.replaceAll('\\','/'),root),'utf8');
  for(const id of holy)assert.ok(!text.includes(id),file+' names '+id);
}
console.log('PASS landmarks of Arabia: the Kaaba and the mosques, clock tower, towers of Riyadh, Dubai and Doha');
