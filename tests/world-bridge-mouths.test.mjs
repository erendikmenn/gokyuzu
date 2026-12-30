import assert from 'node:assert/strict';
import { vectors,road,tile } from './world-bridge-fixtures.mjs';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { BORE, CLEARANCE, FOOT, MOUTH, RAMP, STATION } from '../src/maps/world/bridge-format.js';
import { joinMouths,drawMouth } from '../src/maps/world/bridge-mouths.js';

const begin=[2020,2060],end=[2070,2060],bore=[2140,2060];
const tunnel={class:'primary',brunnel:'tunnel',layer:-1};
const bytes=(tags=tunnel,line=[end,bore],other=[])=>vectors([[road,[begin,end]],[tags,line],...other]);
const mouth=(...args)=>bridgePaths(bytes(...args),tile)[0].end.mouth;
assert.equal(mouth().depth,11);
assert.deepEqual(mouth(tunnel,[bore,end]),mouth());
assert.equal(mouth().lift,0);
assert.equal(mouth(tunnel,[[2075,2060],bore]),undefined,'unrelated tunnel');
assert.equal(mouth(tunnel,[end,[2070,2100]]),undefined,'transverse crossing');
assert.equal(mouth(tunnel,[end,[2073,2060]]),undefined,'short tunnel spur');
assert.equal(mouth({...tunnel,class:'path'}),undefined);
assert.equal(mouth({...tunnel,class:'rail'}),undefined);
assert.equal(mouth({...tunnel,layer:2}),undefined);
assert.equal(mouth({...tunnel,indoor:'yes'}),undefined);
assert.equal(mouth(tunnel,[end,bore],[[{class:'primary'},[end,bore]]]),undefined,'prefer mapped surface ramp');

const roadToCut={points:[{x:0,z:0},{x:20,z:0}],width:14,length:20,level:2,
  kind:'road',start:{joint:2},end:{}};
const cut={loadGeometry:()=>[[{x:220,y:200},{x:280,y:200}]]};
const approach={...roadToCut,points:[{x:-50,z:0},{x:0,z:0}],length:50,start:{},end:{joint:2}};
const separate={...approach,end:{joint:1}};
joinMouths([roadToCut,approach,separate],[[cut,14]],1,200);
assert.equal(approach.end.joint,roadToCut.start.joint,'keep every arm of the shared junction at the same height');
assert.equal(separate.end.joint,1,'leave another road at a different layer alone');
assert.equal(roadToCut.end.mouth.lift,1.25);
assert.equal(roadToCut.start.joint*CLEARANCE,1.25+RAMP*20);
for(const flag of [{seam:true},{height:6},{joint:1},{approach:{x:50,z:0}}]) {
  joinMouths([{...roadToCut,end:flag}],[[cut,14]],1,200);
  assert.equal(flag.mouth,undefined);
}
// The mouth follows the tunnel axis even if the span ends at a bend.
// Check that the dark recess sits behind the brow, and that the body
// budget is unchanged. Both directions have the same terrain contact.
for(const dir of [-1,1]) {
  const turn=mouth(tunnel,[end,[2140,2070]]);
  const rows=[],faces=[];
  const g={
    vertex:(p,x,y,color,t)=>rows.push({x,y,t,color})-1,
    quad:(tier,...face)=>faces.push(face),
    triangle:(tier,...face)=>faces.push(face)
  };
  drawMouth(g,{},5,dir,turn);
  assert.equal(rows.length,22);
  assert.ok(faces.flat().every(v=>v>=0&&v<rows.length));
  const [edge,,inside,,far,other,,rear,,lintel]=rows;
  assert.equal(Math.abs(edge.t),0);
  assert.ok(Math.abs((far.x+other.x)/2-dir*11/Math.sqrt(50))<1e-6);
  assert.ok(Math.abs(far.t-dir*77/Math.sqrt(50))<1e-6);
  assert.ok(Math.abs(inside.t)>Math.abs(lintel.t)&&Math.abs(inside.t)<Math.abs(far.t));
  assert.ok(rear.y-inside.y>3.9&&lintel.y-inside.y<4.3);
  assert.ok(inside.color<edge.color);
  const roof=rows.filter(r=>Math.abs(r.t)===Math.abs(rear.t)&&r.y>rear.y);
  assert.equal(roof.length,2,'the back wall must stay inside the cover');
  assert.ok(roof.every(r=>r.y-rear.y>.3));
}
for(const profile of ['high','medium','low','software'])for(const night of [true,false]) {
  const job={...tile,night,cityProfile:profile};
  const g=bridgeGeometry(bytes(),job),plain=bridgeGeometry(vectors([[road,[begin,end]]]),job);
  assert.equal(g.stations.length,plain.stations.length);
  assert.equal(g.spans.length,plain.spans.length);
  // The two guide lamps replace the final pair of kerb lamps at night.
  assert.ok(g.position.length>=plain.position.length+22*3);
  const last=g.stations.length-STATION,start=g.stations[last-1]*2;
  assert.equal(g.band[start],-MOUTH-5.5*32);
  assert.equal(g.band[start+2],MOUTH+5.5*32);
  const tags=[];
  for(let j=0;j<g.band.length;j+=2)if(Math.abs(g.band[j])>=MOUTH)tags.push(j);
  const [a,b,left,right,inside,outside]=tags;
  assert.equal(tags.length,6);
  assert.deepEqual([...g.band.slice(a,b+2)],[...g.band.slice(left,right+2)]);
  assert.ok(g.band[inside]<-BORE && g.band[outside]>BORE);
  assert.equal(g.band[outside+1],g.band[inside+1]);
  const distance=(g.band[inside+1]-g.band[left+1])/4;
  assert.ok(distance>8.4&&distance<9,'lane markings continue behind the lintel');
  const ramp=Math.hypot(g.stations[last]-g.stations[last-STATION],g.stations[last+1]-g.stations[last+1-STATION]);
  assert.ok(ramp>7.9&&ramp<=8.01,'bounded gradient before the covered way');
  // The covered approach descends along the surveyed road for 11 m.
  const far=Math.max(...g.position.filter((v,i)=>i%3===0));
  const tip=[];
  for(let j=0;j<g.position.length;j+=3)if(g.position[j]===far)tip.push(g.position[j+1]);
  assert.equal(tip.filter(y=>y===FOOT).length,2,'two anchored retaining walls');
  assert.equal(tip.filter(y=>y<-.24&&y!==FOOT).length,4,'both the road and cover end below terrain');
  assert.equal(g.position.length,g.color.length);
  assert.equal(g.band.length*3,g.position.length*2);
  assert.ok(g.position.every(Number.isFinite));
  assert.ok(g.index.every(value=>value<g.position.length/3));
  assert.ok(g.position.some((v,i)=>v===FOOT&&i%3===1));
}
console.log('PASS surveyed bridge to tunnel mouths, 2-layer ramp grade, footprint rejection and all profile buffers');
