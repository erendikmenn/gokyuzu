import { across, along, clearance, dist, offset, stripInterval } from './taxi-graph.js';
import { atStand } from './stands.js';
import { sampleLane } from './taxi-driver.js';

// Clip the actual segments against the strip with room for the wings.
// A pair of endpoints on opposite sides can both be far from the runway.
function conflicts(points,r,margin) {
  const hits=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const interval=stripInterval(a,b,r,margin);
    if(!interval)continue;
    const {lo,hi}=interval;
    const from=a.s+(b.s-a.s)*lo,to=a.s+(b.s-a.s)*hi;
    if(hits.length && from-hits.at(-1).to<.01)hits.at(-1).to=to;
    else hits.push({from,to});
  }
  return hits;
}

// A real rollout can stop with the nose past the intersecting centre
// line but the fuselage still on the crossing (e.g. KSFO 01L). Require
// the measured heading and an actual body overlap, then a straight exit
// under Tower control. A route diagram alone cannot prove this.
function clearing(lane,r,spec,nose,first) {
  const {points,end}=lane;
  if(!end?.ident || !Number.isFinite(nose?.h) || !r.ident)return false;
  const h=nose.h*Math.PI/180;
  if(points[0].x!==nose.x || points[0].z!==nose.z ||
      Math.sin(h)*end.dx-Math.cos(h)*end.dz<Math.cos(2*Math.PI/180))return false;
  const front=spec.contacts.find(c=>c.kind==='nose');
  const tail=atStand(nose,front.position.z-spec.length/2);
  if(!stripInterval(tail,nose,r,0))return false;
  const until=(first?.from===0 ? first.to : 0)+spec.length+10;
  if(until>lane.hold)return false;
  const out=sampleLane(points,until);
  const delta=across(r,out)-across(r,nose);
  if(across(r,nose)*delta<0 || Math.abs(delta)<.8*until ||
      clearance(r,out)<r.width/2+spec.length+9)return false;
  const ahead=[tail,...points.filter(p=>p.s<until),out];
  return ahead.every((p,i)=>clearance(end,p)<=2 && along(r,p)>=0 && along(r,p)<=r.length &&
    (!i || along(end,p)>along(end,ahead[i-1])));
}

// At Schiphol 36R, the corner of the *square* buffer beyond 24
// projects onto the rollout, although even the nearer threshold is
// clear of the entire landing axis. Only a measured straight roll can
// discard this false hit. Taxiways and actual crossings keep full holds.
function pastThreshold(lane,r,spec,nose,{from,to}) {
  const {end,points}=lane,until=to+spec.length;
  if(!end?.ident || !r.ident || !Number.isFinite(nose?.h) || from<=0 || until>lane.hold ||
      nose.x!==points[0].x || nose.z!==points[0].z)return false;
  const h=nose.h*Math.PI/180,minDot=Math.cos(2*Math.PI/180);
  if(Math.sin(h)*end.dx-Math.cos(h)*end.dz<minDot)return false;
  // Signed distance is linear over the other runway. Both ends must
  // lie strictly on the same side, including half the pavement width,
  // the larger airframe radius, the 4 m buffer and 2 m tracking room.
  const a=across(end,offset(r,0)),b=across(end,offset(r,r.length));
  const limit=r.width/2+Math.max(spec.span,spec.length)/2+4+2;
  if(!(a*b>0 && Math.min(Math.abs(a),Math.abs(b))>limit))return false;
  const roll=[...points.filter(p=>p.s<until),sampleLane(points,until)];
  return roll.every((p,i)=>{
    if(clearance(end,p)>2)return false;
    if(!i)return true;
    const dx=p.x-roll[i-1].x,dz=p.z-roll[i-1].z;
    return dx*end.dx+dz*end.dz>minDot*Math.hypot(dx,dz);
  });
}

function crossing(lane,r,spec,nose) {
  const hits=conflicts(lane.points,r,spec.span/2+4).filter(hit=>!pastThreshold(lane,r,spec,nose,hit));
  if(clearing(lane,r,spec,nose,hits[0])) {
    if(hits[0]?.from===0)hits.shift();
    hits.unshift({strip:r,from:0,via:true});
  }
  if(!hits.length)return [];
  if(!r.ident || hits.length>2)return null;
  const first=hits[0].via ? hits[0] : pass(lane,r,spec,hits[0]);
  if(!first)return null;
  if(hits.length===1)return [first];
  // A crossing on the active landing runway can be followed by a
  // separate taxi crossing of that same strip (Sydney 16R via 07).
  // Never combine both permissions or permit a taxi U-turn.
  if(!first.via)return null;
  const back=pass(lane,r,spec,hits[1]);
  if(!back || back.via || back.before<lane.hold)return null;
  return [first,back];
}

