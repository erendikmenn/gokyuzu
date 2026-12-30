// Adjacent OpenMapTiles buffers can be rounded differently, even on the
// same bridge. Keep both raw surveys so evicting, replacing or rotating a
// tile never repeatedly averages a previously welded position.
import { layerLift, RAMP, SPAN, STATION } from './bridge-format.js';

export function endpoints(e,metres) {
  const {seams,stations:s,spans,position:p}=e.plan;
  let ends;
  for(let k=0;k<seams.length;k++) {
    if(!seams[k])continue;
    const i=(k>>1)*SPAN,first=spans[i+8]*STATION,last=(spans[i+9]-1)*STATION;
    const j=k%2?last:first,other=k%2?first:last;
    const start=j?s[j-1]*3:0;
    const dx=p[start+3]-p[start],dz=p[start+5]-p[start+2];
    let length=0;
    for(let a=first;a<last;a+=STATION)length+=Math.hypot(s[a+STATION]-s[a],s[a+STATION+1]-s[a+1]);
    // Share the shallower of two ramps when a shore is close to the cut.
    const extra=layerLift(Math.floor(seams[k]/3),length);
    const grade=length*RAMP+extra,cap=Math.min(s[j+3],s[other+3]+grade);
    ends??=new Array(seams.length);
    ends[k]={owner:e,tag:seams[k],i,j,start,grade,cap,sign:k%2?-1:1,dx,dz,width:Math.hypot(dx,dz),
      tx:e.x+.5+s[j]/metres,ty:e.y+.5+s[j+1]/metres,metres,
      x:e.anchors[j],z:e.anchors[j+1],axes:e.axes,depth:p[start+7],joint:null,best:null};
  }
  const f=e.plan.forks;
  for(let i=0;i<f?.length;i+=5) {
    const x=e.x+.5,y=e.y+.5;
    ends[f[i]].fork=[x+f[i+1]/metres,y+f[i+2]/metres,x+f[i+3]/metres,y+f[i+4]/metres];
  }
  return ends;
}

function nearest(a,e,slots,branch) {
  let best=null,score=Infinity;
  const tx=branch==null?a.tx:a.fork[branch],ty=branch==null?a.ty:a.fork[branch+1];
  for(const f of slots) {
    if(!f?.ends||f===e||Math.abs(e.y-f.y)>1)continue;
    const dx=Math.abs(e.x-f.x);
    if(dx>1&&dx!==16383||!dx&&e.y===f.y)continue;
    for(const b of f.ends) {
      if(!b||a.tag!==b.tag)continue;
      if(branch==null) {
        if(Math.max(a.width,b.width)>1.85*Math.min(a.width,b.width))continue;
      } else if(b.fork||b.next||b.width>=a.width*.84||b.width<a.width*.2||b.best&&b.best!==a)continue;
      const x=Math.abs(tx-b.tx);
      const d=Math.hypot(Math.min(x,16384-x),ty-b.ty)*a.metres;
      if(d>Math.min(branch==null?2:1.25,Math.min(a.width,b.width)*.4))continue;
      const dot=(a.dx*b.dx+a.dz*b.dz)*a.sign*b.sign/(a.width*b.width);
      if(dot>(branch==null?-.87:-.94)||d+1+dot>=score)continue;
      best=b;score=d+1+dot;
    }
  }
  return best;
}

// On an oblique cut the outer rail can be metres ahead of the other.
// Never pull a branch endpoint past its next section, even if the two
// source crossings are a perfect match.
function reaches(a,junction,dx,dz) {
  const {position,stations}=a.owner.plan,[u,v,w,t]=a.axes;
  const next=a.j+a.sign*STATION;
  const first=next?stations[next-1]*3:0;
  for(let k=first;k<=first+3;k+=3) {
    const x=position[k]-stations[a.j],z=position[k+2]-stations[a.j+1];
    const ex=a.x-junction.x+u*x+w*z,ez=a.z-junction.z+v*x+t*z;
    if((ez*dx-ex*dz)*junction.sign<=.02*junction.width)return false;
  }
  return true;
}

