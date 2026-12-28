// Reconstruct physical decks before cutting the MVT buffer. OSM often
// represents a single crossing as many same-level ways in both directions.
function join(ways) {
  const nodes=new Map();
  for(const way of ways) {
    const p=way.points;
    for(const start of [true,false]) {
      const a=start?p[0]:p.at(-1),b=start?p[1]:p.at(-2);
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      const key=way.kind+':'+a.x+','+a.z;
      if(!nodes.has(key))nodes.set(key,[]);
      const edge={way,start,x:(b.x-a.x)/d,z:(b.z-a.z)/d};
      nodes.get(key).push(edge);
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

function offset(points,p,tolerance) {
  let best=Infinity,side=0;
  for(let j=1;j<points.length;j++) {
    const a=points[j-1],b=points[j],dx=b.x-a.x,dz=b.z-a.z;
    const x=p.x-a.x,z=p.z-a.z,d2=dx*dx+dz*dz,t=(x*dx+z*dz)/d2;
    if((t<0&&j===1&&t*t*d2>tolerance*tolerance)||
      (t>1&&j===points.length-1&&(t-1)**2*d2>tolerance*tolerance))continue;
    const k=Math.min(1,Math.max(0,t)),dist=(x-k*dx)**2+(z-k*dz)**2;
    if(dist<best) { best=dist;side=(z*dx-x*dz)/Math.sqrt(d2); }
  }
  return best<60*60?side:Infinity;
}

// Sections across a long way recover the width (and the offset of a
// one-way lane) from a mapped bridge outline. Reject flared junctions,
// transverse polygons and the wide cut at a pier.
function section(r,distance) {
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
      r.left=m.left;r.right=m.right;r.outline=box;
      return;
    }
  }
}

function parallel(deck,way) {
  if(deck.level!==way.level)return false;
  // Sidewalks turn out at the abutments. Compare the interior when the
  // polygon confirms that the lanes and tracks belong to the same slab.
  if(deck.outline && deck.outline===way.outline && way.length<=deck.length*1.24) {
    const a=section(deck,deck.length/2),b=section(way,way.length/2);
    if(Math.abs(a.u*b.u+a.v*b.v)>.96 && Math.abs((b.x-a.x)*a.u+(b.z-a.z)*a.v)<deck.length*.5)return true;
  }
  if(deck.kind!==way.kind && way.kind!=='walk')return false;
  const p=way.points;
  const gap=way.kind==='walk'?3.5:2.5;
  const tolerance=Math.min(8,way.length*.08);
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<p.length;i++) {
    const d=offset(deck.points,p[i],tolerance);
    if(!Number.isFinite(d)||d<deck.left-way.width/2-gap||d>deck.right+way.width/2+gap)return false;
    lo=Math.min(lo,d);hi=Math.max(hi,d);
  }
  if(hi-lo>Math.min(4,way.length*.16))return false;
  if(deck.outline && lo>=deck.left-1 && hi<=deck.right+1)return true;
  const shift=(lo+hi)/2;
  // A short duplicate inside a longer way should not widen its full run.
  if(way.length<deck.length*.75)return lo>=deck.left-1 && hi<=deck.right+1;
  deck.left=Math.min(deck.left,shift-way.width/2);
  deck.right=Math.max(deck.right,shift+way.width/2);
  return true;
}

export function corridors(ways,outlines) {
  const joined=join(ways),out=[];
  joined.sort((a,b)=>(a.kind==='walk')-(b.kind==='walk')||b.width-a.width||b.length-a.length);
  for(const r of joined) {
    measure(r,outlines);
    if(out.some(d=>parallel(d,r)))continue;
    out.push(r);
  }
  for(const r of out) {
    const shift=(r.left+r.right)/2;
    r.width=r.right-r.left;
    if(!shift)continue;
    r.points=r.points.map((p,i,points)=>{
      const a=points[i-1]||p,b=points[i+1]||p;
      const k=shift/(Math.hypot(b.x-a.x,b.z-a.z)||1);
      return {x:p.x-k*(b.z-a.z),z:p.z+k*(b.x-a.x)};
    });
  }
  return out;
}
