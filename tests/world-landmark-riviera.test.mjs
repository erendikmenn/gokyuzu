import assert from 'node:assert/strict';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkLandmarks, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'notre-dame-de-la-garde':[64.7,.1,-4,18],
  'la-major':[70,.1,0,8],
  'chateau-dif':[24.2,.1,0,9],
  velodrome:[60,.3,-4.5,8],
  negresco:[37.9,.1,1.5,8],
  'carlton-cannes':[41,.1,1.5,8],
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
  close(ground.roof(5,3),5.6,.1,'pitch above the relief');
  const side=ground.roof(0,97),corner=Math.max(ground.roof(62,75),ground.roof(-62,75));
  assert.ok(side>50&&corner<side-8,'waves of the roof '+side+' '+corner);
  for(let i=0;i<48;i++) {
    // Just inside the rim of the stands, a rounded rectangle of 94 by 106 m.
    const a=(i+.5)*Math.PI/24,rim=(r,v)=>r*.995*Math.sign(v)*Math.abs(v)**(2/2.4);
    const x=rim(94,Math.sin(a)),z=rim(106,Math.cos(a)),roof=ground.roof(x,z);
    const below=ground.hit([x,roof-1,z],[0,-1,0]);          // past the ribs
    assert.ok(below&&roof-below.y>1.5,'stand under the roof at '+i+': '+(roof-below?.y));
  }
  ground.dispose();
}
console.log('PASS Riviera: churches, castle, stadium and hotels');
