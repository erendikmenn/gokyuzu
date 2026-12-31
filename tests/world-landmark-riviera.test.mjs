import assert from 'node:assert/strict';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkLandmarks, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

const seat=id=>{const s=landmarkSites.find(s=>s.id===id);return [s.sinkM??0,s.skirtM??0];};
checkLandmarks({
  'notre-dame-de-la-garde':[64.7,.1,...seat('notre-dame-de-la-garde')],
  'la-major':[70,.1,...seat('la-major')],
  'chateau-dif':[24.2,.1,...seat('chateau-dif')],
  velodrome:[60,.3,...seat('velodrome')],
  negresco:[36.4,.1,...seat('negresco')],
  'carlton-cannes':[41,.1,...seat('carlton-cannes')],
});
checkRoofs('notre-dame-de-la-garde',[[0,3.4,19.6],[0,-16.6,41.5],[7,8,13.1]]);
checkRoofs('la-major',[[0,-33.8,39.6],[19.7,0,50],[-19.7,0,50],[0,19.2,50],[10.9,-66.4,59.5],[-10.9,-66.4,59.5]]);
checkRoofs('chateau-dif',[[-7,0,13.4],[-9.5,13.5,20.8],[16.5,-18.7,15.5],[2,0,.2]]);
checkRoofs('negresco',[[-30,20,26],[20,-20,26]]);
checkRoofs('carlton-cannes',[[36,0,29],[-20,0,29],[0,-48,29],[20,70,25.6]]);
// The garden court of the Carlton is open.
checkWalls('carlton-cannes',[[[10,10,0],[1,0,0],'x',27.5]]);

for(const detail of [false,true]) {
  const garde=measure('notre-dame-de-la-garde',detail);
  assert.ok(garde.count(p=>p.y>54&&Math.hypot(p.x,p.z-21.6)>3)===0,'the statue stands on the tower');
  garde.dispose();

  // Open sky above the pitch. The roof is high over the stands and low
  // where they meet, and covers every seat.
  const ground=measure('velodrome',detail);
  close(ground.roof(5,3)+seat('velodrome')[0],1.1,.1,'pitch');
  const side=ground.roof(0,97),corner=Math.max(ground.roof(62,75),ground.roof(-62,75));
  assert.ok(side>50&&corner<side-8,'waves of the roof '+side+' '+corner);
  for(let i=0;i<48;i++) {
    const a=i*Math.PI/24,x=100*Math.sin(a),z=102*Math.cos(a),roof=ground.roof(x,z);
    const seats=ground.hit([x,1.5,z],[0,1,0]);
    assert.ok(!seats||seats.y<roof+.01,'stand under the roof at '+i);
  }
  ground.dispose();
}
console.log('PASS Riviera: churches, castle, stadium and hotels');
