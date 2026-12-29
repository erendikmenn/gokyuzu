// Check taxi turns across the runway threshold using both runway headings.
// A missing joint or unverified strip must prevent automatic guidance.
import assert from 'node:assert/strict';
import { planArrival } from '../src/ground/arrival-path.js';
import { departureLegs } from '../src/ground/arrival-legs.js';
import { crossingHolds, departureHold } from '../src/ground/hold-position.js';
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
// A local paint frame, including the solid 30 cm stripes and a rotated
// World-to-airport transform. A known reverse-facing sign must not hold
// a plane as it *leaves* a neighbouring parallel strip.
function paint(near,beyond,{reverse=false,isolated=false}={}) {
  const pos=[],color=[],index=[];
  for(const z of isolated?[0]:[0,.6]){
    const i=pos.length/3;
    for(const [x,d] of [[-11,0],[11,0],[11,.3],[-11,.3]]){
      pos.push(x,0,z+d);color.push(.93,.57,.039);
    }
    index.push(i,i+1,i+2,i,i+2,i+3);
  }
  const dx=beyond.x-near.x,dz=beyond.z-near.z;
  const position=p=>({x:73+(p.x-near.x)*dz-(p.z-near.z)*dx,z:-9+(p.x-near.x)*dx+(p.z-near.z)*dz});
  const geometry={attributes:{position:{array:pos},color:{array:color}},index:{array:index}};
  const signs=reverse?[{x:-18,z:1,h:180,s:'mand',t:'11L-29R'}]:[];
  return {gate:{regionalPaint:{position,geometry,origin:[73,-9],signs}}};
}

