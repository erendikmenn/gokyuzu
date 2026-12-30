import { Box2, Vector2 } from 'three';

// Independent lines that share a surveyed vertex need the same end cut.
// At measured bends also join unambiguous turns. Never bridge a gap
// to another line. At a fork use the most nearly opposing branch.
export function taxiJoins(paths, pads, measured=false) {
  const ends=new Map();
  const key=p=>p.x+','+p.y;
  function add(a,b) {
    const k=key(a);
    if (!ends.has(k)) ends.set(k,[]);
    ends.get(k).push(new Vector2().subVectors(b,a).normalize());
  }
  for (const path of paths) if (path.length>1) {
    add(path[0],path[1]);
    add(path.at(-1),path.at(-2));
  }
  if (measured) for (const path of paths) for (let i=1;i+1<path.length;i++) {
    const rays=ends.get(key(path[i]));
    if (rays) rays.through=true;
  }
  const edges=pads.map(([ring])=>({ring,box:new Box2().setFromPoints(ring).expandByScalar(.25)}));
  const join=(p, offset, width, start)=>{
    const rays=ends.get(key(p));
    if (rays?.length>1) {
      const d=new Vector2(-offset.y,offset.x).normalize();
      if (!start) d.negate();
      let best=measured ? (rays.length===2 ? -.08 : .70) : .94, join;
      for (const v of rays) {
        const dot=d.dot(v);
        if (dot>best) {join=v;best=dot;}
      }
      if (join) {
        d.add(join).normalize();
        const side=new Vector2(d.y,-d.x);
        offset.copy(side.multiplyScalar(width*width/side.dot(offset)));
      }
      return;
    }
    // A T that terminates exactly on an existing centre vertex gets
    // a short lap inside the crossing. Never extend an isolated tip.
    if (rays?.through) return .44;
    // A line can stop on the apron border. Align its cap with the
    // measured edge, keeping the original centre and normal width.
    for (const {ring,box} of edges) if (box.containsPoint(p)) {
      for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const a=ring[j],b=ring[i],x=b.x-a.x,y=b.y-a.y,len=Math.hypot(x,y);
        const u=p.x-a.x,v=p.y-a.y;
        if (len<2*width || Math.abs(x*v-y*u)>.25*len) continue;
        const t=(x*u+y*v)/len;
        const dot=(x*offset.x+y*offset.y)/(len*width);
        if (Math.abs(dot)<.94 || Math.min(t,len-t)<width/Math.abs(dot)) continue;
        offset.set(x,y).multiplyScalar(width/(len*dot));
        return;
      }
    }
  };
  // Two nearly parallel legs can end together on a third lane. At that
  // point neither can supply a miter to the other leg.
  join.tightFork=p=>{
    const rays=ends.get(key(p));
    return rays?.length===2 && rays[0].dot(rays[1])>.80;
  };
  return join;
}

// Clip each segment to the field's physical extent. Preserve the original
// endpoints by identity for tile seams. A later field must render only
// the portion outside the earlier owner's disk, without losing its route.
export function clipTaxi(points,radius,cx=0,cy=0,exterior=false) {
  const runs=[], r2=radius*radius;
  if (!(radius>0)) return runs;
  let run;
  function keep(a,b,from,to) {
    if (to<=from || (to-from)**2*a.distanceToSquared(b)<1e-10) return;
    const start=from===0 ? a : a.clone().lerp(b,from);
    if (run?.at(-1)!==start) runs.push(run=[start]);
    run.push(to===1 ? b : a.clone().lerp(b,to));
  }
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i];
    const x=a.x-cx,y=a.y-cy, u=b.x-a.x,v=b.y-a.y,len=u*u+v*v;
    if(!len)continue;
    const inside=x*x+y*y<=r2, ends=(b.x-cx)**2+(b.y-cy)**2<=r2;
    if(inside&&ends){
      if(!exterior)keep(a,b,0,1);
      continue;
    }
    // Even two exterior points can straddle a visible segment. Never
    // join two intervals across a gap or extend beyond the original way.
    const cross=x*v-y*u, det=r2*len-cross*cross;
    if(det<=0){
      if(exterior)keep(a,b,0,1);
      continue;
    }
    const mid=-x*u-y*v, half=Math.sqrt(det);
    const lo=inside ? 0 : Math.max(0,(mid-half)/len);
    const hi=ends ? 1 : Math.min(1,(mid+half)/len);
    if(!exterior)keep(a,b,lo,hi);
    else if(hi<=lo)keep(a,b,0,1);
    else { keep(a,b,0,lo); keep(a,b,hi,1); }
  }
  return runs;
}
