// Geometry only. Keep the measured centre lines and the route graph intact.
// Simulate a taper through tight bends. On a long straight, two adjacent
// taxiway turns must not widen the whole intervening segment.
function turningWidths(path) {
  let extra;
  for (let i=1;i+1<path.length;i++) {
    const a=path[i-1], p=path[i], b=path[i+1];
    const len=a.distanceTo(p)*b.distanceTo(p);
    if (!len) continue;
    const dot=((p.x-a.x)*(b.x-p.x)+(p.y-a.y)*(b.y-p.y))/len;
    if (dot>.998 || dot<-.1) continue;
    if (!extra) extra=new Float32Array(path.length);
    extra[i]=Math.min(2.6,92*(1-dot));
  }
  if (!extra) return [path];
  // A broad turn needs support on both adjoining segments. Taper only
  // the extra shoulder, never the surveyed centre line.
  for(let i=2;i+1<path.length;i++){
    const d=path[i].distanceTo(path[i-1])*.14;
    extra[i]=Math.max(extra[i],extra[i-1]-d);
  }
  for(let i=path.length-3;i>=1;i--){
    const d=path[i].distanceTo(path[i+1])*.14;
    extra[i]=Math.max(extra[i],extra[i+1]-d);
  }
  const result=[path[0]], offsets=[0];
  for (let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],d=a.distanceTo(b);
    if (d>44) {
      if (extra[i-1]) {result.push(a.clone().lerp(b,22/d));offsets.push(0);}
      if (extra[i]) {result.push(a.clone().lerp(b,1-22/d));offsets.push(0);}
    }
    result.push(b);offsets.push(extra[i]);
  }
  return [result,offsets];
}

// If consecutive surveyed segments turn back on themselves, clamping the
// miter can taper the entire lane to a point. Preserve both straight widths.
export function taxiRibbons(path, emit) {
  let start=0;
  for (let i=1;i+1<path.length;i++) {
    const a=path[i-1],p=path[i],b=path[i+1];
    const dot=(p.x-a.x)*(b.x-p.x)+(p.y-a.y)*(b.y-p.y);
    if (dot<-.1*a.distanceTo(p)*b.distanceTo(p)) {
      emit(...turningWidths(path.slice(start,i+1)));start=i;
    }
  }
  emit(...turningWidths(start ? path.slice(start) : path));
}
