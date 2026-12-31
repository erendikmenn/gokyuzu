import assert from 'node:assert/strict';
import { Group } from 'three';
import { close, measure } from './world-landmark-measure.mjs';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

// A face lit from behind looks black in daylight. Seen from above and from
// all sides, level and from an aircraft, the surveyed models must turn
// their front to the viewer.
function facing(m,id) {
  let seen=0,back=0;
  const look=(origin,direction)=>{
    const p=m.face(origin,direction);
    if(p===undefined)return;
    seen++;
    if(p>.02)back++;
  };
  for(let i=0;i<40;i++)for(let j=0;j<40;j++) {
    const x=m.min.x+(m.max.x-m.min.x)*(i+.5)/40,z=m.min.z+(m.max.z-m.min.z)*(j+.5)/40;
    const y=1+(m.max.y-1)*(j+.5)/40;
    look([x,300,z],[0,-1,0]);
    look([x,y,400],[0,0,-1]);
    look([x,y,-400],[0,0,1]);
    look([400,y,z],[-1,0,0]);
    look([-400,y,z],[1,0,0]);
    if((i+j)%2===0)for(let k=0;k<8;k++) {
      const a=(k+.3)*Math.PI/4,u=Math.sin(a),v=Math.cos(a);
      look([x-500*u,289,z-500*v],[u,-.577,v]);
    }
  }
  assert.ok(seen>2000,id+' probes '+seen);
  assert.ok(back/seen<.01,id+' faces turned inside out '+back+'/'+seen);
}

