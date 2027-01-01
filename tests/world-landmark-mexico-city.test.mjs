import assert from 'node:assert/strict';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';
import { checkStanding } from './world-landmark-standing.mjs';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

checkLandmarks({
  'mexico-cathedral':[67,.1,1.5,9],
  'bellas-artes':[53,.1,0,8],
  // A column of 36 m on its pedestal and a figure of 6.7 m.
  'angel-independencia':[47.1,.1],
  'torre-latinoamericana':[182,.1,0,8],
  'monumento-revolucion':[67,.1],
  soumaya:[46,.1,0,7],
  azteca:[38.4,.2,-3,11],
  // The roof ends at 42 m, the cross at 47 m.
  'basilica-guadalupe':[47,.1,0,8],
  'basilica-vieja':[52.2,.1,0,8],
  'palacio-nacional-mexico':[40.7,.1,-1,9],
  chapultepec:[34.5,.1,0,18],
});
checkRoofs('mexico-cathedral',[[-31,-30,14.8],[-6.6,30,30.9],[-45,-60,14],[-61.6,-60,26.6],[30,40,11.4]]);
checkRoofs('bellas-artes',[[.6,-20.6,52,1.1],[-1,35,37.4],[25,20,20.8]]);
checkRoofs('palacio-nacional-mexico',[[40,-91,18.4],[-5.7,-60,.7,3.6],[0,20,.7],[-90,0,16.8],
  // The south-eastern quarter with its cloister and the range in the garden.
  [90,70,12.4],[43,90,12.4],[64.5,59.5,.7],[16,30,6],[-75,83,14.4]]);
// The shaft ends at 134 m, the viewing floors at 145 m, the mast does the rest.
checkRoofs('torre-latinoamericana',[[11.2,0,134.2],[8.5,0,145.2,.8],[2.9,2.9,153]]);
checkStanding('mexico-cathedral','bellas-artes','angel-independencia','torre-latinoamericana','monumento-revolucion','soumaya','azteca','basilica-guadalupe','basilica-vieja','palacio-nacional-mexico','chapultepec');

for(const detail of [false,true]) {
  // Open arches 26 m high on all four sides. Only the lift stands inside.
  const arch=measure('monumento-revolucion',detail);
  for(const u of [-6,6])for(const [o,d] of [[[u,14,-40],[0,0,1]],[[-40,14,u],[1,0,0]]])assert.equal(arch.hit(o,d),undefined,'open arch from '+o);
  assert.ok(arch.hit([13,14,-40],[0,0,1]),'pier');
  assert.ok(arch.hit([6,27,-40],[0,0,1]),'wall above the arch');
  arch.dispose();

  // Waist at 15 m, widest at the edge of the roof.
  const museum=measure('soumaya',detail),width=y=>museum.hit([-80,y,3],[1,0,0]).x-museum.hit([80,y,3],[-1,0,0]).x;
  assert.ok(-width(15)<50&&-width(44)>58,'waist '+[width(15),width(44)]);
  // The stairs lead up to the door in the southern corner, none to the others.
  assert.ok(museum.roof(37.5,26.5)>-1,'stairs');
  assert.ok((museum.roof(8,-35)??-9)<-3,'no stairs in the north');
  museum.dispose();

  // Front to the south-east, the peak of the tent over the altar at the back.
  const tent=measure('basilica-guadalupe',detail),site=landmarkSites.find(s=>s.id==='basilica-guadalupe');
  assert.ok(Math.abs(site.bearing-108)<4,'bearing of the basilica');
  assert.ok(tent.roof(0,24)>40&&tent.roof(0,-24)<22,'sweep of the roof '+[tent.roof(0,24),tent.roof(0,-24)]);
  tent.dispose();

  const stadium=measure('azteca',detail);
  assert.ok(stadium.roof(20,20)<6,'pitch in the open');
  close(stadium.max.z-stadium.min.z,262.6,1.5,'length');
  stadium.dispose();
}

// Green at the pole, red at the free end, not from top to bottom.
for(const [id,px,y,z,w] of [['mexico-cathedral',,41,-60,4.8],['palacio-nacional-mexico',0,37,-95,6.4],['chapultepec',0,31,-51,6]]) {
  const g=landmarkGeometry({...landmarkSites.find(s=>s.id===id),bearing:0,sinkM:0,skirtM:0},0,true),{position,color}=g.attributes,green=[],red=[];
  for(let i=0;i<position.count;i++) {
    const r=color.getX(i),v=color.getY(i),h=position.getY(i);
    if(h<y-.4||h>y+4||Math.abs(position.getZ(i)-z)>.6)continue;
    if(v>2*r)green.push(position.getX(i));else if(r>3*v)red.push(position.getX(i));
  }
  const pole=px??Math.min(...green);
  close(Math.min(...green),pole,.01,id+' green at the pole');close(Math.max(...green),pole+w/3,.01,id+' green');
  close(Math.min(...red),pole+w*2/3,.01,id+' red');close(Math.max(...red),pole+w,.01,id+' red at the end');
  g.dispose();
}
console.log('PASS Mexico City: cathedral, palaces, monuments, towers, museum, stadium and basilicas');
