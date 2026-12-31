import assert from 'node:assert/strict';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { chainRoad } from '../src/maps/world/landmark-budapest.js';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'hungarian-parliament':[96,.1,10,18],
  'buda-castle':[62,.1,0,36],
  'chain-bridge':[36.2,.1],
  'st-stephens-basilica':[96,.1,0,6],
  'matthias-church':[80,.1],
});

// Main roofs, the same in both levels of detail.
checkRoofs('hungarian-parliament',[[-123.7,-25.8,31.9],[103.1,-6.5,34],[-41.2,-6.5,26.2],[63,16,32],[-63,16,32],[0,62,31.3],[-30,55,27.7]]);
checkRoofs('buda-castle',[[24.6,18.5,28.2],[-147.7,0,33.6],[49.2,-27.7,26]]);
checkRoofs('st-stephens-basilica',[[4.6,28.3,36.5],[-27.7,-14.2,33.2],[23.1,-28.3,64.2],[0,51.2,20.4]]);
checkRoofs('matthias-church',[[-9.7,-6.5,21],[3.2,-19.4,27.8],[0,6.5,31]]);

for(const detail of [false,true]) {
  // Ships pass below the deck, cars through the gates of the two towers.
  const bridge=measure('chain-bridge',detail);
  for(const z of [-170,-130,-80,-40,0,40,80,130,170]) {
    const y=chainRoad(z);
    assert.equal(bridge.hit([-60,2,z],[1,0,0]),undefined,'open water at '+z);
    close(bridge.roof(1.5,z),y,.4,'deck at '+z);
  }
  for(const s of [-1,1])
    assert.equal(bridge.hit([0,chainRoad(s*101)+2.5,s*85],[0,0,s])?.z===undefined||Math.abs(bridge.hit([0,chainRoad(s*101)+2.5,s*85],[0,0,s]).z)>150,true,'gate of the tower '+s);
  bridge.dispose();
}
{
  // The model carries the road over the river, the map draws no second one.
  const site=landmarkSites.find(s=>s.id==='chain-bridge'),fx=(180+site.lon)*16384/360,fy=8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI);
  const job={x:Math.floor(fx),y:Math.floor(fy)},span=40030228.88/16384/Math.cosh(Math.PI*(1-(job.y+.5)/8192)),a=site.bearing*Math.PI/180;
  const at=d=>({x:(fx-job.x-.5)*span-d*Math.sin(a),z:(fy-job.y-.5)*span+d*Math.cos(a)});
  assert.equal(unclaimed([{kind:'secondary',level:1,width:8,points:[-187,-100,0,100,187].map(at),length:374,start:{},end:{}}],job,span).length,0,'one bridge');
}
console.log('PASS Budapest: parliament, castle, bridge and churches');
