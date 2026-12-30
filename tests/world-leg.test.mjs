import assert from 'node:assert/strict';
import { worldLeg } from '../src/maps/world/leg.js';
const rows=[];
const send=(t,row)=>{ assert.equal(t,'leg'); rows.push(row); };
const a = worldLeg({from:'LTFM',to:'KJFK'},send);
for(let i=0;i<3600;i++) a.frame(1/60,16/60,64,16);
a.seek();
a.frame(.1,.1,1e6);
a.frame(0,86400,0);
a.save(); a.close('arrived'); a.close('quit');
assert.deepEqual(rows.map(r=>r.st),['start','rate','tick','seek','save','end']);
assert.deepEqual(rows.map(r=>r.km),[0,0,230.4,230.4,230.4,230.4]);
const last = rows.at(-1);
assert.equal(last.real,60); assert.equal(last.sim,960);
assert.equal(last.src,'LTFM'); assert.equal(last.dst,'KJFK');
const b=worldLeg({from:'not an airport',resumed:true},send);
assert.notEqual(last.leg,rows.at(-1).leg);
assert.equal(rows.at(-1).src,undefined);
assert.equal(rows.at(-1).sim,0);
b.close('quit');
assert.doesNotThrow(()=>worldLeg({},()=>{throw Error('offline');}).close('quit'));
console.log('PASS WORLD clocks, 16x, skipped distance, duplicates, anonymous resume, no transport');
for (const speed of [1,2,4,8,16,32,128,512,1024]) {
  const chart=worldLeg({from:'RJTT',to:'YSSY'},send);
  chart.frame(.6,.6*speed,144*speed,speed);
  chart.close('arrived');
  const end=rows.at(-1);
  assert.equal(end.real,0);
  assert.equal(end.sim,Math.floor(.6*speed));
  assert.equal(end.km,Math.round(144*speed/100)/10);
  assert.equal(end.rate,speed);
}

// A runway frame can complete a fixed step that started during the previous render.
const approach=worldLeg({to:'KJFK',phase:'approach'},send);
for(let i=0;i<165;i++)approach.frame(1/165,i%11<4 ? 1/60 : 0,.5);
approach.close('landed',{verticalSpeed:-.84, offsetM:1.2, stationM:416.8, lat:43});
assert.equal(rows.at(-1).sinkCms,84);
assert.equal(rows.at(-1).offsetDm,12);
assert.equal(rows.at(-1).thresholdM,417);
assert.ok(!('lat' in rows.at(-1)));
assert.equal(rows.at(-1).sim,1);
assert.equal(rows.at(-1).real,1);
