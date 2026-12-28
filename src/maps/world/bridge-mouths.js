// A road can change from an elevated span directly to a covered way.
// Look for a shared endpoint, never a surface crossing drawn on the map.
// Coordinates here are relative to the same z14 centre as bridge-paths.
import { CLEARANCE, FOOT, RAMP } from './bridge-format.js';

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
    if(Math.max(Math.abs(entry.a.x+u*depth),Math.abs(entry.a.z+v*depth))+r.width*.5+1>=half)return;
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
    if(!edge.mouth||edge.mouth.alignment<alignment)edge.mouth={depth,lift,alignment};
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

// A covered road disappears into the ground. The survey locates its
// entrance but has no bore cross-section or hill height. Taper the lane
// into its own terrain sample, retaining the side walls either side of
// the cut. Never place an invented box or mound across the tunnel.
export function drawMouth(g,p,w,dir,mouth,detail) {
  const {vertex,quad}=g;
  const depth=mouth.depth,drop=mouth.lift+.95;
  const at=(x,y,c,t=0)=>vertex(p,x,y,c,dir*t);
  const road=0x444342,night=0x161818,wall=0x70726e,cap=0x9f9d96;
  const j=at(-w,0,road);
  at(w,0,road);at(w,-drop,night,depth);at(-w,-drop,night,depth);
  quad(0,j,j+1,j+2,j+3);
  for(const s of [-1,1]) {
    const x=s*w,outer=s*(w+.37);
    const k=at(x,FOOT,wall);
    at(x,1.09,cap);at(x,1.24-mouth.lift,cap,depth);at(x,FOOT,wall,depth);
    at(outer,FOOT,wall);at(outer,1.09,cap);at(outer,1.24-mouth.lift,cap,depth);at(outer,FOOT,wall,depth);
    quad(0,k,k+1,k+2,k+3);
    quad(0,k+4,k+7,k+6,k+5);
    quad(0,k+1,k+5,k+6,k+2);
    quad(0,k,k+4,k+5,k+1);
    quad(0,k+3,k+2,k+6,k+7);
    if(g.night&&detail) {
      const mark=(x,t)=>at(x,1.11+(.15-mouth.lift)*t/depth,0xffca76,t);
      const light=mark(x,.15);
      mark(outer,.15);mark(outer,.6);mark(x,.6);
      quad(1,light,light+1,light+2,light+3);
    }
  }
}
