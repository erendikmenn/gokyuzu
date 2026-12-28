// A road can change from an elevated span directly to a covered way.
// Look for a shared endpoint, never a surface crossing drawn on the map.
// Coordinates here are relative to the same z14 centre as bridge-paths.
import { BORE, CLEARANCE, FOOT, MOUTH, RAMP } from './bridge-format.js';

export function joinMouths(routes,tunnels,step,half) {
  if(!tunnels.length)return;
  const ends=new Map(),limits=new Map();
  const key=(x,z)=>Math.round((x+half)/step)*65536+Math.round((z+half)/step);
  for(const r of routes) {
    if(r.kind!=='road'||r.suspension||r.seine||r.length<8||r.width<5||r.width>31)continue;
    const p=r.points;
    for(const [edge,a,b,other] of [[r.start,p[0],p[1],r.end],[r.end,p.at(-1),p.at(-2),r.start]]) {
      if(edge.seam||edge.joint||edge.height!=null||edge.approach||other.height!=null)continue;
      const length=Math.hypot(a.x-b.x,a.z-b.z);
      if(length<.25)continue;
      const id=key(a.x,a.z);
      if(ends.has(id)){ends.set(id,null);continue;}
      ends.set(id,{edge,other,r,a,u:(a.x-b.x)/length,v:(a.z-b.z)/length});
    }
  }
  if(!ends.size)return;
  function match(a,b,width) {
    const entry=ends.get(a.x*65536+a.y);
    if(!entry)return;
    const {edge,other,r,u,v}=entry;
    const dx=(b.x-a.x)*step,dz=(b.y-a.y)*step,length=Math.hypot(dx,dz);
    if(length<7||width<r.width*.57||width>r.width*1.55)return;
    const alignment=(dx*u+dz*v)/length;
    if(alignment<.96||Math.hypot(a.x*step-half-entry.a.x,a.y*step-half-entry.a.z)>.5)return;
    // Two openings on a short covered way must never meet in its middle.
    const depth=Math.min(11,length*.42);
    if(Math.max(Math.abs(entry.a.x+dx*depth/length),Math.abs(entry.a.z+dz*depth/length))+r.width*.5+1>=half)return;
    // A level tag is not an elevation measurement. At a closely spaced
    // pair of junctions, keep the final slab within the usual ramp grade
    // instead of dropping straight from the adjacent deck to bare ground.
    const high=(other.seam?r.level:other.joint||0)*CLEARANCE;
    let lift=Math.max(0,high-r.length*RAMP);
    if(lift>1.25&&!r.wet&&other.joint&&!other.seam) {
      // A dry split immediately before the tunnel may join a much longer
      // approach at a nominal layer. Share its revised grade with every
      // arm of that same junction instead of raising the terrain entrance.
      const q=other===r.start?r.points[0]:r.points.at(-1);
      const id=key(q.x,q.z)+':'+other.joint;
      lift=1.25;
      limits.set(id,Math.min(limits.get(id)??Infinity,lift+r.length*RAMP));
    }
    if(lift>5.5)return;
    const turn=(u*dz-v*dx)/length;
    if(!edge.mouth||edge.mouth.alignment<alignment)edge.mouth={depth,lift,alignment,turn};
  }
  for(const [f,width] of tunnels)for(const line of f.loadGeometry())if(line.length>1) {
    match(line[0],line[1],width);
    match(line.at(-1),line.at(-2),width);
  }
  if(limits.size)for(const r of routes) {
    if(r.kind!=='road'||r.suspension||r.seine)continue;
    for(const [edge,q] of [[r.start,r.points[0]],[r.end,r.points.at(-1)]]) {
      if(!edge.joint||edge.seam||edge.height!=null)continue;
      const cap=limits.get(key(q.x,q.z)+':'+edge.joint);
      if(cap!=null)edge.joint=cap/CLEARANCE;
    }
  }
}

// The survey supplies the entrance and axis, not the bore height.
// Recess a dark roadway under a tapered lip. The mouth shares
// the last measured deck station, including on a fresh DEM revision.
export function drawMouth(g,p,w,dir,mouth,shaded=true) {
  // Eleven pairs, plus two reflective markers at night.
  const {vertex,quad,triangle}=g;
  const {depth,lift,alignment,turn}=mouth;
  const at=(x,y,color,t,side=0)=>vertex(p,x+dir*t*turn,y,color,dir*t*alignment,side,(p.s??0)+dir*t);
  const lip=.24*depth,inside=.79*depth;
  const floor=-.09-Math.min(.74*lift,.23*depth);
  const brow=floor+Math.min(4.2,Math.max(2.2,depth*.4));
  const pair=(x,y,color,t,side=0)=>{
    const i=at(-x,y,color,t,-side);
    at(x,y,color,t,side);
    return i;
  };
  const join=(a,b)=>quad(0,a,a+1,b+1,b);
  // Continue the measured pavement station under the lip. Its markings
  // lose direct illumination towards the recessed face, in either direction.
  const road=pair(w,0,shaded?0x242526:0x444342,0,w+(shaded?MOUTH/32:0));
  const inset=Math.min(.09,w*.1);
  const recess=pair(w-inset,floor,0x15171a,inside,w-inset+BORE/32);
  const bottom=pair(w-inset,-lift-.95,0x121519,depth);
  const back=pair(w-Math.min(.51,.18*w),brow-.26,0x262a2c,inside);
  const soffit=pair(w,brow,0x777872,lip);
  const crown=pair(w+.34,brow+.37,0x585954,lip);
  const ridge=pair(w+.44,brow+.14,0x4b5048,inside);
  const slope=pair(w+.57,-lift-.53,0x44493d,depth);
  join(road,recess);join(recess,bottom);join(recess,back);
  join(back,soffit);join(soffit,crown);join(crown,ridge);join(ridge,slope);
  const start=pair(w+.34,FOOT,0x616461,0);
  const rail=pair(w+.34,1.09,0x9f9d96,0);
  const end=pair(w+.57,FOOT,0x65685f,depth);
  for(let s=0;s<2;s++) {
    quad(0,start+s,rail+s,crown+s,end+s);
    quad(0,end+s,crown+s,ridge+s,slope+s);
    quad(0,road+s,recess+s,back+s,soffit+s);
    triangle(0,road+s,soffit+s,rail+s);
    triangle(0,rail+s,soffit+s,crown+s);
    triangle(0,road+s,rail+s,start+s);
    if(g.night) {
      const side=s?1:-1;
      const marker=(x,y)=>at(side*(w-x),brow+y,0xffca76,lip-.07);
      const j=marker(.23,.05);
      marker(1.21,.05);marker(1.21,.28);marker(.23,.28);
      quad(1,j,j+1,j+2,j+3);
    }
  }
}
