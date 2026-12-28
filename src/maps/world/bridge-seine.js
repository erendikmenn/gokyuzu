// Paris: distinguish the modern single girder from neighbouring masonry
// spans. Cross-check the road name and the actual bridge footprint before
// using its opposing cutwaters. No extra map pages or landmark models.
import { FOOT } from './bridge-format.js';

const girder='Pont Saint-Louis';
const names=new Set([girder,'Pont Louis-Philippe','Pont Marie','Pont Neuf',
  'Pont Notre-Dame','Pont de la Tournelle']);

// The short pedestrian link on Île Saint-Louis ends in a DEM cell at
// river level. Use the next vertex of the continuing paved street only
// when it shares that exact node and follows the girder axis. The actual
// abutment stays at the surveyed end of the bridge.
export function quayLanding(r,roads,step,half,width) {
  for(const [edge,a,b] of [[r.start,r.points[0],r.points[1]],[r.end,r.points[1],r.points[0]]]) {
    const link=edge.approach;
    if(!link)continue;
    const u=(a.x-b.x)/r.length,v=(a.z-b.z)/r.length;
    for(const f of roads) {
      if(f.properties.class!=='minor'||f.properties.surface!=='paved')continue;
      for(const line of f.loadGeometry()) {
        if(line.length<2)continue;
        for(const [p,q] of [[line[0],line[1]],[line.at(-1),line.at(-2)]]) {
          if(Math.hypot(p.x*step-half-link.x,p.y*step-half-link.z)>.1)continue;
          const x=q.x*step-half,z=q.y*step-half;
          const dx=x-link.x,dz=z-link.z,d=Math.hypot(dx,dz);
          if(d<3||dx*u+dz*v<.99*d||Math.hypot(x-a.x,z-a.z)>24)continue;
          if(Math.max(Math.abs(x),Math.abs(z))>=half)continue;
          edge.approach={x,z,half:width*.5};
        }
      }
    }
  }
}

function cutwaters(r,a,u,v) {
  const {ring}=r.outline,n=ring.length-1;
  const sides=[[],[]];
  const across=p=>(p.z-a.z)*u-(p.x-a.x)*v;
  for(let i=0;i<n;i++) {
    const p=ring[i],d=across(p),width=Math.abs(d);
    if(width<r.width/2+1.1||width<Math.abs(across(ring[(i+n-1)%n]))||
       width<Math.abs(across(ring[(i+1)%n])))continue;
    const s=(p.x-a.x)*u+(p.z-a.z)*v;
    const margin=Math.min(10,r.length*.13);
    if(s>(r.start.seam?2:margin) && s<r.length-(r.end.seam?2:margin))sides[+(d>0)].push(s);
  }
  const piers=[];
  for(const s of sides[0])for(const t of sides[1]) {
    const center=(s+t)/2;
    if(Math.abs(s-t)<5 && !piers.some(p=>Math.abs(p-center)<8))piers.push(center);
  }
  return piers.sort((a,b)=>a-b);
}

// Preserve the two independently surveyed ends of each pier. Project
// the nearby outline into this section's frame and connect the convex
// sides under the road. This keeps the pointed and rounded tips distinct.
export function seinePier(r,p,g,detail) {
  const points=[];
  for(const q of r.outline.ring) {
    const x=q.x-p.x,z=q.z-p.z,s=x*p.nz-z*p.nx,u=x*p.nx+z*p.nz;
    if(Math.abs(s)<=5.6 && Math.abs(u)>=p.half-.25 && Math.abs(u)<p.half+7)points.push({s,u});
  }
  for(const u of [-p.half,p.half])for(const s of [-1.65,1.65])points.push({s,u});
  points.sort((a,b)=>a.s-b.s||a.u-b.u);
  function side(line) {
    const path=[];
    for(const c of line) {
      while(path.length>1) {
        const a=path.at(-2),b=path.at(-1);
        if((b.s-a.s)*(c.u-a.u)>(b.u-a.u)*(c.s-a.s))break;
        path.pop();
      }
      path.push(c);
    }
    path.pop();
    return path;
  }
  const rim=side(points).concat(side(points.reverse()));
  const {vertex,quad,triangle}=g;
  let first,prev;
  for(const {u,s} of rim) {
    const j=vertex(p,u,FOOT,0x897967,s);
    vertex(p,u,-.24,0xc0b39e,s);
    if(detail===2) {
      vertex(p,u*1.008,-.96,0x998769,s*1.025);
      vertex(p,u*1.008,-.33,0xd1c7b3,s*1.025);
    }
    if(first!=null) {
      wall(prev,j);
      if(prev!==first)triangle(1,first+1,prev+1,j+1);
    } else first=j;
    prev=j;
  }
  wall(prev,first);
  function wall(a,b) {
    quad(0,a,b,b+1,a+1);
    if(detail===2)quad(2,a+2,b+2,b+3,a+3);
  }
}

export function seine(routes,job,span,layers) {
  if(job.x<8298||job.x>8299||job.y!==5636)return;
  const layer=layers.transportation_name;
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),{name}=f.properties;
    if(f.type!==2||!names.has(name))continue;
    const scale=span/f.extent;
    for(const line of f.loadGeometry())for(const r of routes) {
      if(r.seine||!r.outline||!r.wet||r.length<45||r.points.length!==2)continue;
      const [a,b]=r.points,u=(b.x-a.x)/r.length,v=(b.z-a.z)/r.length;
      const cx=(a.x+b.x)/2+span/2,cz=(a.z+b.z)/2+span/2;
      for(let k=1;k<line.length;k++) {
        const p=line[k-1],q=line[k];
        const dx=(q.x-p.x)*scale,dz=(q.y-p.y)*scale,d=Math.hypot(dx,dz);
        if(!d || Math.abs(dx*u+dz*v)<.97*d)continue;
        const x=cx-p.x*scale,z=cz-p.y*scale,t=(x*dx+z*dz)/(d*d);
        if(t<0||t>1||Math.abs(x*dz-z*dx)>d*r.width/2)continue;
        const steel=name===girder,piers=steel?[]:cutwaters(r,a,u,v);
        if(steel||piers.length)r.seine={name,steel,piers};
        break;
      }
    }
  }
}
