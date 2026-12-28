import { isPavedSurface } from '../maps/world-airports/runways.js';

// Taxi on recorded centre lines only. Directions on either side of a junction
// have different costs: the aeroplane cannot follow a shortest path by pivoting.
const D=Math.PI/180;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const along=(r,p)=>(p.x-r.px)*r.dx+(p.z-r.pz)*r.dz;
const across=(r,p)=>(p.z-r.pz)*r.dx-(p.x-r.px)*r.dz;
const clearance=(r,p)=>Math.hypot(across(r,p),Math.max(0,-along(r,p),along(r,p)-r.length));
const offset=(r,s)=>({x:r.px+s*r.dx,z:r.pz+s*r.dz});

// Sorted frontier. An entry refers to a directed segment; revisiting an
// intersection from a different branch may make a turn feasible.
function insert(queue,item) {
  let lo=0,hi=queue.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(queue[mid].cost<item.cost)hi=mid;
    else lo=mid+1;
  }
  queue.splice(lo,0,item);
}

function network(paths,exit) {
  const nodes=new Map(), queue=[];
  // A vector tile can round two halves of a junction differently. Join
  // endpoints within 1.2 m and split a long lane at a surveyed branch.
  // A visual crossing with no mapped branch does not create a turn.
  function cell(x,z) { return x+','+z; }
  function* near(a,b,pad) {
    const x0=Math.floor((Math.min(a.x,b.x)-pad)/40),x1=Math.floor((Math.max(a.x,b.x)+pad)/40);
    const z0=Math.floor((Math.min(a.z,b.z)-pad)/40),z1=Math.floor((Math.max(a.z,b.z)+pad)/40);
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++) {
      const list=nodes.get(cell(x,z));
      if(list)yield* list;
    }
  }
  function node(p) {
    for(const n of near(p,p,1.2))if(dist(n,p)<1.2)return n;
    const key=cell(Math.floor(p.x/40),Math.floor(p.z/40));
    const n={x:p.x,z:p.z,edges:[]};
    if(!nodes.has(key))nodes.set(key,[]);
    nodes.get(key).push(n);
    return n;
  }
  const dx=Math.sin(exit.h*D),dz=-Math.cos(exit.h*D);
  function add(a,b) {
    const len=dist(a,b);
    if(len<.1)return;
    const u=(b.x-a.x)/len,v=(b.z-a.z)/len;
    const edge={b,u,v,len,best:Infinity};
    a.edges.push(edge);
    const ahead=(b.x-exit.x)*u+(b.z-exit.z)*v;
    const side=(b.x-exit.x)*v-(b.z-exit.z)*u;
    if(ahead>0 && ahead<len+2 && Math.abs(side)<2.8 && u*dx+v*dz>.94) {
      edge.best=ahead;
      insert(queue,{edge,prev:null,cost:ahead});
    }
  }
  const lines=[];
  for(const path of paths) for(let i=1;i<path.length;i++) {
    const a=node(path[i-1]),b=node(path[i]);
    if(a!==b)lines.push([a,b]);
  }
  for(const [a,b] of lines) {
    const x=b.x-a.x,z=b.z-a.z,len=Math.hypot(x,z);
    let start=a;
    if(len>3) {
      const cuts=[];
      for(const n of near(a,b,1.4)){
        const dx=n.x-a.x,dz=n.z-a.z;
        if(Math.abs(dx*z-dz*x)>1.4*len)continue;
        const d=(dx*x+dz*z)/len;
        if(d<1.2||d>len-1.2)continue;
        cuts.push({n,d});
      }
      cuts.sort((a,b)=>a.d-b.d);
      for(const {n} of cuts){add(start,n);add(n,start);start=n;}
    }
    add(start,b); add(b,start);
  }
  return queue;
}

// Return a runway whose protected pavement would be entered by this edge.
// Account for long edges with both endpoints outside the runway.
function enters(a,b,strips,margin) {
  for(const r of strips) {
    const limit=margin+r.width*.5;
    const m=across(r,a),n=across(r,b);
    if(Math.min(m,n)>limit || Math.max(m,n)<-limit)continue;
    const x=along(r,a),y=along(r,b);
    if(Math.min(x,y)>r.length+limit||Math.max(x,y)<-limit)continue;
    const u=Math.max(0,Math.min(1,-m/(n-m||1)));
    const s=x+u*(y-x);
    if(clearance(r,a)<limit || clearance(r,b)<limit || (s>=-limit && s<=r.length+limit))return true;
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

export function planTaxi(paths,exit,ends,spec,requested) {
  const choices=[];
  if(!exit || !paths?.length || !ends?.length)return null;
  const targets=ends.filter(r=>r.length>=2300 && r.width>=(spec.id==='a350'?45:35.8) && isPavedSurface(r.surface));
  if(!targets.length)return null;
  const queue=network(paths,exit);
  const margin=spec.span/2+4;
  while(queue.length) {
    const item=queue.pop(),{edge,cost}=item;
    if(cost!==edge.best)continue;
    const p=edge.b;
    for(const end of targets) {
      const s=along(end,p);
      if(s<0||s>300||Math.abs(across(end,p))>6)continue;
      const dot=edge.u*end.dx+edge.v*end.dz;
      if(dot<.54)continue;
      const station=s+Math.max(88,spec.length*2.27);
      if(end.length-station<2300)continue;
      const other=ends.filter(r=>r!==end && (!end.strip || end.strip!==r.strip));
      if(enters(p,offset(end,station),other,margin))continue;
      const path=trace(exit,item,end,station);
      if(!path)continue;
      let ok=true;
      for(let i=1;i<path.points.length;i++) {
        const a=path.points[i-1],b=path.points[i];
        if(enters(a,b,other,margin) || (b.s<path.hold && enters(a,b,[end],margin))) {ok=false;break;}
      }
      if(!ok)continue;
      const score=cost+s*1.5+120*(1-dot)+(spec.id==='a350' ? Math.max(0,2800-end.length+station)*3 : 0)
        -(requested===end.ident ? 20000 : 0);
      choices.push({path,score});
    }
    // No shortcuts across active strips. Reach the centreline only via the
    // last lead-in. Never use a runway as a parallel taxiway.
    if(ends.some(r=>clearance(r,p)<r.width*.5+6 && along(r,p)>320 && along(r,p)<r.length-320))continue;
    for(const next of p.edges) {
      const dot=next.u*edge.u+next.v*edge.v;
      if(dot<-.03)continue;
      const value=cost+next.len+220*(1-dot);
      if(value>=next.best)continue;
      next.best=value;
      insert(queue,{edge:next,prev:item,cost:value});
    }
  }
  choices.sort((a,b)=>a.score-b.score);
  return choices[0]?.path||null;
}
