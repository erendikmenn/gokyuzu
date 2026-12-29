// Build the paved strips used by game-airfield's taxi batch. Keep the
// original centre points (including tile cuts) for the routing graph.
const reversal = -.1;
function cosine(a,p,b) {
  const len = a.distanceTo(p)*b.distanceTo(p);
  return len ? ((p.x-a.x)*(b.x-p.x)+(p.y-a.y)*(b.y-p.y))/len : 1;
}

function tapered(path) {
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
  const points = [path[0]], extraHalfWidths = [0];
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
export function taxiRibbons(path, emit, sector) {
  let start=0;
  for (let i=1; i+1<path.length; i++) {
    const a=path[i-1], p=path[i], b=path[i+1];
    if (cosine(a,p,b)>=reversal) continue;
    emit(tapered(path.slice(start,i+1)));
    const before=Math.atan2(p.y-a.y,p.x-a.x), after=Math.atan2(b.y-p.y,b.x-p.x);
    const bend=Math.atan2(Math.sin(after-before),Math.cos(after-before));
    const divisions=Math.ceil(Math.abs(bend)/(Math.PI/12));
    sector(p,before-Math.sign(bend)*Math.PI/2,bend,divisions);
    start=i;
  }
  emit(tapered(start ? path.slice(start) : path));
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
