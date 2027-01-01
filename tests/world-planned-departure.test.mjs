import assert from 'node:assert/strict';
import { plannedDeparture, planGate, followDeparture, startOptions, linkedStart } from '../src/maps/world/plan-gate.js';

const starts=[{airport:'AAA',id:'runway'},{airport:'AAA',id:'gate',gate:true,stand:'surveyed'}];
const a={icao:'AAA',runways:[{length:3210,width:40,surface:'CON',ends:[{ident:'09',headingTrue:90}]}]};
assert.equal(planGate(starts,a,'a350',true),null);
assert.equal(planGate(starts,a,'b737',true),'gate');
a.runways[0].width=45;
assert.equal(planGate(starts,a,'a350',false),null);
assert.equal(planGate(starts,a,'a350',true),'gate');
assert.equal(planGate(starts.slice(0,1),a,'a350',true),null);
// Without a surveyed stand a planned flight begins on the runway. A drawn
// pad stays on offer; bare ground does not.
const stand=kind=>[starts[0],{...starts[1],stand:kind}];
const jet={id:'a350',category:'airliner'};
for(const [kind,offered] of [['surveyed',true],['pad',true],['bare',false]]) {
  assert.equal(planGate(stand(kind),a,'a350',true),kind==='surveyed'?'gate':null,kind);
  assert.equal(startOptions(stand(kind),a,jet).some(s=>s.gate),offered,kind);
  assert.equal(linkedStart(stand(kind),a,jet,'gate'),offered?'gate':null,kind);
}
const current=plannedDeparture(a,'a350');
assert.equal(current.heading,Math.PI/2);
const s={world:{},spawn:starts[1],navRoute:{version:5,on(fn){this.changed=fn;}}};
const edits=[];
followDeparture(s,current,()=>{s.navRoute.version++;edits.push(s.world.departureRunway.ident);});
s.navRoute.version++;s.navRoute.changed('restart');
for(const ident of ['09','27','27','06'])s.onDepartureRunway({...current,ident});
assert.deepEqual(edits,['27','06']);
s.navRoute.version++;s.navRoute.changed('alt');
s.navRoute.version++;s.navRoute.changed('restart');
s.onDepartureRunway({...current,ident:'25'});
assert.deepEqual(edits,['27','06']);
assert.equal(s.world.departureRunway.ident,'25');
console.log('PASS suitable planned gate, free start, departure changes, preserve pilot edits');
