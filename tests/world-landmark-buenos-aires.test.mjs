import assert from 'node:assert/strict';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkLandmarks } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  obelisco:[67.5,.1],
  'casa-rosada':[37.2,.3,0,9],
  'congreso-argentina':[80,.1,1.5,10],
  'teatro-colon':[39,.7,1,9],
  'palacio-barolo':[100,.1,0,6],
  // 39 m from the water to the needle, the deck 6 m up.
  'puente-de-la-mujer':[40,.2],
  // The mast stands on a building of 120 m.
  kavanagh:[132,.1,0,9],
  bombonera:[55,.2,0,6],
});
for(const detail of [false,true]) {
  const obelisk=measure('obelisco',detail);
  close(obelisk.roof(0,0),67.5,.2,'apex');
  close(obelisk.hit([-20,30,0],[1,0,0]).x,-obelisk.hit([20,30,0],[-1,0,0]).x,.05,'middle of the shaft');
  obelisk.dispose();
  const stadium=measure('bombonera',detail);
  assert.ok(stadium.roof(0,0)<5,'pitch');
  stadium.dispose();
  const bridge=measure('puente-de-la-mujer',detail);
  close(bridge.max.z-bridge.min.z,163.4,.6,'length');
  for(const z of [-60,0,20,60])assert.ok(bridge.roof(1.6,z)>5,'deck at '+z);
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
