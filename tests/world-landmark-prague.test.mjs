import assert from 'node:assert/strict';
import { charlesRoad } from '../src/maps/world/landmark-prague.js';
import { checkLandmarks } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'st-vitus':[96.6,.1],'charles-bridge':[57,1.5],'tyn-church':[80.4,.1],'prague-town-hall':[69.5,.1],'zizkov-tower':[216,.1],
});

for(const detail of [false,true]) {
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
console.log('PASS Prague: cathedral, bridge arches and towers');
