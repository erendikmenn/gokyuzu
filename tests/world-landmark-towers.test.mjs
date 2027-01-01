// Towers from Lisbon to Moscow at their surveyed longitude and latitude.
// A model that is mirrored, turned, moved or short of a tower fails here,
// also where the map archive of world-landmark-osm.test.mjs is missing.
import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

// id: [longitude, latitude] of the OpenStreetMap part, top of the model.
const towers={
  'buda-castle':[],
  'stephansdom':[[16.373053,48.208261,136.4],[16.373439,48.208623,68.3],[16.372727,48.208785,65.6],[16.372577,48.208644,65.6]],
  'karlskirche':[[16.371878,48.198270,72],[16.371516,48.198404,47]],
  'vienna-city-hall':[[16.358249,48.210717,104.3],[16.358258,48.211069,61],[16.358059,48.210390,61]],
  'hungarian-parliament':[[19.045638,47.507092,96],[19.045166,47.506932,66.8],[19.045230,47.507321,66.8]],
  'chain-bridge':[[19.042356,47.498721,36.2],[19.044944,47.499231,36.2]],
  'st-stephens-basilica':[[19.053966,47.500806,96],[19.053584,47.500545,80],[19.053488,47.500980,80]],
  'matthias-church':[[19.034022,47.501839,80],[19.033929,47.501991,38]],
  'palace-of-culture':[[21.006191,52.231762,237]],
  'warsaw-royal-castle':[[21.014158,52.247740,60],[21.014099,52.247355,25],[21.014177,52.248159,25]],
  'christiansborg':[[12.580407,55.676227,106]],
  'our-saviour-copenhagen':[[12.594057,55.672786,90]],
  'rosenborg':[[12.577348,55.685627,47],[12.577356,55.685813,39],[12.577657,55.685672,39]],
  'stockholm-city-hall':[[18.055987,59.327269,106],[18.055886,59.327845,50],[18.054440,59.327129,49.6],[18.054286,59.327755,48]],
  'riddarholmen-church':[[18.064136,59.324606,86.6]],
  'saint-basil':[[37.623062,55.752487,65]],
  'kremlin-wall':[[37.621358,55.752513,71],[37.617777,55.754497,70.4],[37.619566,55.753502,34.3]],
  'kremlin-cathedrals':[[37.618213,55.750715,81]],
  'moscow-university':[[37.530765,55.702925,239.8]],
  'belem-tower':[[-9.215899,38.691722,29],[-9.215928,38.691577,8.5]],
  'lisbon-cathedral':[[-9.133227,38.709901,30],[-9.133198,38.709742,30]],
  'notre-dame-de-la-garde':[[5.371027,43.284083,64.7],[5.371376,43.28385,42]],
  'la-major':[[5.364879,43.299859,70],[5.364839,43.299258,60],[5.364576,43.299297,60]],
};
for(const [id,list] of Object.entries(towers))for(const detail of [false,true]) {
  const m=measure(id,detail,false),{lon,lat,bearing}=m.site,a=bearing*Math.PI/180,k=lat*Math.PI/180;
  for(const [u,v,top] of list) {
    const e=(u-lon)*(111412.84*Math.cos(k)-93.5*Math.cos(3*k)),s=(lat-v)*(111132.92-559.82*Math.cos(2*k));
    const x=e*Math.cos(a)+s*Math.sin(a),z=s*Math.cos(a)-e*Math.sin(a);
    const high=Math.max(m.roof(x,z)??-99,...m.points.filter(p=>Math.hypot(p.x-x,p.z-z)<3).map(p=>p.y));
    close(high,top,.3,id+(detail?' near':' far')+' tower at '+u+', '+v);
  }
  // The mask that clears the map's own buildings lies under the model.
  const masks=[[0,m.site.bounds[2]??0,m.site.bounds[0],m.site.bounds[1]],...m.site.parts??[]];
  const walls=m.points.filter(p=>p.y>8),under=walls.filter(p=>masks.some(([x,z,w,d])=>Math.abs(p.x-x)<=w+1&&Math.abs(p.z-z)<=d+1));
  assert.ok(under.length>.6*walls.length,id+' mask below the model '+under.length/walls.length);
  m.dispose();
}

for(const detail of [false,true]) {
  // The outer stair of Our Saviour climbs anticlockwise, seen from above:
  // height and angle keep step at four turns over 29.8 m.
  const spire=measure('our-saviour-copenhagen',detail);
  const step=k=>{
    const q=spire.points.filter(p=>p.y>57&&p.y<82&&Math.hypot(p.x,p.z-18.8)>4.6-(p.y-55.6)*.13).map(p=>p.y/7.45*2*Math.PI-k*Math.atan2(p.x,p.z-18.8));
    return Math.hypot(q.reduce((n,a)=>n+Math.cos(a),0),q.reduce((n,a)=>n+Math.sin(a),0))/q.length;
  };
  assert.ok(step(1)>.7&&step(-1)<.3,'winding of the stair '+step(1)+' '+step(-1));
  spire.dispose();

  // Nothing stands in front of the rose and the tower windows of Matthias.
  const church=measure('matthias-church',detail),front=(x,y)=>church.hit([x,y,-60],[0,0,1]).z;
  assert.ok(front(0,17.4)>-21.9,'rose '+front(0,17.4));
  for(const x of [-8.6,9.6])close(front(x,18),-20,.35,'tower window at '+x);
  church.dispose();
}

// Colours of the four large domes: blue north, green east, red south and west.
{
  const m=measure('saint-basil'),{landmarkGeometry}=await import('../src/maps/world/game-landmarks.js');
  const g=landmarkGeometry({...m.site,bearing:0},0,true),{position:p,color:c}=g.attributes;
  const dome=(x,z)=>{const sum=[0,0,0];for(let i=0;i<p.count;i++)if(p.getY(i)>38.5&&p.getY(i)<44&&Math.hypot(p.getX(i)-x,p.getZ(i)-z)<4.6){sum[0]+=c.getX(i);sum[1]+=c.getY(i);sum[2]+=c.getZ(i);}return sum;};
  const [n,e,s,w]=[[0,-13.6],[14.4,0],[0,14.2],[-15,.8]].map(q=>dome(...q));
  assert.ok(n[2]>n[0]*1.1,'blue dome in the north '+n);
  assert.ok(e[1]>e[0]*1.1&&e[1]>e[2]*1.1,'green dome in the east '+e);
  assert.ok(s[0]>s[1]*1.2&&s[2]>.6*s[1],'red and white dome in the south '+s);
  assert.ok(w[0]>w[2]*1.8,'red and green dome in the west '+w);
  g.dispose();m.dispose();
}

// The reliefs wind to the top of the pillars, the rays to the lantern.
{
  const m=measure('karlskirche');
  for(const y of [13,20,27,34])assert.ok(m.count(p=>Math.abs(p.y-y)<1&&Math.hypot(p.x-17.8,p.z+25.6)>2.12)>4,'relief of the pillar at '+y);
  m.dispose();
  const d=measure('marble-church-copenhagen');
  close(d.roof(0,-7),d.roof(1.9,-6.7)+.25,.25,'ray of the dome');
  d.dispose();
}
console.log('PASS towers from Lisbon to Moscow, stair, domes and fronts');
