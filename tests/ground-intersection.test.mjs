import assert from 'node:assert/strict';
import { planTaxi } from '../src/ground/departure-path.js';
import { applyRunwayUse } from '../data/world/runway-use.js';
import jet from '../src/aircraft/a350/spec.js';

// The reduced-distance table belongs to one airport and one ordered pair.
const grid={fwd:(x,y)=>[x*1000,y*1000]};
for(const reverse of [true,false]) {
  const a={ident:'06'},b={ident:'24'};
  applyRunwayUse('EHAM',reverse?b:a,reverse?a:b,grid);
  assert.deepEqual(a.intersections.map(p=>p.name),['S1','S10']);
  assert.ok(a.intersections.every(p=>p.tora===2596 && p.full===3439 && p.minLoss===200));
  assert.equal(b.intersections,undefined);
}
for(const [airport,reciprocal] of [['ZZZZ','24'],['EHAM','24L']]) {
  const end={ident:'06'};
  applyRunwayUse(airport,end,{ident:reciprocal},grid);
  assert.equal(end.intersections,undefined);
}

// A line heading towards the threshold, including a matching final point,
// is insufficient. The nominated exit must follow the measured curve too.
const start={x:-300,z:-790,h:90};
const bend={x:-65,z:-941};
const join={x:0,z:-971};
const path=[start,{x:-239,z:-790},{x:-175,z:-850},bend,{x:-20,z:-949},{x:-5,z:-956},join];
const r={airport:'EHAM',ident:'06',dx:0,dz:-1,px:0,pz:0,length:3502,width:45,surface:'ASP'};
const entry={name:'S1',full:3439,tora:2596,minLoss:200,...join,bend};
const select=(e=entry,overrides={},requested='06')=>
  planTaxi([path],start,[{...r,intersections:[e],...overrides}],jet,requested);
const lane=select();
assert.deepEqual(lane?.intersection,{name:'S1',usable:2316});
assert.ok(lane.hold>25 && lane.points.at(-1).z<join.z);
assert.equal(select(entry,{},'24'),null,'only on the requested end');
assert.equal(select(entry,{intersections:undefined}),null,'no published intersection');
assert.equal(select({...entry,bend:{x:65,z:-941}}),null,'missing bend');
assert.equal(select({...entry,x:11}),null,'wrong lead-in');
assert.equal(select({...entry,tora:2499}),null,'declared runway too short after line-up');
assert.equal(select({...entry,full:3422}),null,'insufficient distance to the declared end');
assert.equal(select(entry,{length:3422}),null,'insufficient distance on mapped pavement');
assert.equal(select(entry,{departure:false}),null,'arrival-only end');
assert.equal(select(entry,{width:42}),null,'too narrow for this jet');
assert.equal(select(entry,{surface:'GRASS'}),null,'unpaved');
console.log('PASS assigned intersection needs both surveyed points, paved width and usable take-off distance');
