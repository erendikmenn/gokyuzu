import { across, along, clearance } from './taxi-graph.js';
import { sampleLane } from './taxi-driver.js';

// Clip the actual segments against the strip with room for the wings.
// A pair of endpoints on opposite sides can both be far from the runway.
function conflicts(points,r,margin) {
  const hits=[];
  const limit=r.width/2+margin;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    let lo=0,hi=1;
    function clip(x,y,min,max) {
      if(x===y)return min<=x && x<=max;
      const u=(min-x)/(y-x),v=(max-x)/(y-x);
      lo=Math.max(lo,Math.min(u,v));
      hi=Math.min(hi,Math.max(u,v));
      return hi>lo;
    }
    if(!clip(across(r,a),across(r,b),-limit,limit) ||
       !clip(along(r,a),along(r,b),-limit,r.length+limit))continue;
    const from=a.s+(b.s-a.s)*lo,to=a.s+(b.s-a.s)*hi;
    if(hits.length && from-hits.at(-1).to<.01)hits.at(-1).to=to;
    else hits.push({from,to});
  }
  return hits;
}

function crossing(lane,r,spec) {
  const {points,length,apron}=lane;
  const margin=spec.span/2+4;
  const hits=conflicts(points,r,margin);
  if(!hits.length)return [];
  if(!r.ident || hits.length!==1)return null;
  const [{from,to}]=hits;
  const at=s=>sampleLane(points,s);
  const a=at(from),b=at(to);
  // Reject a U-turn, a shallow entry down the runway, a shortcut over an
  // end cap, or a turn onto the stand that would itself occupy the strip.
  if(from<=0 || to>=apron || across(r,a)*across(r,b)>=0 ||
      Math.abs(across(r,a)-across(r,b)) < .55*(to-from) ||
      [a,b].some(p=>along(r,p)<0 || along(r,p)>r.length))return null;
  // While still following the active landing runway, its intersections
  // must be named in the original Tower clearance, before moving at all.
  if(lane.end && to<=lane.hold && [a,b].every(p=>clearance(lane.end,p)<=lane.end.width/2))
    return [{strip:r,from,via:true}];
  const nose=-spec.contacts.find(c=>c.kind==='nose').position.z;
  const safety=90+Math.max(0,spec.length/2-nose);
  let before=from,after=to;
  while(before>0 && clearance(r,at(before))<safety)before-=2;
  while(after<length && clearance(r,at(after))<r.width/2+spec.length+9)after+=2;
  if(before<=0 || after>=apron)return null;
  return [{strip:r,from,before,after}];
}

// Each leg ends at a full stop. A clearance is valid for that leg only.
// Parallel strips can leave too little room for a separate Ground segment;
// the intervening hold then belongs directly to the next Tower exchange.
export function arrivalLegs(lane,others,spec) {
  return taxiLegs(lane,others,spec,'inbound');
}

// Ground may take a departure only as far as the final hold. Entry
// onto that runway is still a separate line-up clearance.
export function departureLegs(lane,others,spec) {
  return taxiLegs({...lane,end:null,apron:lane.hold},others,spec,'route');
}

function taxiLegs(lane,others,spec,phase) {
  const events=[];
  for(const strip of others) {
    const passes=crossing(lane,strip,spec);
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
