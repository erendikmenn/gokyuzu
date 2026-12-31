import assert from 'node:assert/strict';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { charlesRoad } from '../src/maps/world/landmark-prague.js';
import { checkLandmarks, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'st-vitus':[96.6,.1],'charles-bridge':[63,1.5],'tyn-church':[80.4,.1],'prague-town-hall':[69.5,.1],'zizkov-tower':[216,.1],
});

checkRoofs('st-vitus',[[0,30,52.6],[0,56,52.6],[0,-20,52.6],[-15,20,16],[20,0,51.6]]);
checkRoofs('tyn-church',[[0,-10,47.6],[0,10,47.6]]);
checkRoofs('prague-town-hall',[[-4.9,7.3,20.2],[-4.3,24.2,20.6],[-3.8,39.4,23]]);
checkRoofs('zizkov-tower',[[5,8,112]]);
checkWalls('tyn-church',[[[60,14,5],[-1,0,0],'x',14.3],[[-60,14,5],[1,0,0],'x',-14.3],[[60,26,5],[-1,0,0],'x',5.9]]);
// Choir roof and chevet meet without a slit.
checkWalls('st-vitus',[[[40,42,-46.8],[-1,0,0],'x',4.8],[[-40,42,-46.8],[1,0,0],'x',-4.8]]);

for(const detail of [false,true]) {
  const vitus=measure('st-vitus',detail);
  assert.ok(vitus.count(p=>Math.abs(p.y-82)<1.2&&Math.abs(Math.abs(p.x)-10.6)<.3)>0,'western spires');
  // The ground falls 5.7 m below the centre on the side of the Stag Moat.
  assert.equal(vitus.count(p=>p.y<0&&p.y>-7.9),0,'skirts reach the slope');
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
  // The cabins have a floor for those who fly below them.
  for(const [x,z] of [[2,6],[0,0],[0,11.5],[-7,-5]]) {
    close(city.hit([x,45,z],[0,1,0])?.y??0,61,.1,'floor of the lowest cabin');
    assert.ok(city.face([x,45,z],[0,1,0])<0,'floor faces down');
  }
  city.dispose();
}
{
  // The model carries the way over the river, the map draws no second one.
  const site=landmarkSites.find(s=>s.id==='charles-bridge'),job={x:8847,y:5550};
  const span=40030228.88/16384/Math.cosh(Math.PI*(1-(job.y+.5)/8192)),a=site.bearing*Math.PI/180;
  const x=((180+site.lon)*16384/360-job.x-.5)*span,z=(8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI)-job.y-.5)*span;
  const at=d=>({x:x-d*Math.sin(a),z:z+d*Math.cos(a)});
  assert.equal(unclaimed([{kind:'walk',level:1,width:5,points:[-242,-156,30,74,228].map(at),length:470,start:{},end:{}}],job,span).length,0,'one bridge');
}
console.log('PASS Prague: cathedral, bridge arches and towers');
