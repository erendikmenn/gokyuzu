import { alignedTows } from './tow-path.js';
import { atStand } from './stands.js';
import { isPavedSurface } from '../maps/world-airports/runways.js';
import { across, along, clearance, dist, enters, insert, network, offset, otherStrips, thresholdTurn } from './taxi-graph.js';
import { blockedCrossing, departureLegs } from './arrival-legs.js';

// A runway centreline node alone does not identify the entry. Verify a
// second point on the published curve, in travel order, before using it.
function onEntry(item,bend) {
  let distance=item.edge.len;
  for(let node=item.prev;node && distance<220;node=node.prev) {
    if(dist(node.edge.b,bend)<=8)return true;
    distance+=node.edge.len;
  }
  return false;
}

function trace(exit,last,end,station) {
  const points=[];
  for(let step=last;step;step=step.prev) {
    const {x,z,edges}=step.edge.b;
    points.push({x,z,junction:edges.length>2});
  }
  points.push({x:exit.x,z:exit.z});
  points.reverse();
  // Continue on the actual runway axis to let the mains follow the nose.
  const join=along(end,points.at(-1));
  points.push(offset(end,join+(station-join)*.28),offset(end,station));
  let hold=0,length=0;
  points[0].s=0;
  for(let i=1;i<points.length;i++){
    const p=points[i],a=points[i-1];
    length+=dist(a,p);
    p.s=length;
    // Without surveyed stop bars, use an inset outside the active strip.
    // The tracked point is the nose wheel; the wing and fuselage are behind it.
    const gap=clearance(end,p),prev=clearance(end,a);
    if(gap<90 && prev>=90)hold=a.s+(90-prev)/(gap-prev)*(p.s-a.s);
  }
  if(hold<25)return null;
  return {points,hold,length,end};
}

export function planTaxi(paths,exit,ends,spec,requested,prepare) {
  if(!exit || !paths?.length || !ends?.length)return null;
  const targets=ends.filter(r=>r.departure!==false && r.length>=2300 && r.width>=(spec.id==='a350'?45:35.8) && isPavedSurface(r.surface));
  if(!targets.length)return null;
  // Prefer a direct route to the assigned runway. A shorter path to a
  // different threshold must not silently override a reachable assignment.
  const direct=search(paths,exit,ends,spec,requested,targets,false,prepare);
  if (direct && (!requested || direct.end.ident===requested)) return direct;
  const permitted=search(paths,exit,ends,spec,requested,targets,true,prepare);
  return permitted?.end.ident===requested && requested ? permitted : direct || permitted;
}

function search(paths,exit,ends,spec,requested,targets,crossings,prepare,checkStrips) {
  const choices=[];
  let retryEnd;
  const parallel=paths.find(p=>p.parallel)?.parallel;
  const queue=network(paths,[exit]);
  const margin=spec.span/2+4;
  while(queue.length) {
    const item=queue.pop(),{edge,cost}=item;
    if(cost!==edge.best)continue;
    const p=edge.b;
    for(const end of targets) {
      const s=along(end,p);
      if(s<0 || (s>300 && (!end.intersections || requested!==end.ident)) || Math.abs(across(end,p))>6)continue;
      const dot=edge.u*end.dx+edge.v*end.dz;
      if(dot<.54 && !thresholdTurn(end,edge,spec))continue;
      const station=s+Math.max(88,spec.length*2.27);
      if(end.length-station<2300)continue;
      // A later line-up needs a published departure intersection, a
      // matching surveyed curve and enough length AFTER the turn.
      let intersection;
      if(s>300) {
        const entry=end.intersections.find(e=>dist(p,e)<=8);
        if(!entry || dot<.85 || !onEntry(item,entry.bend))continue;
        const usable=Math.floor(Math.min(entry.tora-entry.minLoss,Math.min(end.length,entry.full)-station));
        if(!(usable>=2300))continue;
        intersection={name:entry.name,usable};
      }
      const other=otherStrips(ends,end);
      if(enters(p,offset(end,station),other,margin))continue;
      const path=trace(exit,item,end,station);
      if(!path)continue;
      if(intersection)path.intersection=intersection;
      if(parallel)path.parallel=parallel;
      let ok=true;
      for(let i=1;i<path.points.length;i++) {
        const a=path.points[i-1],b=path.points[i];
        if((!crossings && enters(a,b,other,margin)) || (b.s<path.hold && enters(a,b,[end],margin))) {ok=false;break;}
      }
      if(!ok)continue;
      if(crossings) {
        const legs=departureLegs(path,other,spec);
        if(!legs) {
          if(!checkStrips && requested && requested===end.ident)retryEnd=end;
          continue;
        }
        if(legs.length>1)path.legs=legs;
      }
      const score=cost+s*1.5+120*(1-dot)+(spec.id==='a350' ? Math.max(0,2800-end.length+station)*3 : 0)
        -(requested===end.ident ? 20000 : 0);
      choices.push({path,score});
    }
    // No shortcuts across active strips. Reach the centreline only via the
    // last lead-in. Never use a runway as a parallel taxiway.
    if(!crossings && ends.some(r=>clearance(r,p)<r.width*.5+6 && along(r,p)>320 && along(r,p)<r.length-320))continue;
    for(const next of p.edges) {
      const dot=next.u*edge.u+next.v*edge.v;
      if(dot<-.03)continue;
      const value=cost+next.len+220*(1-dot);
      if(value>=next.best)continue;
      if(checkStrips && blockedCrossing(item,next,checkStrips,margin))continue;
      next.best=value;
      insert(queue,{edge:next,prev:item,cost:value});
    }
  }
  choices.sort((a,b)=>a.score-b.score);
  // At parallel runways a surveyed stop bar can leave less room than
  // the nominal hold. Test candidates in order before committing to one.
  let lane=null;
  for(const {path} of choices) {
    lane=prepare ? prepare(path) : path;
    if(lane)break;
  }
  // Only retry a rejected crossing to the requested end. Preserve the
  // original alternate if no other branch passes the same hold checks.
  if(retryEnd && lane?.end.ident!==requested) {
    lane=search(paths,exit,ends,spec,requested,[retryEnd],true,prepare,otherStrips(ends,retryEnd)) || lane;
  }
  return lane || null;
}

