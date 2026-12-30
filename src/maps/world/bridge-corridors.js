// Reconstruct physical decks before cutting the MVT buffer. OSM often
// represents a single crossing as many same-level ways in both directions.
function duplicate(edge,way) {
  const p=way.points,q=edge.way.points;
  if(p.length!==q.length||way.level!==edge.way.level)return false;
  for(let i=1;i<p.length;i++) {
    const a=p[i],b=q[edge.start?i:q.length-1-i];
    if(a.x!==b.x||a.z!==b.z)return false;
  }
  edge.way.width=Math.max(way.width,edge.way.width);
  return true;
}

function join(ways) {
  const nodes=new Map();
  for(const way of ways) {
    const p=way.points;
    for(const start of [true,false]) {
      const a=start?p[0]:p.at(-1),b=start?p[1]:p.at(-2);
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      const key=way.kind+':'+a.x+','+a.z;
      if(!nodes.has(key))nodes.set(key,[]);
      const ends=nodes.get(key);
      // A repeated segment would make an ordinary joint look like a fork.
      if(start && ends.some(e=>duplicate(e,way))) { way.used=true;break; }
      const edge={way,start,x:(b.x-a.x)/d,z:(b.z-a.z)/d};
      ends.push(edge);
      if(start)way.a=edge;else way.b=edge;
    }
  }
  for(const ends of nodes.values()) {
    if(ends.length<2)continue;
    for(const a of ends)for(const b of ends) {
      if(a===b)continue;
      const r=a.way,s=b.way,dot=a.x*b.x+a.z*b.z;
      if(dot>.85 || (r.level!==s.level && dot>-.55))continue;
      a.joint=(r.level+s.level)*.5;
      // Keep branch points and changes of grade as explicit anchors.
      if(ends.length===2 && dot<-.55 && r.level===s.level && Math.abs(r.width-s.width)<2) a.next=b;
    }
  }
  const out=[];
  function chain(edge) {
    const {way}=edge,points=[];
    const start={joint:edge.joint};
    let length=0,end;
    while(edge && !edge.way.used) {
      const w=edge.way;
      w.used=true;
      const p=edge.start?w.points:w.points.reverse();
      for(let i=points.length?1:0;i<p.length;i++)points.push(p[i]);
      length+=w.length;
      end=edge.start?w.b:w.a;
      edge=end.next;
    }
    out.push({points,length,start,end:{joint:end.joint},kind:way.kind,level:way.level,width:way.width});
  }
  for(const w of ways)if(!w.used && (!w.a.next||!w.b.next))chain(w.a.next?w.b:w.a);
  for(const w of ways)if(!w.used)chain(w.a); // closed loops
  return out;
}

function offset(points,px,pz,tolerance) {
  let best=Infinity,side=0,extra=0;
  for(let j=1;j<points.length;j++) {
    const a=points[j-1],b=points[j],dx=b.x-a.x,dz=b.z-a.z;
    const x=px-a.x,z=pz-a.z,d2=dx*dx+dz*dz,t=(x*dx+z*dz)/d2;
    const k=Math.min(1,Math.max(0,t)),dist=(x-k*dx)**2+(z-k*dz)**2;
    if(dist<best) {
      best=dist;side=(z*dx-x*dz)/Math.sqrt(d2);
      extra=(t<0&&j===1||t>1&&j===points.length-1)?(t-k)**2*d2:0;
    }
  }
  return best<60*60 && extra<=tolerance*tolerance?side:Infinity;
}

// Sections across a long way recover the width (and the offset of a
// one-way lane) from a mapped bridge outline. Reject flared junctions,
// transverse polygons and the wide cut at a pier.
export function section(r,distance) {
  for(let j=1;j<r.points.length;j++) {
    const a=r.points[j-1],b=r.points[j],length=Math.hypot(b.x-a.x,b.z-a.z);
    if(distance>length) { distance-=length;continue; }
    const u=(b.x-a.x)/length,v=(b.z-a.z)/length;
    return {x:a.x+u*distance,z:a.z+v*distance,u,v};
  }
}
function measure(r,outlines) {
  r.left=-r.width/2;r.right=r.width/2;
  if(!outlines.length)return;
  const sections=[.23,.5,.77].map(t=>section(r,r.length*t));
  for(const box of outlines) {
    const p=sections[1];
    if(box.level!==r.level||p.x<box.left||p.x>box.right||p.z<box.top||p.z>box.bottom)continue;
    const slices=[];
    for(const {x,z,u,v} of sections) {
      let left=-Infinity,right=Infinity,inside=false;
      for(let j=1;j<box.ring.length;j++) {
        const a=box.ring[j-1],b=box.ring[j];
        const i=(a.x-x)*u+(a.z-z)*v,k=(b.x-x)*u+(b.z-z)*v;
        if((i>0)===(k>0))continue;
        const t=i/(i-k),d=(a.z-z+t*(b.z-a.z))*u-(a.x-x+t*(b.x-a.x))*v;
        if(d>0) { right=Math.min(right,d);inside=!inside; }
        else left=Math.max(left,d);
      }
      const width=right-left;
      if(inside && width>r.width*.55 && width<51)slices.push({left,right,width});
    }
    if(slices.length<2)continue;
    slices.sort((a,b)=>a.width-b.width);
    const m=slices[slices.length-2];
    if(slices.some(s=>s!==m && Math.abs(m.width-s.width)<Math.max(2,m.width*.23))) {
      r.outline=box;
      // Retain shared ownership with the road, but an edge footway in
      // a station or plaza does not by itself locate the entire slab.
      if(r.kind==='walk' && m.width>r.width*2.5 &&
        (r.length<m.width*1.5||Math.abs(m.left+m.right)>m.width*.48))return;
      r.left=m.left;r.right=m.right;
      return;
    }
  }
}

