import assert from 'node:assert/strict';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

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
  'palacio-nacional-mexico':[40.7,.1,0,9],
  chapultepec:[34.5,.1,0,18],
});
checkRoofs('mexico-cathedral',[[-31,-30,14.8],[-6.6,30,30.9],[-45,-60,14],[-61.6,-60,26.6],[30,40,11.4]]);
checkRoofs('bellas-artes',[[.6,-20.6,52,1.1],[-1,35,37.4],[25,20,20.8]]);
checkRoofs('palacio-nacional-mexico',[[40,-91,18.4],[-5.7,-60,.7,3.6],[0,20,.7],[-90,0,16.8]]);

for(const detail of [false,true]) {
  // Open arches 26 m high on all four sides. Only the lift stands inside.
  const arch=measure('monumento-revolucion',detail);
  for(const u of [-6,6])for(const [o,d] of [[[u,14,-40],[0,0,1]],[[-40,14,u],[1,0,0]]])assert.equal(arch.hit(o,d),undefined,'open arch from '+o);
  assert.ok(arch.hit([13,14,-40],[0,0,1]),'pier');
  assert.ok(arch.hit([6,27,-40],[0,0,1]),'wall above the arch');
  arch.dispose();

  // Waist at 13 m, widest at 24 m.
  const museum=measure('soumaya',detail),width=y=>museum.hit([-80,y,3],[1,0,0]).x-museum.hit([80,y,3],[-1,0,0]).x;
  assert.ok(-width(13.5)<50&&-width(25)>58,'waist '+[width(13.5),width(25)]);
  museum.dispose();

  const stadium=measure('azteca',detail);
  assert.ok(stadium.roof(20,20)<6,'pitch in the open');
  close(stadium.max.z-stadium.min.z,262.6,1.5,'length');
  stadium.dispose();
}
console.log('PASS Mexico City: cathedral, palaces, monuments, towers, museum, stadium and basilicas');