function connect(a,b,c) {
  const dx=a.axes[0]*a.dx+a.axes[2]*a.dz,dz=a.axes[1]*a.dx+a.axes[3]*a.dz;
  if(c&&(b.x-c.x)*dx+(b.z-c.z)*dz>0) [b,c]=[c,b];
  const prev=a.joint?.ports;
  if(prev && prev[0]===a && prev[1]===b && prev[2]===c) {
    for(const p of prev)p.next=a.joint;
    return;
  }
  const sign=-a.sign*b.sign;
  let joint;
  if(c) {
    if(!reaches(b,a,dx,dz)||!reaches(c,a,dx,dz))return;
    // One wide slab facing two separate approaches. Sample relief once
    // at the shared centre. Partition its actual face in lane-width ratio.
    joint={ports:[a,b,c],x:a.x,z:a.z,dx,dz,cap:Math.min(a.cap,b.cap,c.cap),depth:a.depth};
    const t=b.width/(b.width+c.width);
    b.offset=(t-1)*.5;c.offset=t*.5;
    b.scale=sign*t;c.scale=-a.sign*c.sign*(1-t);
    c.next=joint;
  } else {
    joint={ports:[a,b],x:(a.x+b.x)*.5,z:(a.z+b.z)*.5,cap:Math.min(a.cap,b.cap),depth:(a.depth+b.depth)*.5,
      dx:(dx+sign*(b.axes[0]*b.dx+b.axes[2]*b.dz))*.5,dz:(dz+sign*(b.axes[1]*b.dx+b.axes[3]*b.dz))*.5};
    b.offset=0;b.scale=sign;
  }
  a.offset=0;a.scale=1;
  a.next=b.next=joint;
}

function align(e,a,mesh) {
  const {joint,j,start}=a,{position,stations}=e.plan;
  const [u,v,w,t]=a.axes;
  e.anchors[j]=joint?joint.x:a.x;
  e.anchors[j+1]=joint?joint.z:a.z;
  const x=joint?joint.x+joint.dx*a.offset:a.x;
  const z=joint?joint.z+joint.dz*a.offset:a.z;
  const sx=joint?joint.dx*a.scale-u*a.dx-w*a.dz:0;
  const sz=joint?joint.dz*a.scale-v*a.dx-t*a.dz:0;
  const p=mesh.geometry.attributes.position.array;
  // Move the whole section (fascia, kerb and railing included).
  for(let k=start;k<stations[j+4]*3;k+=3) {
    const dx=position[k]-stations[j],dz=position[k+2]-stations[j+1];
    const f=(dx*a.dx+dz*a.dz)/(a.width*a.width);
    p[e.base+k]=x-mesh.position.x+u*dx+w*dz+sx*f;
    p[e.base+k+2]=z-mesh.position.z+v*dx+t*dz+sz*f;
  }
}

// Resolve once per slot change, never as part of the camera loop. Require
// mutual nearest neighbours to avoid folding parallel ramps into one deck.
export function joinSeams(slots,mesh,fit) {
  for(const e of slots)if(e?.ends)for(const a of e.ends)if(a) {
    a.next=null;a.best=nearest(a,e,slots);
  }
  for(const e of slots)if(e?.plan.forks)for(const a of e.ends) {
    if(!a?.fork||a.next)continue;
    const b=nearest(a,e,slots,0),c=nearest(a,e,slots,2);
    if(!b||!c||b===c||b.owner!==c.owner)continue;
    const ratio=(b.width+c.width)/a.width;
    if(ratio>=.7&&ratio<=1.48)connect(a,b,c);
  }
  for(const e of slots)if(e?.ends)for(const a of e.ends) {
    if(a && !a.next && a.best?.best===a && !a.best.next)connect(a,a.best);
  }
  for(const e of slots)if(e?.ends)for(const a of e.ends) {
    if(!a||a.joint===a.next)continue;
    a.joint=a.next;
    align(e,a,mesh);
    if(e.ready>a.i)fit(e,a.i,true);
  }
}

// Landmark models use a rigid local frame instead of the tile's varying
// Mercator scale. Use its convergence and terrain anchor at the cut only.
export function modelEnds(docks,utm) {
  if(!docks)return;
  const ends=[];
  for(let i=0;i<docks.length;i+=5) {
    const lon=docks[i+1],lat=docks[i+2],u=docks[i+3],v=docks[i+4];
    const [x,n]=utm.fwd(lon,lat);
    const [x0,n0]=utm.fwd(lon-.00001,lat),[x1,n1]=utm.fwd(lon+.00001,lat);
    const angle=Math.atan2(n1-n0,x1-x0),c=Math.cos(angle),s=Math.sin(angle);
    ends[docks[i]*STATION]={x,z:-n,anchor:[x+c*u+s*v,n+s*u-c*v],axes:[c,-s,s,c]};
  }
  return ends;
}
