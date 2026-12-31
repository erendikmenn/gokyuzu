// Berlin, Amsterdam, Brussels and Prague: published heights, open passages,
// the surveyed axes and the lighting, in both levels of detail.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { atoms } from '../src/maps/world/landmark-brussels.js';
import { charlesRoad } from '../src/maps/world/landmark-prague.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

// Height of the highest point above the ground, and the tolerance.
const tops={
  brandenburg:[26,1.5],reichstag:[51.6,2],'berlin-tv-tower':[368,.1],'berliner-dom':[98,.1],'victory-column':[67,.6],
  rijksmuseum:[55.4,1],'dam-palace':[57,.1],westerkerk:[87,.1],'amsterdam-centraal':[48.9,1],
  atomium:[104,.1],'brussels-town-hall':[96,.2],cinquantenaire:[45,2],koekelberg:[92,.1],'justice-palace':[109,.1],
  'st-vitus':[96.6,.1],'charles-bridge':[57,1.5],'tyn-church':[80.4,.1],'prague-town-hall':[69.5,.1],'zizkov-tower':[216,.1],
};
const ids=Object.keys(tops);
for(const id of ids)for(const detail of [false,true]) {
  const m=measure(id,detail),triangles=(m.points.length&&landmarkGeometry(m.site,0,detail).index.count/3);
  close(m.max.y,...tops[id],id+' top');
  assert.ok(triangles<(detail?12000:2400),id+(detail?' near ':' far ')+triangles+' triangles');
  assert.ok(m.min.y<-2,id+' skirt below the ground');
  facing(m,id);
  m.dispose();
}

for(const detail of [false,true]) {
  const gate=measure('brandenburg',detail);
  // Five passages through the gate, the widest in the middle.
  for(const x of [0,6.45,-6.45,12,-12])assert.equal(gate.hit([x,5,60],[0,0,-1]),undefined,'passage '+x);
  assert.ok(gate.hit([3.69,5,60],[0,0,-1])?.z>4.5,'column');
  gate.dispose();

  const bundestag=measure('reichstag',detail);
  close(bundestag.roof(0,0),48.3,.4,'dome');
  assert.ok((bundestag.roof(0,30)??0)<27,'court beside the plenary hall');
  bundestag.dispose();

  const tv=measure('berlin-tv-tower',detail);
  close(tv.hit([200,212,0],[-1,0,0]).x,16,.8,'sphere of 32 m');
  close(tv.hit([200,150,0],[-1,0,0]).x,5.7,.6,'shaft');
  tv.dispose();

  const rijks=measure('rijksmuseum',detail);
  assert.ok(rijks.roof(15.5,-52.1)>50&&rijks.roof(-15.5,-52.1)>50,'twin towers');
  rijks.dispose();

  const wester=measure('westerkerk',detail);
  assert.ok(wester.count(p=>p.y>80&&Math.hypot(p.x+30.5,p.z)>2)===0,'tower at the west end');
  wester.dispose();

  const centraal=measure('amsterdam-centraal',detail);
  assert.ok(centraal.roof(0,37)>20,'hall over the tracks');
  centraal.dispose();

  // Three passages below the quadriga, open to the avenue.
  const arcade=measure('cinquantenaire',detail);
  for(const z of [-12.6,0,12.6])assert.equal(arcade.hit([100,6,z],[-1,0,0]),undefined,'passage '+z);
  assert.ok(arcade.hit([100,6,6.3],[-1,0,0])?.x>5,'pier');
  arcade.dispose();

  const vitus=measure('st-vitus',detail);
  assert.ok(vitus.count(p=>Math.abs(p.y-82)<1.2&&Math.abs(Math.abs(p.x)-10.6)<.3)>0,'western spires');
  assert.ok(vitus.count(p=>p.y>90&&Math.hypot(p.x-16.9,p.z-16.8)>1.5)===0,'great tower south of the crossing');
  vitus.dispose();

  // Boats pass under the arches, people walk under the Old Town tower.
  const bridge=measure('charles-bridge',detail);
  for(let k=1;k<15;k++) {
    const z=-238+(k+.5)*29.4,[x,y]=charlesRoad(z);
    assert.equal(bridge.hit([x-60,1.5,z],[1,0,0]),undefined,'arch '+k);
    close(bridge.roof(x+1.3,z),y,.3,'deck '+k);
  }
  const [x,y]=charlesRoad(-247);
  assert.equal(bridge.hit([x,y+2.5,-262],[0,0,1])?.z>-240||bridge.hit([x,y+2.5,-262],[0,0,1])===undefined,true,'gate of the tower');
  bridge.dispose();

  const tyn=measure('tyn-church',detail);
  for(const s of [-1,1])assert.ok(tyn.count(p=>p.y>76&&Math.abs(p.x-s*10.1)<1)>0,'twin spires');
  tyn.dispose();

  const city=measure('zizkov-tower',detail);
  close(city.roof(6.5,-2.3),134.8,.3,'tube');
  city.dispose();
}

// Nine spheres of 18 m, centres 47 m apart along the edges of a cube.
const balls=atoms();
assert.equal(balls.length,9);
close(Math.max(...balls.map(c=>c[1]))+9,102,.01,'Atomium');
let edges=0;
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)if(Math.abs(Math.hypot(...balls[i].map((v,k)=>v-balls[j][k]))-47)<.05)edges++;
assert.equal(edges,12);
for(let i=0;i<8;i++)close(Math.hypot(...balls[i].map((v,k)=>v-balls[8][k])),47*Math.sqrt(3)/2,.05,'middle sphere');

// Same shape at night, stone in warm light, windows lit, nothing glaring.
for(const id of ids)for(const detail of [false,true]) {
  const site=landmarkSites.find(s=>s.id===id);
  const [day,night]=[0,1].map(n=>landmarkGeometry({...site,bearing:0},n,detail));
  const c=night.attributes.color,d=day.attributes.color;
  let lit=0,bright=0;
  // Towers and the Atomium carry extra lamps at night.
  if(!['berlin-tv-tower','zizkov-tower','atomium'].includes(id))assert.equal(c.count,d.count,id+' keeps its shape at night');
  const n=Math.min(c.count,d.count);
  for(let i=0;i<c.count;i++)if(Math.max(c.getX(i),c.getY(i),c.getZ(i))>.05)lit++;
  for(let i=0;i<n;i++)if(c.getX(i)+c.getY(i)+c.getZ(i)>d.getX(i)+d.getY(i)+d.getZ(i)+.05)bright++;
  assert.ok(lit/c.count>.4,id+' lit '+lit/c.count);
  if(c.count===d.count)assert.ok(bright/n<.3,id+' not brighter than by day '+bright/n);
  day.dispose();night.dispose();
}
console.log('PASS Berlin, Amsterdam, Brussels and Prague: 19 landmarks');
