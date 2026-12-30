import { across, along, clearance, dist, enters, insert, network, occupies, offset, otherStrips, thresholdTurn } from './taxi-graph.js';
import { isPavedSurface } from '../maps/world-airports/runways.js';
import { arrivalLegs, blockedCrossing } from './arrival-legs.js';
import { crossingHolds } from './hold-position.js';
import { atStand } from './stands.js';

const D=Math.PI/180;

// Some high-speed exits follow a surveyed centre line a few metres to
// one side of the runway database axis (Sydney 16L). Only join the end
// of a tangent inside that same paved strip, with enough straight roll
// for a shallow transition and room for the outer main tyres.
function tangent(end,station,edge,dot,spec) {
  if(edge.b.edges.length!==1 || edge.len<10 || dot<Math.cos(8*D) || !isPavedSurface(end.surface))return null;
  const side=Math.abs(across(end,edge.b));
  const halfTrack=Math.max(...spec.contacts.filter(c=>c.kind==='main').map(c=>Math.abs(c.position.x)));
  if(!Number.isFinite(halfTrack) || !(side+halfTrack+4<=end.width/2))return null;
  const join=along(end,edge.b)-Math.max(2*spec.length,side*14);
  return join>station+15 ? offset(end,join) : null;
}

// The backwards search can reach the 7 m stop one sample before the
// measured exit enters the 6 m join tolerance. Follow just that last
// segment, without branching, crossing the axis or running along it.
function finishesExit(end,item,spec) {
  const {edge}=item,p=edge.b,side=across(end,p);
  if(Math.abs(side)<=6 || p.edges.length!==2 || !isPavedSurface(end.surface) ||
      along(end,p)>end.length)return false;
  const axis=e=>-e.u*end.dx-e.v*end.dz;
  return p.edges.some(next=>{
    const d=across(end,next.b);
    if(side*d<0 || Math.abs(d)>6 || next.len>spec.length)return false;
    if(axis(edge)>.96 && axis(next)>.96)return true;
    // A sampled arc (LCEN G) can be steeper than the tangent. Keep
    // three connected samples turning smoothly towards a measured
    // point on the centre line. No shortcut to the axis or a branch.
    const last=item.prev?.edge;
    const smooth=(a,b)=>a.u*b.u+a.v*b.v>Math.cos(12*D) && axis(a)<axis(b);
    return end.width>=45 && last?.b.edges.length===2 && Math.abs(d)<1 &&
      side*across(end,last.b)>side*side &&
      next.len<=15 && axis(next)>Math.cos(30*D) && smooth(last,edge) && smooth(edge,next);
  });
}

function trace(nose,end,item,spec,others,join) {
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
  if(join)append(join);
  for(let step=end ? item : item.prev;step;step=step.prev)append(step.edge.b);
  const final=item.origin.final;
  append(final.exit);
  const apron=length;
  // The aircraft must already be clear before the measured chart ends.
  // Only a swept, nearly straight entrance on a single strip may provide
  // the last part of the braking margin. Reserve 45 m for parking and
  // keep the original apron boundary for speed and crossing decisions.
  const aligned=final.kind==='aligned';
  if(end && (!hold || (!aligned && hold+25>apron)))return null;
  if(aligned && (!end || others.length))return null;
  let alignedEnd=apron;
  for(let i=final.points.length-2;i>=0;i--){
    const point=final.points[i];
    append(point);
    if(aligned){
      if(clearance(end,point)<end.width/2+spec.length+10)return null;
      if(point.s>=45)alignedEnd=length;
    }
  }
  if(aligned && hold+25>alignedEnd)return null;
  const turn=end && (across(end,points.find(p=>p.s>=hold))>0?'right':'left');
  const lane={points,length,apron,hold:hold||length,end,turn,inbound:true,leadIn:final};
  if(aligned)lane.alignedEnd=alignedEnd;
  lane.legs=arrivalLegs(lane,others,spec,nose);
  return lane.legs && lane;
}

// A measured crossing can be a single long taxi segment (KSFO 01L).
// Recover only the point where that segment crosses the landing axis.
// Never join two taxiways, infer a missing link or extend the runway.
function axisExits(paths,nose,end,spec) {
  if(!end || !isPavedSurface(end.surface))return;
  const min=along(end,nose)+spec.length,max=end.length-spec.length;
  let split;
  for(let n=0;n<paths.length;n++) {
    const line=paths[n];
    for(let i=1;i<line.length;i++) {
      const a=line[i-1],b=line[i],u=across(end,a),v=across(end,b);
      if(u*v>=0 || Math.min(Math.abs(u),Math.abs(v))<end.width/2 ||
          Math.abs(u-v)<.7*dist(a,b))continue;
      const s=along(end,a)+(along(end,b)-along(end,a))*u/(u-v);
      if(s<min || s>max)continue;
      split ??= paths.slice();
      if(split[n]===line)split[n]=line.slice();
      split[n].splice(i+split[n].length-line.length,0,offset(end,s));
    }
  }
  return split;
}

// Search backwards from swept, paved gate entries. The aircraft will drive
// *forward* along their nose-wheel samples. Never join across a gap, a
// disconnected apron or a different runway without an explicit hold.
export function planArrival(paths,nose,ends,spec,approaches,apt) {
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
  const traceLines=lines=>search(lines,seeds,nose,end,other,spec,false) || search(lines,seeds,nose,end,other,spec,true);
  let lane=traceLines(paths);
  if(!lane) {
    const split=axisExits(paths,nose,end,spec);
    if(split)lane=traceLines(split);
    if(!lane && end)lane=search(split || paths,seeds,nose,end,other,spec,false,true);
    if(!lane && other.length)lane=search(split || paths,seeds,nose,end,other,spec,true,true);
  }
  return occupied.every(r=>lane?.legs[0].via?.includes(r)) ? crossingHolds(lane,apt,spec) : null;
}

function search(paths,seeds,nose,end,other,spec,crossings,retry=false) {
  const station=end && along(end,nose),margin=spec.span/2+4;
  const dx=Math.sin(nose.h*D),dz=-Math.cos(nose.h*D);
  const queue=network(paths,seeds);
  let best=null,score=Infinity,backup=null,extra=Infinity;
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
      const perpendicular=isPavedSurface(end.surface) && thresholdTurn(end,edge,spec,true);
      if(s>station+15 && ((s<end.length-10 && dot>=-.02) || perpendicular) && (crossings || !enters(nose,p,other,margin))) {
        const value=cost+s-station+175*(1-dot);
        if(Math.abs(across(end,p))<=6) {
          if(value<score) {
            const lane=trace(nose,end,item,spec,other);
            if(lane) { best=lane;score=value; }
          }
        } else if(!best && value<extra) {
          const join=tangent(end,station,edge,dot,spec);
          const free=join && (crossings || (!enters(nose,join,other,margin) && !enters(join,p,other,margin)));
          const lane=free && trace(nose,end,item,spec,other,join);
          if(lane) { backup=lane;extra=value; }
        }
      }
      // Only approach the occupied strip once, and only on its way out.
      if(clearance(end,p)<7 && !(retry && finishesExit(end,item,spec)))continue;
    }
    for(const next of p.edges) {
      const dot=next.u*edge.u+next.v*edge.v;
      if(dot<-.03)continue;
      const value=cost+next.len+220*(1-dot);
      if(value>=next.best)continue;
      if(retry && crossings && blockedCrossing(item,next,other,margin,true))continue;
      next.best=value;
      insert(queue,{edge:next,prev:item,cost:value,origin:item.origin});
    }
  }
  return best || backup;
}
