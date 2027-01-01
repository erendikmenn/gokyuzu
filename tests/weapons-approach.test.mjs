import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignRunway, resolveRunway, guideToRunway } from '../src/weapons/return-approach.js';

const strip = (z,side,other) => ({elevation:100,ends:[
  {ident:'9'+side,x:0,z,displaced:200,glideslope:3.5}, {ident:'27'+other,x:2800,z}
]});
const north = strip(-500,'L','R'), south = strip(500,'R','L');
const field = {icao:'TEST',runways:[north,south]};
const view = {heading:90,position:{x:-7000,y:450,z:500}};
const rw = assignRunway(field,view);
assert.equal(rw.ident,'09R');
assert.equal(rw.x,200);
assert.equal(rw.gsDeg,3.5);
assert.equal(assignRunway(field,{heading:270,position:{x:9000,z:-500}}).ident,'27R');
assert.equal(assignRunway(field,view,{getGroundHeight:()=>900}),null);
for (const change of [{closed:true},{departureOnly:true},{ends:[{...south.ends[0],landing:false},south.ends[1]]}]) {
  const airport = {...field,runways:[north,{...south,...change}]};
  assert.equal(assignRunway(airport,view).ident,'09L');
  assert.equal(resolveRunway(airport,'09R'),undefined);
}
assert.equal(resolveRunway({...field,runways:[strip(2000,'R','L')]},'09R').z,2000);
assert.equal(assignRunway({...field,runways:[{ends:[{ident:'02',x:0,z:0},{ident:'20',x:0,z:800}]}]},view),null);

const p = view.position;
const onPath = rw.elevation + (rw.aimX-p.x)*rw.gsTan;
p.y = onPath;
const centre = guideToRunway(rw,view);
assert.ok(centre.final && Math.abs(centre.loc)<.001 && Math.abs(centre.gs)<.001);
assert.ok(centre.x > p.x && centre.x < rw.x);
p.z += 100; p.y += 20;
const rightHigh = guideToRunway(rw,view);
assert.ok(rightHigh.loc < 0 && rightHigh.gs < 0 && rightHigh.z < p.z);
p.z -= 200; p.y -= 40;
const leftLow = guideToRunway(rw,view);
assert.ok(leftLow.loc > 0 && leftLow.gs > 0 && leftLow.z > p.z);
p.x = 190; p.z = 500;
assert.equal(guideToRunway(rw,view).x,rw.aimX);
p.x = 200;
assert.ok(guideToRunway(rw,view).over);
p.x = 8000;
const join = guideToRunway(rw,view);
assert.ok(!join.final && !join.over && join.x < rw.x && join.elev > rw.elevation);

for(const [map,id] of [['sf','KNGZ'],['ist','LTBA'],['tr','LTAD']]) {
  const airports = JSON.parse(readFileSync('data/'+map+'/runways.json')).airports;
  const airport = airports.find(a => a.icao===id);
  const selected = assignRunway(airport,view);
  assert.equal(selected.airport,id);
  assert.deepEqual(resolveRunway(airport,selected.ident),selected);
}
console.log('PASS field-specific approach, displaced threshold, closed ends, left/right, glide path and overflight');
