// Taxi on recorded centre lines only. Directions on either side of a junction
// have different costs: the aeroplane cannot follow a shortest path by pivoting.
const D=Math.PI/180;
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const along=(r,p)=>(p.x-r.px)*r.dx+(p.z-r.pz)*r.dz;
export const across=(r,p)=>(p.z-r.pz)*r.dx-(p.x-r.px)*r.dz;
export const clearance=(r,p)=>Math.hypot(across(r,p),Math.max(0,-along(r,p),along(r,p)-r.length));
export const offset=(r,s)=>({x:r.px+s*r.dx,z:r.pz+s*r.dz});
// Centre of the aircraft, not the tracked nose wheel. Leave room for
// the tail and wing tips even while turning across the edge of the strip.
export const occupies=(r,center,spec)=>clearance(r,center)<r.width/2+Math.max(spec.length,spec.span)/2+3;

// A measured end taxiway may meet a threshold square-on. Require a
// single unbroken straight from outside the protected strip, full truck
// clearance, and enough apron inside the surveyed pavement for the turn.
// Do not synthesize turns at arbitrary side spurs or on a backtrack.
export function thresholdTurn(r,edge,spec,inbound=false) {
  const p=edge.b, side=Math.abs(across(r,p)), s=along(r,p);
  const inset=inbound?r.length-s:s;
  if (!(r.width>=45 && inset>=5 && inset<=42 && side<5 && edge.len>=90 &&
      Math.abs(edge.u*r.dx+edge.v*r.dz)<=Math.sin(2*D))) return false;
  const halfTrack=Math.max(...spec.contacts.filter(c=>c.kind==='main').map(c=>Math.abs(c.position.x)));
  if (!Number.isFinite(halfTrack) || side+halfTrack+6>r.width/2) return false;
  const outside={x:p.x-edge.len*edge.u,z:p.z-edge.len*edge.v};
  return Math.abs(across(r,outside))>=r.width/2+Math.max(spec.span,spec.length)/2+12;
}

// Deduplicate the two threshold directions of the same physical strip.
export function otherStrips(ends,end) {
  function same(r,e) {
    return r===e || (r.strip && r.strip===e.strip) ||
      (Math.abs(r.length-e.length)<1 && Math.abs(across(r,e))<1 &&
        Math.abs(along(r,{x:e.px,z:e.pz})-r.length)<1);
  }
  const result=[];
  for(const r of ends)if(!(end && same(r,end)) && !result.some(e=>same(r,e)))result.push(r);
  return result;
}

// Sorted frontier. An entry refers to a directed segment; revisiting an
// intersection from a different branch may make a turn feasible.
export function insert(queue,item) {
  let lo=0,hi=queue.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(queue[mid].cost<item.cost)hi=mid;
    else lo=mid+1;
  }
  queue.splice(lo,0,item);
}

export function network(paths,origins) {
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
  const seeds=origins.map(p=>({...p,dx:Math.sin(p.h*D),dz:-Math.cos(p.h*D)}));
  function add(a,b) {
    const len=dist(a,b);
    if(len<.1)return;
    const u=(b.x-a.x)/len,v=(b.z-a.z)/len;
    const edge={b,u,v,len,best:Infinity};
    a.edges.push(edge);
    for(const origin of seeds) {
      if(u*origin.dx+v*origin.dz<=.94)continue;
      const ahead=(b.x-origin.x)*u+(b.z-origin.z)*v;
      const side=(b.x-origin.x)*v-(b.z-origin.z)*u;
      const cost=ahead+(origin.cost||0);
      if(ahead>0 && ahead<len+2 && Math.abs(side)<2.8 && cost<edge.best) {
        edge.best=cost;
        insert(queue,{edge,prev:null,cost,origin});
      }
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

// Clip in runway coordinates. Use the same protected rectangle when
// rejecting a taxi shortcut and when assigning a crossing clearance.
export function stripInterval(a,b,r,margin) {
  const limit=r.width/2+margin;
  let lo=0,hi=1;
  function clip(x,y,min,max) {
    if(x===y)return min<=x && x<=max;
    const u=(min-x)/(y-x),v=(max-x)/(y-x);
    lo=Math.max(lo,Math.min(u,v));
    hi=Math.min(hi,Math.max(u,v));
    return hi>lo;
  }
  if(clip(across(r,a),across(r,b),-limit,limit) &&
    clip(along(r,a),along(r,b),-limit,r.length+limit))return {lo,hi};
  return null;
}

export function enters(a,b,strips,margin) {
  for(const r of strips)if(stripInterval(a,b,r,margin))return true;
  return false;
}
