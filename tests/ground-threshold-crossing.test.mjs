// Check taxi turns across the runway threshold using both runway headings.
// A missing joint or unverified strip must prevent automatic guidance.
import assert from 'node:assert/strict';
import { planArrival } from '../src/ground/arrival-path.js';
import { departureLegs } from '../src/ground/arrival-legs.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { across, clearance } from '../src/ground/taxi-graph.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

// Short LCEN G → K taxi centre line excerpt (metres, runway frame).
// © OpenStreetMap contributors, ODbL. The reverse and reflected frames
// check handedness without granting the reverse taxi as a departure.
const survey=[
  [1817,-.9],[1827.5,-6.2],[1832.8,-9.9],[1839.2,-16.2],[1845.2,-24.9],
  [1846.9,-29.8],[1849.2,-35.9],[1849,-39],[1848.5,-49.3],[1846.3,-60],
  [1839.6,-71.5],[1834.4,-77.8],[1825.9,-83.4],[1802.2,-97],[1763,-119.6],
  [1688.5,-163.8],[1676.7,-180],[1671.6,-192.7],[1671.2,-209.4],
  [1670.5,-253.2],[1669,-382.4],
];
for(const jet of [a350,a320,b737])for(const sign of [1,-1])for(const reverse of [false,true]){
  const point=([x,z])=>({x,z:z*sign});
  const end={px:0,pz:0,dx:1,dz:0,width:45,length:2752,ident:'29R',surface:'PEM'};
  const strip={px:1677.4-(reverse?2995:0),pz:-210.4*sign,dx:reverse?1:-1,dz:0,
    width:45,length:2995,ident:reverse?'29L':'11R',surface:'concrete'};
  const nose={x:1155,z:0,h:90};
  const exit={x:1668,z:-450*sign,h:sign>0?0:180};
  const final={exit,length:100,points:[point([1668,-550]),exit]};
  const solve=(lines=survey,r=strip,extra=[])=>planArrival([[...lines.map(point),exit],...extra],nose,[end,r],jet,[final]);
  const lane=solve();
  assert.deepEqual(lane?.legs.map(l=>l.phase),['vacate','inbound','cross','inbound']);
  const [,hold,cross]=lane.legs;
  assert.equal(hold.short,strip);
  assert.equal(cross.strip,strip);
  assert.equal(cross.corner.axis,reverse?-1:1);
  assert.ok(clearance(strip,sampleLane(lane.points,hold.goal))>=90);
  assert.ok(Math.abs(across(strip,sampleLane(lane.points,cross.goal)))>=strip.width/2+jet.length+9);
  assert.deepEqual(lane.points.slice(1,4).map(({x,z})=>({x,z})),survey.slice(0,3).map(point));
  assert.equal(solve(survey.slice(1)),null,'do not create an exit over a missing tip');
  assert.equal(solve([[1817,.9],...survey.slice(1)]),null,'cannot cross the landing axis');
  assert.equal(solve([[1817,-3],...survey.slice(1)]),null,'unverified offset at a steep angle');
  assert.equal(solve(survey,strip,[[point(survey[1]),point([1850,-90])]]),null,'no branch at the joining tip');
  assert.equal(solve(survey,{...strip,surface:'GRS'}),null,'unverified crossing pavement');
  assert.equal(solve(survey,{...strip,width:30}),null,'narrow strip');
  assert.equal(solve(survey.filter((_,i)=>i!==18)),null,'no surveyed normal joint');
  const replace=(i,p)=>survey.map((val,j)=>i===j?p:val);
  assert.equal(solve(replace(17,[1677.8,-192.7])),null,'no corner cut at entry');
  assert.equal(solve(replace(19,[1662,-253.2])),null,'diagonal track at the joint');
  assert.equal(solve(replace(19,[1672,-205])),null,'backtrack at the joint');
  // A ground route which ends at the far hold is not a release to
  // reach the crossing in a new direction or without the arrival roll.
  assert.equal(departureLegs({...lane,hold:lane.apron},[strip],jet),null);
}
console.log('PASS true threshold crossings, both strip frames, mirrored turns and 3 aircraft');
