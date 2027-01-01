import assert from 'node:assert/strict';
import { offset } from '../src/maps/world/bridge-bend.js';
import { Group } from 'three';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'belem-tower':[32.2,.4],
  jeronimos:[50,.1,-2.5,6],
  'praca-do-comercio':[38.8,.1,0,9],
  'lisbon-cathedral':[31.8,.6,4,14],
  'santa-justa':[45,.1],
  'cristo-rei':[110,.1,0,6],
  // Lamps on the 190.47 m towers.
  'abril-bridge':[194.5,.1,0,0,700],
});
checkRoofs('belem-tower',[[0,0,28.9],[0,28,7.4]]);
checkRoofs('jeronimos',[[-63.5,-41.2,30],[-98.2,-40.8,30.4],[-43.8,-51.8,50],[20,-41.7,16.6],[156.3,-41,17.6],[-66.6,5,.2]]);
checkRoofs('praca-do-comercio',[[-107,-20,19.6],[100.8,-20,19.6],[-103.6,-87.8,26.8],[34.2,75.6,19.6]]);
checkRoofs('lisbon-cathedral',[[-3.3,28,23.4],[-12.9,53.2,30],[6.3,53.2,30],[-3.3,1,26.6]]);
checkRoofs('santa-justa',[[2.6,0,39.5],[0,30,32]]);

for(const detail of [false,true]) {
  // A street runs through the arch.
  const square=measure('praca-do-comercio',detail);
  assert.equal(square.hit([-3.5,2,60],[0,0,1]),undefined,'open arch');
  assert.ok(square.hit([-13,2,60],[0,0,1]),'pier of the arch');
  square.dispose();

  // Four open portals below the statue, its arms 28 m from hand to hand.
  const christ=measure('cristo-rei',detail);
  for(const [x,z] of [[0,1],[1,0]])assert.equal(christ.hit([-40*x,40,-40*z],[x,0,z]),undefined,'open portal');
  close(christ.max.x-christ.min.x,28,.1,'arms');
  christ.dispose();

  const site=landmarkSites.find(s=>s.id==='abril-bridge'),bridge=measure('abril-bridge',detail);
  // Ships have 70 m below the truss. The road is 10.7 m above its lower edge.
  for(const z of [-400,-200,0,200,400])assert.equal(bridge.hit([-60,70,z],[1,0,0]),undefined,'clear at '+z);
  close(bridge.roof(0,0),85.7,.6,'road in mid-river');
  for(const z of [-980,980])close(bridge.roof(1,z),71.8,.6,'road at the river piers '+z);
  for(const z of [1500,1850])assert.ok(bridge.roof(offset(site.bend,z),z)>40,'bent viaduct at '+z);
  for(const s of [-1,1])assert.ok(bridge.count(p=>Math.abs(p.y-190.47)<.1&&Math.abs(p.z-s*506.44)<4)>0,'tower '+s);
  bridge.dispose();
}
{
  // The model carries road and railway, the map draws no second bridge
  // below it. A way beside the bend stays.
  const site=landmarkSites.find(s=>s.id==='abril-bridge'),job={x:7774,y:6279};
  const span=40030228.88/16384/Math.cosh(Math.PI*(1-(job.y+.5)/8192)),a=site.bearing*Math.PI/180;
  const x=((180+site.lon)*16384/360-job.x-.5)*span,z=(8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI)-job.y-.5)*span;
  const at=(d,u=0)=>{const w=offset(site.bend,d)+u;return {x:x-d*Math.sin(a)+w*Math.cos(a),z:z+d*Math.cos(a)+w*Math.sin(a)};};
  const way=(u,...d)=>({kind:'road',level:4,width:10,points:d.map(d=>at(d,u)),length:Math.abs(d.at(-1)-d[0]),start:{},end:{}});
  assert.equal(unclaimed([way(5,-1100,-500,0,500,1100)],job,span).length,0,'road over the river');
  assert.equal(unclaimed([way(-5,1200,1422.5,1571.5,1710.5,1980.5,2060)],job,span).length,0,'road on the bent viaduct');
  assert.equal(unclaimed([way(60,1422.5,1571.5,1710.5,1980.5)],job,span).length,1,'another road');
  assert.deepEqual([0,1189,1346.5,3000].map(d=>offset(site.bend,d)),[0,0,-3,-281.8]);
}
// The blocks round the square and its lamps follow the slope to the river.
for(const [id,count] of [['praca-do-comercio',23],['lisbon-cathedral',1]]) {
  const site=landmarkSites.find(s=>s.id===id),group=new Group();
  const layer=gameLandmarks(group,freeGrid(site),0,(x,z)=>100-.05*z);
  for(let i=0;i<70;i++)layer.update({x:0,z:0,altitudeM:150});
  const {geometry:g}=group.getObjectByName('world-landmark-'+id),f=g.userData.footings;
  assert.equal(f.length,count,id+' footings');
  const flat=landmarkGeometry(site,0,true).attributes.position,p=g.attributes.position;
  for(const b of f)close(p.getY(b.first/3)-flat.getY(b.first/3),-.05*b.z,.05,id+' footing');
  layer.dispose();
}
console.log('PASS Lisbon: tower, monastery, square, cathedral, lift, statue and bridge');
