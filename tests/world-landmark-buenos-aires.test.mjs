import assert from 'node:assert/strict';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';
import { checkStanding } from './world-landmark-standing.mjs';

checkStanding('obelisco','casa-rosada','congreso-argentina','teatro-colon','palacio-barolo','puente-de-la-mujer','kavanagh','bombonera');
checkLandmarks({
  obelisco:[67.5,.1],
  'casa-rosada':[37.2,.3,-1,9],
  'congreso-argentina':[80,.1,1.5,10],
  'teatro-colon':[39,.7,1,9],
  'palacio-barolo':[100,.1,0,6],
  // 39 m from the water to the needle, the deck 6 m up.
  'puente-de-la-mujer':[40,.2],
  // The mast stands on a building of 120 m.
  kavanagh:[132,.1,0,9],
  bombonera:[55,.2,-2,6],
});
// The steps of the tower, the stage and the front of the opera house, the two
// sides and the open courts of the palace.
checkRoofs('kavanagh',[[-14,-12,70],[-24,-14,56],[0,-10,120],[14,10,63],[17,16,49]]);
checkRoofs('teatro-colon',[[-13,26,35.1],[-13,-30,21.7],[13,-30,22.3],[-25,40,27.2]]);
checkRoofs('casa-rosada',[[-40,-12,.6],[-12,-35,26.4],[12,4,.8],[40,0,24.5],[-40,30,20.4]]);
for(const detail of [false,true]) {
  const obelisk=measure('obelisco',detail);
  close(obelisk.roof(0,0),67.5,.2,'apex');
  // One door, in the west.
  assert.ok(obelisk.colour([-20,2.4,0],[1,0,0])[0]<.1&&obelisk.colour([20,2.4,0],[-1,0,0])[0]>.3,'door in the west');
  close(obelisk.hit([-20,30,0],[1,0,0]).x,-obelisk.hit([20,30,0],[-1,0,0]).x,.05,'middle of the shaft');
  obelisk.dispose();
  const stadium=measure('bombonera',detail);
  assert.ok(stadium.roof(0,0)<5,'pitch');
  // Blue, yellow and blue seats in whole rings, one tier above the other.
  for(const [x,z] of [[-60,18],[2,37],[80,10]]) {
    const tone=k=>{const [u,v]=[x<0?[-51,12]:x>50?[59,-2]:[2,18.6],x<0?[-88,27]:x>50?[92,10]:[2,57]].reduce((a,b)=>a.map((q,i)=>q+(b[i]-q)*k));const [r,,b]=stadium.colour([u,90,v],[0,-1,0]);return r>b?'yellow':'blue';};
    assert.deepEqual([.18,.47,.78].map(tone),['blue','yellow','blue'],'seats near '+x+','+z);
  }
  stadium.dispose();
  const bridge=measure('puente-de-la-mujer',detail);
  close(bridge.max.z-bridge.min.z,163.4,.6,'length');
  for(const z of [-60,0,20,60])assert.ok(bridge.roof(1.6,z)>5,'deck at '+z);
  // The needle stands on the north edge, beside a free walkway.
  for(const x of [-2.6,0,2])assert.ok(bridge.roof(x,28)<7,'walkway at '+x);
  assert.ok(bridge.roof(4.6,27)>9,'foot of the needle');
  bridge.dispose();
}
{
  // The model replaces the foot bridge of the map over the whole dock.
  const site=landmarkSites.find(s=>s.id==='puente-de-la-mujer'),x0=(180+site.lon)*16384/360,y0=8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI);
  const job={x:Math.floor(x0),y:Math.floor(y0)},span=40030228.88/16384*Math.cos(site.lat*Math.PI/180),a=site.bearing*Math.PI/180;
  const at=(d,u)=>({x:(x0-job.x-.5)*span-d*Math.sin(a)+u*Math.cos(a),z:(y0-job.y-.5)*span+d*Math.cos(a)+u*Math.sin(a)});
  const way=u=>({kind:'path',level:1,width:4,points:[-80,-40,0,40,80].map(d=>at(d,u)),length:160,start:{},end:{}});
  assert.equal(unclaimed([way(0)],job,span).length,0,'foot bridge');
  assert.equal(unclaimed([way(70)],job,span).length,1,'another bridge');
}
console.log('PASS Buenos Aires: obelisk, palaces, theatre, tower, bridge and stadium');
