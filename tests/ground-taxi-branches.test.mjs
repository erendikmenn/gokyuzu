import assert from 'node:assert/strict';
import { planTaxi } from '../src/ground/departure-path.js';
import { planArrival } from '../src/ground/arrival-path.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import jet from '../src/aircraft/a350/spec.js';

// Reduced CYYZ 05 / KGEG 08 topology. The cheap diagonal crosses a
// protected strip too shallowly, then shares the last edge with a legal
// crossing. Both searches start at the apron, even on the way in.
const p=(x,z)=>({x,z});
const exit={x:-600,z:-300,h:90}, fork=p(-300,-300), merge=p(300,900);
const shortcut=[fork,p(-25,250),p(0,300),p(25,350),merge];
// Even the valid crossing has one shallow segment. Its full clipped
// length, not the heading of an individual edge, determines eligibility.
const detour=[fork,p(-240,400),p(-25,400),p(-15,420),p(25,400),p(180,400),merge];
const paths=[[exit,fork],shortcut,[merge,p(650,900),p(830,900),p(900,815)]];
const runway={px:900,pz:930,dx:0,dz:-1,width:60,length:3300,surface:'ASP',ident:'36'};
const crossing={...runway,px:0,pz:1800,ident:'36L',departure:false};
const alternate={...runway,px:-300,pz:-800,ident:'36R'};
const spur=[fork,p(-300,-875)];
const depart=(lines,prepare)=>planTaxi([...lines,spur],exit,[runway,crossing,alternate],jet,'36',prepare);
const landing={...runway,pz:-2370,dz:1,ident:'18'};
const final={exit:{...exit,h:-90},points:[p(-690,-300),exit],length:90};
const arrive=lines=>planArrival(lines,{x:900,z:-800,h:180},[landing,crossing],jet,[final]);

function checkCrossing(lane,phases) {
  assert.deepEqual(lane.legs.map(l=>l.phase),phases);
  const i=lane.legs.findIndex(l=>l.phase==='cross');
  assert.equal(lane.legs[i-1].short,crossing);
  assert.equal(lane.legs[i].strip,crossing);
  const before=sampleLane(lane.points,lane.legs[i-1].goal);
  const after=sampleLane(lane.points,lane.legs[i].goal);
  assert.equal(before.z,400);
  assert.equal(after.z,400);
  assert.ok(before.x*after.x<0 && Math.abs(before.x)>=90 && Math.abs(after.x)>=crossing.width/2+jet.length);
}

assert.equal(depart(paths)?.end,alternate,'keep a necessary alternate');
assert.equal(arrive(paths),null,'the diagonal alone never authorizes a crossing');
for(const lines of [[...paths,detour],[detour,...paths].map(line=>line.toReversed())]) {
  const out=depart(lines);
  assert.equal(out?.end,runway,'the longer crossing still reaches the assigned runway');
  checkCrossing(out,['route','cross','route']);
  assert.equal(depart(lines,lane=>lane.end===runway?null:lane)?.end,alternate,'respect a rejected hold');
  const inbound=arrive(lines);
  assert.equal(inbound?.end,landing);
  checkCrossing(inbound,['vacate','inbound','cross','inbound']);
}
console.log('PASS preserve independent crossing clearances on a longer branch in both directions');
