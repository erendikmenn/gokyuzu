import assert from 'node:assert/strict';
import { close, facing, measure } from './world-landmark-measure.mjs';

const top=(m,test)=>Math.max(...m.points.filter(test).map(p=>p.y));
for(const detail of [false,true]) {
  // Terra, Mezzo with its tunnel, and Fuori, from north to south.
  const f=measure('faraglioni',detail);
  close(f.site.lat,40.5408336,.000002);
  close(f.max.y,111,1.5,'Terra');
  const heights=[f.max.y];
  assert.ok(f.points.some(p=>Math.abs(p.y-104)<1.5),'Fuori');
  assert.ok(f.points.some(p=>Math.abs(p.y-81)<1.5),'Mezzo');
  assert.ok(heights.length&&f.min.y<-2,'the rocks stand in the sea, not on it');
  facing(f,'faraglioni');
  f.dispose();

  // 87 m long over the apse, dome 75 m, gable spire 45 m.
  const c=measure('como-cathedral',detail);
  close(c.site.lon,9.0839031,.000002);
  close(c.site.lat,45.811877,.000002);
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