// A U-turn, a shallow run down the strip or a shortcut round an end
// cannot become a crossing by extending the route beyond it.
function invalidPass(r,a,b,length) {
  return across(r,a)*across(r,b)>=0 || Math.abs(across(r,a)-across(r,b))<.55*length ||
    [a,b].some(p=>along(r,p)<0 || along(r,p)>r.length);
}

// Retry only. Check the whole crossing as the search leaves the strip,
// before a cheaper illegal branch can claim a shared outgoing edge.
// This test is symmetric for the backwards arrival search. Stops and
// clearances still require the full route in actual travel order.
export function blockedCrossing(item,next,strips,margin) {
  const at=(a,b,t)=>({x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)});
  const a=item.edge.b,b=next.b;
  for(const r of strips) {
    let cut=stripInterval(a,b,r,margin);
    if(!cut || cut.hi===1)continue;
    const exit=at(a,b,cut.hi);
    let entry=at(a,b,cut.lo),length=(cut.hi-cut.lo)*next.len;
    for(let step=item;step && cut.lo===0;step=step.prev) {
      const prev=step.prev?.edge.b || step.origin,p=step.edge.b;
      cut=stripInterval(prev,p,r,margin);
      if(!cut)break;
      entry=at(prev,p,cut.lo);
      length+=(1-cut.lo)*dist(prev,p);
    }
    if(invalidPass(r,entry,exit,length))return true;
  }
  return false;
}

function pass(lane,r,spec,{from,to}) {
  const {points,length,apron}=lane;
  const at=s=>sampleLane(points,s);
  const a=at(from),b=at(to);
  if(to>=apron || invalidPass(r,a,b,to-from))return null;
  // While still following the active landing runway, its intersections
  // must be named in the original Tower clearance, before moving at all.
  if(lane.end && to<=lane.hold && [a,b].every(p=>clearance(lane.end,p)<=lane.end.width/2)) {
    // From a stop inside the protected area, a turn or reversal while
    // clearing the intersection is not a valid continuation of the roll.
    if(from<=0) {
      const aligned=p=>clearance(lane.end,p)<=2;
      if(!aligned(b) || points.some((p,i)=>p.s<=to && (!aligned(p) ||
          (i>0 && along(lane.end,p)<=along(lane.end,points[i-1])))))return null;
    }
    return {strip:r,from,via:true};
  }
  if(from<=0)return null;
  const nose=-spec.contacts.find(c=>c.kind==='nose').position.z;
  const safety=90+Math.max(0,spec.length/2-nose);
  let before=from,after=to;
  while(before>0 && clearance(r,at(before))<safety)before-=2;
  while(after<length && clearance(r,at(after))<r.width/2+spec.length+9)after+=2;
  if(before<=0 || after>=apron)return null;
  return {strip:r,from,before,after};
}

// Each leg ends at a full stop. A clearance is valid for that leg only.
// Parallel strips can leave too little room for a separate Ground segment;
// the intervening hold then belongs directly to the next Tower exchange.
export function arrivalLegs(lane,others,spec,nose) {
  return taxiLegs(lane,others,spec,'inbound',nose);
}

// Ground may take a departure only as far as the final hold. Entry
// onto that runway is still a separate line-up clearance.
export function departureLegs(lane,others,spec) {
  return taxiLegs({...lane,end:null,apron:lane.hold},others,spec,'route');
}

function taxiLegs(lane,others,spec,phase,nose) {
  const events=[];
  for(const strip of others) {
    const passes=crossing(lane,strip,spec,nose);
    if(!passes)return null;
    events.push(...passes);
  }
  events.sort((a,b)=>a.from-b.from);
  const legs=[];
  if(lane.end) legs.push({phase:'vacate',goal:lane.hold,via:events.filter(e=>e.via).map(e=>e.strip)});
  for(const {strip,via,before,after} of events){
    if(via)continue;
    const prev=legs.at(-1);
    if(before<(prev?.goal||0))return null;
    if(!prev || before-prev.goal>20)legs.push({phase,goal:before,clearOf:prev?.strip||lane.end});
    legs.at(-1).short=strip;
    legs.push({phase:'cross',goal:after,strip});
  }
  legs.push({phase,goal:phase==='route'?lane.hold:lane.length,clearOf:legs.at(-1)?.strip||lane.end});
  return legs;
}