const NO_ROUTE=0, ALTERNATE_RUNWAY=1, PREFERRED_RUNWAY=2;

// A straight run screens independent pushback choices, but a measured
// turn can lead to a runway before the straight reaches 180 m. Compare
// actual departure routes before issuing a direction to Ground.
export function choosePushback(options,usable,{apt,stop,paths,strips,spec,requested,prepare}) {
  const first=options.find(usable);
  if(!first){
    if(!stop || !apt || !strips?.length)return;
    // A longitudinal alley has no transverse tow. Only turn around
    // inside a measured apron, away from every runway's hold buffer.
    const margin=90+Math.max(spec.length,spec.span)/2+3;
    const inStrip=p=>{
      const center=atStand(p,-stop.nose);
      return strips.some(r=>clearance(r,center)<margin);
    };
    let alternate;
    for(const path of alignedTows(stop,spec,paths,apt,usable)){
      if(path.points.some(inStrip))continue;
      if(!usable(path))continue;
      const lane=planTaxi(paths,path.exit,strips,spec,requested,prepare);
      if(!lane)continue;
      if(!requested || lane.end.ident===requested)return path;
      alternate??=path;
    }
    return alternate;
  }
  const opposite=(o,ref=first)=>Math.cos((o.exit.h-ref.exit.h)*Math.PI/180)<-.5;
  const limit=Math.min(180,first.run);
  const other=options.find(o=>o.run>=limit && opposite(o) && usable(o));
  // Opposite headings and the length of a straight are only a first
  // preference. Several parallel exits can have exactly the same
  // heading, with only the farthest connected to the requested runway.
  const untested=o=>o!==first && o!==other && o.run>0;
  if(!other && !options.some(untested))return first;

  const rank=o=>{
    const lane=planTaxi(paths,o.exit,strips,spec,requested,prepare);
    if(!lane)return NO_ROUTE;
    return !requested || lane.end.ident===requested ? PREFERRED_RUNWAY : ALTERNATE_RUNWAY;
  };
  const initial=rank(first),second=other ? rank(other) : NO_ROUTE;
  let best=second>initial ? other : first;
  let score=Math.max(initial,second);
  // Further exits qualify only through a forward route with the normal
  // surface, crossing and hold checks. Never advertise a new dead end.
  if(score<PREFERRED_RUNWAY)for(const o of options){
    if(!untested(o) || !usable(o))continue;
    const value=rank(o);
    if(value>score){best=o;score=value;}
    if(score===PREFERRED_RUNWAY)break;
  }
  // Keep a genuinely different, connected direction. A physically
  // safe tow may still be used manually if no automatic path exists.
  if(initial && opposite(first,best))return [best,first];
  if(second && opposite(other,best))return [best,other];
  return best;
}
