import assert from 'node:assert/strict';
import { close, facing, measure } from './world-landmark-measure.mjs';

const top=(m,test)=>Math.max(...m.points.filter(test).map(p=>p.y));
for(const detail of [false,true]) {
  // Terra, Mezzo with its tunnel, and Fuori, from north to south.
  const f=measure('faraglioni',detail);
  close(f.site.lat,40.5408336,.000002);
  const rock=(z0,z1)=>top(f,p=>p.z>z0&&p.z<z1);
  close(rock(-245,-130),111,.5,'Terra');
  close(rock(-30,45),81,.5,'Mezzo');
  close(rock(48,118),104,.5,'Fuori');
  assert.ok(f.min.y<-2,'the rocks stand in the sea, not on it');
  // Boats pass under the middle one from east to west, not beside the mouth.
  assert.equal(f.hit([-80,6,0],[1,0,0]),undefined,'open tunnel');
  assert.ok(f.hit([-80,6,12],[1,0,0])&&f.hit([-80,40,0],[1,0,0]),'rock around it');
  assert.ok(f.roof(-5,-32)>3&&f.roof(5,-36)===undefined,'the northern spur of Mezzo lies west of its axis');
  assert.equal(f.empty(),0,'triangles without area');
  // Every heading meets a cliff of Fuori within a few metres of the next corner, also on its long eastern headland.
  const shore=f.points.filter(p=>p.z>46&&p.y>-.1&&p.y<4).map(p=>[p.x-8,p.z-94]).sort((p,q)=>Math.atan2(...p)-Math.atan2(...q));
  const wide=Math.max(...shore.map((p,i)=>i?Math.hypot(p[0]-shore[i-1][0],p[1]-shore[i-1][1]):0));
  assert.ok(wide<(detail?17:27),'one slab of rock '+wide.toFixed(1)+' m wide');
  facing(f,'faraglioni');
  f.dispose();

  // 87 m long over the apse, dome 75 m, gable spire 45 m.
  const c=measure('como-cathedral',detail);
  close(c.site.lon,9.0839031,.000002);
  close(c.site.lat,45.811877,.000002);
  close(c.site.bearing,55,.01,'the front looks south-west over the square');
  close(c.max.y,75,.2,'cross of the dome');
  close(top(c,p=>Math.abs(p.x+1)<1.5&&p.z>57),45,.3,'spire over the front');
  close(c.max.z-c.min.z,88.6,2,'front to choir');
  close(c.max.x-c.min.x,61.5,3,'across the side apses');
  close(c.roof(-1,35),34,.3,'ridge of the nave');
  assert.ok(c.roof(-17,35)<22&&c.roof(15,35)<22,'low aisles');
  // Three equal apses, and nothing between them.
  for(const [x,z] of [[0,-24.4],[-31,.1],[28.7,.6]])assert.ok(c.roof(x,z)>20,'apse');
  assert.ok(c.roof(-28,-22)===undefined&&c.roof(28,-22)===undefined,'open corners');
  facing(c,'como-cathedral');
  c.dispose();
}
console.log('PASS landmarks of Capri and Como: rocks, cathedral');