for(const detail of [false,true]) {
  const c=measure('colosseum',detail);
  facing(c,'colosseum');
  close(c.max.y,48.5,.01,'attic');
  close(c.max.x-c.min.x,188,6,'long axis');
  close(-c.min.z,78,.8,'north front');
  assert.ok(c.hit([0,40,-120],[0,0,1]).z<-77,'attic in the north');
  assert.ok(c.hit([0,40,120],[0,0,-1]).z<0,'outer ring lost in the south');
  close(c.hit([0,20,120],[0,0,-1]).z,65,.8,'second ring in the south');
  close(c.roof(30,0),4.4,.01,'partial deck');
  assert.ok(c.roof(-20,1)<4.3,'open cellars');
  assert.ok(c.roof(0,34)>c.roof(0,28),'seats rise from the arena');
  c.dispose();

  const p=measure('pantheon',detail);
  facing(p,'pantheon');
  close(p.max.y,43.9,.01);
  close(p.roof(0,0),30.9,.01,'open oculus');
  close(p.roof(0,4.65),43.9,.1,'rim of the eye');
  close(p.hit([60,16,0],[-1,0,0]).x,27.7,.3,'brick drum');
  assert.ok(p.roof(20,0)>p.roof(23,0),'stepped rings');
  let shafts=0;
  for(const [z,row] of [[-48.2,[2.27,6.81,11.35,15.89]],[-43.6,[6.81,15.89]],[-39,[6.81,15.89]]])
    for(const x of row)for(const s of [-1,1])
      if(p.count(q=>Math.hypot(q.x-s*x,q.z-z)<1.2&&q.y>13.8&&q.y<14)>=3)shafts++;
  assert.equal(shafts,16,'portico columns');
  p.dispose();

  const b=measure('st-peters',detail);
  facing(b,'st-peters');
  close(b.max.y,136.57,.05,'cross');
  close(b.roof(0,0),136.57,.05,'on the dome axis');
  close(b.hit([200,40,20],[-1,0,0]).x,135.4,2.3,'east front');
  close(b.hit([128,20,200],[0,0,-1]).z,57.5,.7,'half of the 115 m front');
  close(b.hit([0,60,200],[0,0,-1]).z,30.3,.7,'base of the drum');
  close(b.roof(90,0),53,.3,'nave ridge');
  for(const s of [-1,1])assert.ok(b.roof(37,s*37)>66,'chapel dome');
  b.dispose();

  const q=measure('st-peters-square',detail);
  facing(q,'st-peters-square');
  close(q.max.y,41,.01,'obelisk');
  close(q.roof(0,107),20.3,.2,'south arm');
  close(q.roof(0,-107),20.3,.2,'north arm');
  assert.equal(q.roof(0,-40),undefined,'open paving');
  for(const z of [-59.6,60]){
    close(q.roof(3.4,z),.5,.01,'fountain basin');
    assert.equal(q.roof(5.2,z),undefined,'basin 30 m around');
  }
  const bases=new Set();
  for(const v of q.points)if(Math.abs(v.y-13.4)<.001) {
    const r=Math.hypot(v.x,Math.abs(v.z)-32.8),a=Math.atan2(v.x,Math.abs(v.z)-32.8);
    for(const [j,R] of [66.9,72.4,78,83.6].entries())
      if(Math.abs(r-R)<1.05)bases.add([Math.sign(v.z),j,Math.floor((a/(75.5*Math.PI/180)+1)*18)].join());
  }
  assert.ok(bases.size>=(detail?288:144),'colonnade files '+bases.size);
  q.dispose();
}
// After dark: warm floodlit stone, black recesses, a few lit openings.
for(const id of ['colosseum','pantheon','st-peters','st-peters-square'])for(const detail of [false,true]) {
  const site=landmarkSites.find(s=>s.id===id);
  const [day,night]=[0,1].map(n=>landmarkGeometry({...site,bearing:0},n,detail));
  const c=night.attributes.color,d=day.attributes.color;
  let lit=0,dark=0,bright=0;
  assert.equal(c.count,d.count,id+' keeps its shape at night');
  for(let i=0;i<c.count;i++) {
    const r=c.getX(i),g=c.getY(i),b=c.getZ(i);
    if(r>.06&&r>=g&&g>=b)lit++;
    if(Math.max(r,g,b)<.03)dark++;
    if(r+g+b>d.getX(i)+d.getY(i)+d.getZ(i)+.05)bright++;
  }
  assert.ok(lit/c.count>.5,id+' floodlit '+lit/c.count);
  assert.ok(id==='st-peters-square'||dark>20,id+' recesses '+dark);
  assert.ok(id==='pantheon'||id==='st-peters-square'||bright>100,id+' lit openings '+bright);
  assert.ok(bright/c.count<.2,id+' not brighter than by day '+bright/c.count);
  day.dispose();night.dispose();
}
// The arms of the square follow the ground as rigid pieces.
{
  const site=landmarkSites.find(s=>s.id==='st-peters-square'),group=new Group(),grid=freeGrid(site);
  let hill=0;
  const layer=gameLandmarks(group,grid,0,(x,z)=>40+(z<-45?hill:0));
  const tick=()=>layer.update({x:0,z:0,altitudeM:95});
  tick();
  const pos=group.getObjectByName('world-landmark-st-peters-square').geometry.attributes.position,flat=pos.array.slice();
  hill=6;for(let i=0;i<=60;i++)tick();
  let raised=0,level=0;
  for(let i=0;i<pos.count;i++) {
    const z=flat[3*i+2],up=pos.getY(i)-flat[3*i+1];
    if(z<-65){close(up,6,.001,'north arm');raised++;}
    if(Math.abs(z)<40||z>65){close(up,0,.001,'obelisk and south arm');level++;}
  }
  assert.ok(raised>500&&level>500);
  layer.dispose();
}
// The basilica and its square stay one ensemble, 321 m between dome and obelisk.
const [dome,obelisk]=['st-peters','st-peters-square'].map(id=>landmarkSites.find(s=>s.id===id));
close((obelisk.lon-dome.lon)*111320*Math.cos(dome.lat*Math.PI/180),322,1.5,'dome to obelisk');
console.log('PASS Colosseum rings, Pantheon porch and oculus, St Peter’s dome, front and colonnade');
