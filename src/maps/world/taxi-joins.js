import { Box2, Vector2 } from 'three';

// Independent lines that share a surveyed vertex need the same end cut.
// Miter only a nearly straight continuation. Never bridge a positional gap
// to another line. At a fork use the most nearly opposing branch.
export function taxiJoins(paths, pads) {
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
  const edges=pads.map(([ring])=>({ring,box:new Box2().setFromPoints(ring).expandByScalar(.25)}));
  return (p, offset, width, start)=>{
    const rays=ends.get(key(p));
    if (rays?.length>1) {
      const d=new Vector2(-offset.y,offset.x).normalize();
      if (!start) d.negate();
      let best=.94, join;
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
}