for(const jet of [a350,a320,b737])for(const sign of [1,-1])for(const reverse of [false,true]){
  const point=([x,z])=>({x,z:z*sign});
  const end={px:0,pz:0,dx:1,dz:0,width:45,length:2752,ident:'29R',surface:'PEM'};
  const strip={px:1677.4-(reverse?2995:0),pz:-210.4*sign,dx:reverse?1:-1,dz:0,
    width:45,length:2995,ident:reverse?'29L':'11R',surface:'concrete'};
  const nose={x:1155,z:0,h:90};
  const exit={x:1668,z:-450*sign,h:sign>0?0:180};
  const final={exit,length:100,points:[point([1668,-550]),exit]};
  const solve=(lines=survey,r=strip,extra=[],apt)=>planArrival([[...lines.map(point),exit],...extra],nose,[end,r],jet,[final],apt);
  const lane=solve();
  assert.deepEqual(lane?.legs.map(l=>l.phase),['vacate','inbound','cross','inbound']);
  const [,hold,cross]=lane.legs;
  const noseLength=jet.length/2+jet.contacts.find(c=>c.kind==='nose').position.z;
  const at=s=>sampleLane(lane.points,s);
  let lo=lane.hold,hi=hold.goal;
  for(let i=0;i<30;i++){
    const mid=(lo+hi)/2;
    if(clearance(strip,at(mid))>115)lo=mid;else hi=mid;
  }
  assert.ok(Math.abs(clearance(strip,at(lo))-115)<1e-5 && lo<hold.goal);
  const marked=extra=>solve(survey,strip,[],paint(at(lo),at(lo+1),extra));
  const stopped=marked();
  assert.ok(stopped?.legs[1].goal+noseLength<=lo-9.99,'stop short of the measured 115 m bar');
  assert.equal(stopped.legs[0].goal,lane.hold);
  assert.equal(stopped.legs[1].short,strip);
  assert.deepEqual(stopped.legs[2],cross,'crossing still needs its own Tower clearance');
  assert.equal(marked({isolated:true}).legs[1].goal,hold.goal);
  assert.equal(marked({reverse:true}).legs[1].goal,hold.goal);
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
{
  const points=[0,500].map(s=>({x:0,z:s,s})),strip={ident:'11R'};
  const legs=[{phase:'route',goal:205,short:strip},{phase:'cross',goal:405,strip},{phase:'route',goal:500}];
  const route={points,hold:500,legs};
  const painted=departureHold(route,paint({x:0,z:172},{x:0,z:173}),a350);
  assert.ok(painted.legs[0].goal<155);
  assert.equal(painted.legs[0].short,strip);
  assert.deepEqual(painted.legs[1],legs[1]);
  assert.equal(legs[0].goal,205,'one candidate cannot mutate another');
  const incoming={points,legs:[{phase:'vacate',goal:140},{phase:'inbound',goal:205,short:strip},legs[1]]};
  const hold=z=>crossingHolds(incoming,paint({x:0,z},{x:0,z:z+1}),a350);
  assert.equal(hold(145),null,'no hold before clearing a previous runway');
  assert.deepEqual(hold(172).legs.map(l=>[l.phase,l.goal]),[['vacate',140],['cross',405]]);
  assert.equal(hold(172).legs[0].short,strip,'short Ground leg still requires a hold and a new clearance');
  assert.equal(hold(224).legs[1].goal,205,'paint cannot move the protected hold closer to a strip');
  // The nose can reach paint on the next straight segment while the
  // wheel target is exactly at the split. The geometric lane is unchanged.
  const bar=paint({x:0,z:210},{x:0,z:211});
  const compare=points=>crossingHolds({...incoming,points},bar,a350).legs[1];
  const split=(...xs)=>[0,...xs,500].map(s=>({x:0,z:s,s}));
  const whole=compare(points);
  assert.ok(whole.goal<193 && whole.mark===210);
  assert.deepEqual(compare(split(205)),whole,'the nose must not pass the bar after the split');
  assert.deepEqual(compare(split(205.2,207,208,209,210.1)),whole);
  for(const spec of [a350,a320,b737]){
    const segmented=split(205,206,207);
    const run=p=>departureHold({...route,points:p},bar,spec).legs;
    assert.deepEqual(run(segmented),run(points),'preserve the crossing and every clearance');
    const nose=spec.contacts.find(c=>c.kind==='nose');
    assert.ok(run(segmented)[0].goal+spec.length/2+nose.position.z<=200.001);
  }
  const turn=split(205);
  turn[1].junction=true;
  turn[2]={x:295,z:205,s:500};
  assert.equal(compare(turn).goal,205,'do not project a stop bar past a turn');
  const junction=split(205);
  junction[1].junction=true;
  assert.deepEqual(compare(junction),whole,'the selected straight continues past a side branch');
  for(const spec of [a350,a320,b737]){
    const run=points=>departureHold({...route,points},bar,spec).legs;
    assert.deepEqual(run(junction),run(points));
    const nose=spec.contacts.find(c=>c.kind==='nose');
    assert.ok(run(junction)[0].goal+spec.length/2+nose.position.z<=200.001);
  }
  // A side branch can also split the approach just after the marking,
  // before the geometric stop. The chosen incoming path still crosses it.
  const after=split(199,201,203);
  after[3].junction=true;
  const earlier=paint({x:0,z:200},{x:0,z:201});
  for(const spec of [a350,a320,b737]){
    const run=points=>crossingHolds({...incoming,points},earlier,spec).legs;
    assert.deepEqual(run(after),run(points),'scan the chosen inbound straight before the junction');
    const nose=spec.contacts.find(c=>c.kind==='nose');
    assert.ok(run(after)[1].goal+spec.length/2+nose.position.z<=190.001);
  }
  const bend=[{x:-203,z:203,s:0},{x:0,z:203,s:203,junction:true},{x:0,z:500,s:500}];
  assert.equal(crossingHolds({...incoming,points:bend},earlier,a350).legs[1].goal,205,
    'never project through a turn behind the hold');
  const branch=paint({x:5,z:205},{x:6,z:205});
  const adjacent=paint({x:18,z:210},{x:18,z:211});
  for(const other of [branch,adjacent]){
    const leg=crossingHolds({...incoming,points:junction},other,a350).legs[1];
    assert.equal(leg.goal,205,'no hold from a lateral branch or an adjacent lane');
    assert.equal(leg.mark,undefined);
  }
  const reverse=paint({x:0,z:210},{x:0,z:211},{reverse:true});
  assert.equal(crossingHolds({...incoming,points:junction},reverse,a350).legs[1].goal,205);

  // A reverse hold at the exit of another runway can be only a few metres
  // from the departure hold. It must not remove the selected pushback path.
  const final=split(303);
  final[1].junction=true;
  const end={ident:'11L'};
  const departure={points:final,end,hold:305,legs:[
    {phase:'route',goal:125,short:strip},{phase:'cross',strip,goal:290},{phase:'route',goal:305},
  ]};
  const exitBar=reverse=>paint({x:0,z:300},{x:0,z:301},{reverse});
  const valid=departureHold(departure,exitBar(true),a350);
  assert.ok(valid,'a sign facing the other way cannot block line-up');
  assert.equal(valid.mark,undefined);
  assert.equal(valid.legs.at(-1).short,end,'crossing clearance still ends at the departure hold');
  assert.equal(valid.legs.at(-1).goal,valid.hold);
  assert.ok(valid.hold>=292 && valid.hold<=305);
  assert.equal(departureHold(departure,exitBar(false),a350),null,'protect the unlabelled bar');
  const neighbour=exitBar(true).gate.regionalPaint;
  for(const distance of [23,46]){
    neighbour.signs[0].x=-distance;
    assert.equal(departureHold(departure,{gate:{regionalPaint:neighbour}},a350),null,
      'a sign on another taxi lane does not cancel the departure hold');
  }
  // Even if the adjacent lane has bars on the same axis, the paint is
  // discontinuous between the two lanes and its sign is not ours.
  const {attributes:{position,color},index}=neighbour.geometry;
  position.array.push(...position.array.map((v,i)=>i%3===0 ? v-30 : v));
  color.array.push(...color.array);
  index.array.push(...index.array.map(v=>v+8));
  assert.equal(departureHold(departure,{gate:{regionalPaint:neighbour}},a350),null);
  // A genuinely wide, continuous bar may have its sign just as far away.
  position.array.splice(24);color.array.splice(24);index.array.splice(12);
  position.array=position.array.map((v,i)=>i%3===0 ? v*40/11 : v);
  assert.equal(departureHold(departure,{gate:{regionalPaint:neighbour}},a350).hold,valid.hold);
  // A wide taxiway clipped to narrow pavement, as at KSFO. The local
  // pair of dashed rows tells which side faces the runway.
  function clipped(rows){
    const field=exitBar(true), {geometry,signs}=field.gate.regionalPaint;
    signs[0].x=-28; signs[0].z=-.2;
    const {position:{array:p},color:{array:c}}=geometry.attributes;
    for(const z of rows)for(let j=-5;j<=5;j++){
      const n=p.length/3;
      for(const [x,d] of [[0,0],[.9,0],[.9,.3],[0,.3]]){
        p.push(j*1.8+x-.45,0,z+d);c.push(.93,.57,.039);
      }
      geometry.index.array.push(n,n+1,n+2,n,n+2,n+3);
    }
    return departureHold(departure,field,a350);
  }
  assert.equal(clipped([-.6,-1.2]).hold,valid.hold);
  assert.equal(clipped([1.2,1.8]),null,'the two dashes after the bar face our approach');
  assert.equal(clipped([-.6]),null,'one row cannot rule out this hold');
}
console.log('PASS true threshold crossings, both strip frames, mirrored turns and 3 aircraft');
