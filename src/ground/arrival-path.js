import { across, along, clearance, dist, enters, insert, network, occupies, otherStrips } from './taxi-graph.js';
import { arrivalLegs } from './arrival-legs.js';
import { atStand } from './stands.js';

const D=Math.PI/180;

function trace(nose,end,item,spec,others) {
  const points=[];
  let length=0,hold=0;
  function append(p) {
    const prev=points.at(-1),step=prev ? dist(prev,p) : 0;
    if(prev && step<.01)return;
    length+=step;
    points.push({x:p.x,z:p.z,s:length});
    if(!end || hold || !prev)return;
    // Keep even a long jet's tail outside the pavement before reporting
    // vacated. Leave room to brake and wait for Ground on the exit.
    const limit=end.width/2+spec.length+10;
    const before=clearance(end,prev),after=clearance(end,p);
    if(before<limit && after>=limit)hold=prev.s+step*(limit-before)/(after-before);
  }
  append(nose);
  for(let step=end ? item : item.prev;step;step=step.prev)append(step.edge.b);
  const final=item.origin.final;
  append(final.exit);
  const apron=length;
  if(end && (!hold || hold+25>apron))return null;
  for(let i=final.points.length-2;i>=0;i--)append(final.points[i]);
  const turn=end && (across(end,points.find(p=>p.s>=hold))>0?'right':'left');
  const lane={points,length,apron,hold:hold||length,end,turn,inbound:true,leadIn:final};
  lane.legs=arrivalLegs(lane,others,spec);
  return lane.legs && lane;
}

// Search backwards from swept, paved gate entries. The aircraft will drive
// *forward* along their nose-wheel samples. Never join across a gap, a
// disconnected apron or a different runway without an explicit hold.
export function planArrival(paths,nose,ends,spec,approaches) {
  if(!paths?.length || !ends?.length || !approaches?.length || !Number.isFinite(nose?.h))return null;
  const dx=Math.sin(nose.h*D),dz=-Math.cos(nose.h*D);
  const end=ends.find(r=>clearance(r,nose)<r.width*.5 && dx*r.dx+dz*r.dz>.96) || null;
  const margin=spec.span/2+4;
  const other=otherStrips(ends,end);
  const center=atStand(nose,spec.contacts.find(c=>c.kind==='nose').position.z);
  const occupied=other.filter(r=>enters(nose,nose,[r],margin) || occupies(r,center,spec));
  // A rollout can stop at a runway intersection. Only continue straight
  // on a positively identified landing strip, under an explicit Tower
  // crossing instruction. An aircraft on a taxiway cannot use this path.
  if(occupied.length && (!end || !end.ident || occupied.length!==1 ||
      !occupied[0].ident || dx*end.dx+dz*end.dz<Math.cos(2*D) ||
      [center,nose].some(p=>clearance(end,p)>2)))return null;
  const seeds=approaches.map(final=>({...final.exit,h:final.exit.h+180,cost:final.length,final}));
  // Always prefer a route without crossings. A second search can only
  // return a route with independently validated and separated holds.
  const lane=search(paths,seeds,nose,end,other,spec,false) || search(paths,seeds,nose,end,other,spec,true);
  return occupied.every(r=>lane?.legs[0].via?.includes(r)) ? lane : null;
}

function search(paths,seeds,nose,end,other,spec,crossings) {
  const station=end && along(end,nose),margin=spec.span/2+4;
  const dx=Math.sin(nose.h*D),dz=-Math.cos(nose.h*D);
  const queue=network(paths,seeds);
  let best=null,score=Infinity;
  while(queue.length) {
    const item=queue.pop(),{edge,cost}=item;
    if(cost!==edge.best)continue;
    const p=edge.b,prev=item.prev?.edge.b || item.origin;
    if(!end) {
      // The unused half of a long exit may still reach the runway.
      // Check only the segment ahead of the rejoining nose wheel.
      const ahead=(nose.x-prev.x)*edge.u+(nose.z-prev.z)*edge.v;
      const side=(nose.x-prev.x)*edge.v-(nose.z-prev.z)*edge.u;
      if(ahead>=-1 && ahead<=dist(prev,p)+1 && Math.abs(side)<3.5 && -edge.u*dx-edge.v*dz>.93 &&
          (crossings || !enters(nose,prev,other,margin))) {
        const value=cost-dist(nose,p);
        if(value<score){
          const lane=trace(nose,null,item,spec,other);
          if(lane){best=lane;score=value;}
        }
      }
    }
    if(cost>=score || (!crossings && enters(prev,p,other,margin)))continue;
    if(end) {
      if(enters(prev,p,[end],margin) && (clearance(end,p)>clearance(end,prev)+1 ||
          (across(end,p)*across(end,prev)<0 && clearance(end,p)>6)))continue;
      const s=along(end,p),dot=-edge.u*end.dx-edge.v*end.dz;
      if(Math.abs(across(end,p))<=6 && s>station+15 && s<end.length-10 && dot>=-.02 &&
          (crossings || !enters(nose,p,other,margin))) {
        const value=cost+s-station+175*(1-dot);
        if(value<score) {
          const lane=trace(nose,end,item,spec,other);
          if(lane) { best=lane;score=value; }
        }
      }
      // Only approach the occupied strip once, and only on its way out.
      if(clearance(end,p)<7)continue;
    }
    for(const next of p.edges) {
      const dot=next.u*edge.u+next.v*edge.v;
      if(dot<-.03)continue;
      const value=cost+next.len+220*(1-dot);
      if(value>=next.best)continue;
      next.best=value;
      insert(queue,{edge:next,prev:item,cost:value,origin:item.origin});
    }
  }
  return best;
}
