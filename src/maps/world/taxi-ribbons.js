// Build the paved strips used by game-airfield's taxi batch. Keep the
// original centre points (including tile cuts) for the routing graph.
const reversal = -.1;
function cosine(a,p,b) {
  const len = a.distanceTo(p)*b.distanceTo(p);
  return len ? ((p.x-a.x)*(b.x-p.x)+(p.y-a.y)*(b.y-p.y))/len : 1;
}

function tapered(path,tightFork) {
  let extra;
  for (let i=1; i+1<path.length; i++) {
    const dot = cosine(path[i-1],path[i],path[i+1]);
    if (dot>.998) continue;
    if (!extra) extra = new Float32Array(path.length);
    extra[i] = Math.min(2.6,92*(1-dot));
  }
  if (!extra) return {points:path};
  // Support both adjoining segments. Only taper the extra shoulder.
  for (let i=2; i+1<path.length; i++) {
    const d = path[i].distanceTo(path[i-1])*.14;
    extra[i] = Math.max(extra[i],extra[i-1]-d);
  }
  for (let i=path.length-3; i>=1; i--) {
    const d = path[i].distanceTo(path[i+1])*.14;
    extra[i] = Math.max(extra[i],extra[i+1]-d);
  }
  // On the last few metres of a curved fork, carry the bend shoulder
  // to the exact shared end. A free end or a tile cut still tapers to 0.
  if(tightFork) for(const i of [0,path.length-1]){
    const j=i?i-1:1, length=path[i].distanceTo(path[j]);
    if(length<12 && extra[j] && tightFork(path[i])) {
      extra[i]=extra[j];
    }
  }
  const points = [path[0]], extraHalfWidths = [extra[0]];
  for (let i=1; i<path.length; i++) {
    const a=path[i-1], b=path[i], d=a.distanceTo(b);
    if (d>44) {
      if (extra[i-1]) { points.push(a.clone().lerp(b,22/d)); extraHalfWidths.push(0); }
      if (extra[i]) { points.push(a.clone().lerp(b,1-22/d)); extraHalfWidths.push(0); }
    }
    points.push(b);
    extraHalfWidths.push(extra[i]);
  }
  return {points,extraHalfWidths};
}

// Beyond a right angle a clamped miter can pinch the entire taxiway.
// Two square ends alone would leave a bare wedge outside the turn.
// Emit only that sector. Its ends land exactly on the outer strip edges.
export function taxiRibbons(path, emit, sector, tightFork) {
  let start=0;
  for (let i=1; i+1<path.length; i++) {
    const a=path[i-1], p=path[i], b=path[i+1];
    if (cosine(a,p,b)>=reversal) continue;
    emit(tapered(path.slice(start,i+1),tightFork));
    const before=Math.atan2(p.y-a.y,p.x-a.x), after=Math.atan2(b.y-p.y,b.x-p.x);
    const bend=Math.atan2(Math.sin(after-before),Math.cos(after-before));
    const divisions=Math.ceil(Math.abs(bend)/(Math.PI/12));
    sector(p,before-Math.sign(bend)*Math.PI/2,bend,divisions);
    start=i;
  }
  emit(tapered(start ? path.slice(start) : path,tightFork));
}

// Slide the end towards the shared tile cut. A shallow intersection must
// shorten only the lengthwise offset. Limiting the entire vector would
// pull the edge inwards for the whole segment, including its straight.
export function cutTaxiEdge(offset,edge,width,measured) {
  const dot=edge.dot(offset)/width;
  if (Math.abs(dot)>=.66) offset.copy(edge).multiplyScalar(width/dot);
  else if (measured) {
    if (Math.abs(dot)>=.42) {
      edge.addScaledVector(offset,-dot/width);
      edge.setLength(width*Math.sqrt(1/(.66*.66)-1)*Math.sign(dot));
      offset.add(edge);
    }
    return .28;
  }
}

// Tight junctions need a little pavement inside the turn. Find true
// crossings in a sweep along X (long taxiways often have few vertices).
// Emit a tangent arc only where both arms continue beyond its ends.
// The sub-metre tolerance is for a z14 centre vertex on a through lane.
export function taxiFillets(paths,emit) {
  const segments=[],snap=.55;
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],length=a.distanceTo(b);
    if(length<8)continue;
    segments.push({a,path,length,x:(b.x-a.x)/length,y:(b.y-a.y)/length,
      lo:Math.min(a.x,b.x),hi:Math.max(a.x,b.x),
      min:Math.min(a.y,b.y),max:Math.max(a.y,b.y)});
  }
  segments.sort((a,b)=>a.lo-b.lo);
  for(let i=0;i<segments.length;i++){
    const a=segments[i];
    for(let j=i+1;j<segments.length;j++){
      const b=segments[j];
      if(b.lo>a.hi+snap)break;
      if(b.path===a.path||b.min>a.max+snap||a.min>b.max+snap)continue;
      const cross=a.x*b.y-a.y*b.x;
      if(Math.abs(cross)<.83)continue;
      const x=b.a.x-a.a.x,y=b.a.y-a.a.y;
      const t=(x*b.y-y*b.x)/cross,u=(x*a.y-y*a.x)/cross;
      if(t < -snap||t>a.length+snap||u < -snap||u>b.length+snap)continue;
      // Only a through segment or genuinely shared vertex may join.
      if(Math.min(t,a.length-t)<0 && Math.min(u,b.length-u)<0)continue;
      const cx=a.a.x+t*a.x,cy=a.a.y+t*a.y;
      for(let p=-1;p<=1;p+=2)for(let q=-1;q<=1;q+=2){
        const dot=(a.x*b.x+a.y*b.y)*p*q;
        const reach=17*(1+dot)/Math.abs(cross);
        if((p>0?a.length-t:t)<reach||(q>0?b.length-u:u)<reach)continue;
        const side=Math.sign(cross)*p*q;
        // The circle centre sits 13 + 4 m from each centreline.
        const dx=(p*a.x+q*b.x)/Math.abs(cross),dy=(p*a.y+q*b.y)/Math.abs(cross);
        emit(cx,cy,dx,dy,Math.atan2(-side*p*a.x,side*p*a.y),-side*Math.acos(-dot));
      }
    }
  }
}