const same=(u,v)=>u.x===v.x&&u.z===v.z;
function stacked(a,b) {
  const start=a.points[0],end=a.points.at(-1),p=b.points[0],q=b.points.at(-1);
  if(!(same(start,p)&&same(end,q)||same(start,q)&&same(end,p)))return;
  const c=section(a,a.length/2),d=section(b,b.length/2);
  if(Math.hypot(d.x-c.x,d.z-c.z)>1.5)return;
  const upper=a.level>b.level?a:b;
  upper.start.joint??=upper.level-1;
  upper.end.joint??=upper.level-1;
}

function parallel(deck,way) {
  if(deck.level!==way.level) {
    stacked(deck,way);
    return false;
  }
  // Sidewalks turn out at the abutments. Compare the interior when the
  // polygon confirms that the lanes and tracks belong to the same slab.
  if(deck.outline && deck.outline===way.outline && way.length<=deck.length*1.24) {
    const a=section(deck,deck.length/2),b=section(way,way.length/2);
    if(Math.abs(a.u*b.u+a.v*b.v)>.96 && Math.abs((b.x-a.x)*a.u+(b.z-a.z)*a.v)<deck.length*.5)return true;
  }
  if(deck.kind!==way.kind && way.kind!=='walk')return false;
  const box=deck.bounds,first=way.points[0];
  const margin=Math.max(-deck.left,deck.right)+way.width/2+12;
  if(first.x<box.left-margin||first.x>box.right+margin||
     first.z<box.top-margin||first.z>box.bottom+margin)return false;
  const p=way.points;
  const gap=way.kind==='walk'?3.5:2.5;
  const tolerance=Math.min(8,way.length*.08);
  let lo=Infinity,hi=-Infinity;
  // Endpoint agreement alone also accepts a chord across a curved way.
  for(let i=0;i<p.length*2-1;i++) {
    if(i%2 && deck.points.length===2)continue;
    const a=p[i>>1],b=p[(i+1)>>1];
    const d=offset(deck.points,(a.x+b.x)*.5,(a.z+b.z)*.5,tolerance);
    if(!Number.isFinite(d)||d<deck.left-way.width/2-gap||d>deck.right+way.width/2+gap)return false;
    lo=Math.min(lo,d);hi=Math.max(hi,d);
  }
  // A short slip lane can share a fork with the trunk and stay wholly
  // inside its slab. Its *outer parapet* must fit, not just its axis.
  // A second raised wall here would split the traffic lanes in two.
  if(way.kind==='road' && way.width<deck.width*.65 && way.length<18 &&
     way.length<deck.length*.25 && way.points.length===2 &&
     lo-way.width/2>=deck.left+.25 && hi+way.width/2<=deck.right-.25) {
    const [a,b]=way.points,p=deck.points[0],q=deck.points.at(-1);
    if(same(a,p)||same(a,q)||same(b,p)||same(b,q))return true;
  }
  // A short feeder may fan out while its centreline is still entirely
  // inside the carriageway. Keep an exit which actually leaves the slab.
  if(way.kind==='road' && way.width<deck.width*.65 && lo>=deck.left && hi<=deck.right &&
     hi-lo<way.length*.16 && Math.abs(way.length-deck.length)<deck.length*.15)return true;
  if(hi-lo>Math.min(4,way.length*.16))return false;
  if(deck.outline && lo>=deck.left-1 && hi<=deck.right+1)return true;
  const shift=(lo+hi)/2;
  // A short duplicate inside a longer way should not widen its full run.
  if(way.length<deck.length*.75)return lo>=deck.left-1 && hi<=deck.right+1;
  deck.left=Math.min(deck.left,shift-way.width/2);
  deck.right=Math.max(deck.right,shift+way.width/2);
  return true;
}

export function bounds(points) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const p of points) {
    left=Math.min(left,p.x);right=Math.max(right,p.x);
    top=Math.min(top,p.z);bottom=Math.max(bottom,p.z);
  }
  return {left,right,top,bottom};
}

export function corridors(ways,outlines) {
  const joined=join(ways),out=[];
  joined.sort((a,b)=>(a.kind==='walk')-(b.kind==='walk')||b.width-a.width||b.length-a.length);
  for(const r of joined) {
    measure(r,outlines);
    const owner=out.find(d=>parallel(d,r));
    if(owner) {
      // Keep the original ways until the cut. The next survey can
      // separate the same lanes where they diverge outside our buffer.
      if(owner.kind===r.kind)(owner.sources??=[owner.points]).push(r.points);
      continue;
    }
    r.bounds=bounds(r.points);
    out.push(r);
  }
  for(const r of out) {
    const shift=(r.left+r.right)/2;
    if(!shift) { r.width=r.right-r.left;continue; }
    const shifted=r.points.map((p,i,points)=>{
      const a=points[i-1]||p,b=points[i+1]||p;
      const k=shift/(Math.hypot(b.x-a.x,b.z-a.z)||1);
      return {x:p.x-k*(b.z-a.z),z:p.z+k*(b.x-a.x)};
    });
    // An inferred offset larger than the inside bend radius reverses a
    // segment. Fall back to the confirmed way instead of drawing a loop.
    if(shifted.some((p,i)=>{
      if(!i)return false;
      const q=shifted[i-1],x=r.points[i].x-r.points[i-1].x,z=r.points[i].z-r.points[i-1].z;
      return (p.x-q.x)*x+(p.z-q.z)*z<.12*(x*x+z*z);
    }))continue;
    r.width=r.right-r.left;
    r.points=shifted;
  }
  return out;
}
