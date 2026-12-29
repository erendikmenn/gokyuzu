// Survey generalisation can erase narrow columns while retaining an open
// storey and the larger floor plates on either side. Require a grounded
// stack and matching rectangular outlines. Never extend elevated slabs
// to the ground, or put columns under arbitrary skybridges or balconies.
import { opaquePanel } from './city-facade.js';

function rectangle(plan,scale,half) {
  const points=plan.rings[0].slice(0,-1).map(p=>({x:(p.x-half)*scale,z:(p.y-half)*scale}));
  // A continuous wall may contain extra split points shared with a pier.
  while(points.length>4) {
    let at=-1,best=Math.min(.65,.9*scale);
    for(let i=0,n=points.length;i<n;i++) {
      const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n];
      const dx=c.x-a.x,dz=c.z-a.z;
      if((b.x-a.x)*(b.x-c.x)+(b.z-a.z)*(b.z-c.z)>=0)continue;
      const error=Math.abs((b.x-a.x)*dz-(b.z-a.z)*dx)/Math.hypot(dx,dz);
      if(error<best){at=i;best=error;}
    }
    if(at<0)return;
    points.splice(at,1);
  }
  for(let i=0;i<4;i++) {
    const a=points[i],b=points[(i+1)%4],c=points[(i+2)%4];
    const x=b.x-a.x,z=b.z-a.z,X=c.x-b.x,Z=c.z-b.z;
    const length=Math.hypot(x,z);
    if(length<5 || length>75 || x*Z-z*X<=0 ||
       Math.abs(x*X+z*Z)>.18*length*Math.hypot(X,Z))return;
    a.length=length;
  }
  return points;
}

function samePlan(a,b,tolerance) {
  return a.every(p=>b.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<=tolerance));
}

// Check only upper parts present in this tile, including the decimated
// SKY1 outlines. Its seed stores only eight bits, so never trust it alone.
// The output retains the original rank, anchor and wall heights.
export function terraceFrames(buildings,scale,half,available,x,y) {
  if(available<16||buildings.length<2)return null;
  let groups;
  for(const b of buildings) {
    if(b.base<35||b.inferred||b.rings.length!==1||b.corners<4||b.corners>10)continue;
    (groups??=new Map()).set(b.key,null);
  }
  if(!groups)return null;
  for(const b of buildings) {
    if(b.inferred||b.height<30||!groups.has(b.key))continue;
    let group=groups.get(b.key);
    if(!group)groups.set(b.key,group=[]);
    // Bound pathological inputs and ambiguous groups of skyline seeds.
    if(group.length<=16)group.push(b);
  }
  let frames=null;
  for(const g of groups.values()) {
    if(!g||g.length<2||g.length>16||!g.some(b=>!b.base))continue;
    const tolerance=Math.max(.22,Math.min(1.9,scale*1.1));
    // Only evaluate geometry for a real gap. Most multi-part buildings
    // have touching storeys. Ground, intermediate and cap may be unordered.
    g.sort((a,b)=>a.base-b.base||b.height-a.height);
    for(let i=1;i<g.length;i++) {
      const b=g[i];
      if(b.base<35||b.rings.length!==1||b.corners<4||b.corners>10)continue;
      const coincident=q=>Math.hypot(b.cx-q.cx,b.cz-q.cz)<=tolerance;
      let floor=0,ground;
      for(let m=0;m<i;m++) {
        const u=g[m];
        if(!coincident(u))continue;
        if(!u.base&&(!ground||u.height>ground.height))ground=u;
        if(u.height>floor)floor=u.height;
      }
      const rise=b.base-floor;
      if(!ground||rise<1.8||rise>28||rise>b.base*.4)continue;
      if(ground.rings.length!==1||ground.corners<4||ground.corners>10)continue;
      const corners=rectangle(b,scale,half),foot=rectangle(ground,scale,half);
      if(!corners||!foot||!samePlan(corners,foot,tolerance))continue;
      const lower=g.find(p=>p.height===floor&&coincident(p));
      if(!lower||lower.rings.length!==1||lower.corners<4||lower.corners>10)continue;
      const plate=lower===ground?foot:rectangle(lower,scale,half);
      if(!plate||!samePlan(corners,plate,tolerance))continue;
      // 262 Fifth Avenue. The two 0.265 m metal returns disappear at
      // z14. One is split around the 41st-floor opening, both continue
      // to the crown. © OpenStreetMap contributors, ODbL 1.0, ways
      // 1484826075–76 and 1484826080–83, observed 2026-12-29.
      const measured=x===4824&&y===6158&&
        (b.key===2657131607||b.style&&b.key===(2657131607&0xff000000))&&
        Math.abs(b.cx-481)<4&&Math.abs(b.cz+704)<4&&
        (floor===162&&b.base===178||floor===238&&b.base===262)&&
        corners.every(p=>p.length>=9&&p.length<16);
      const door=!!measured&&floor===162;
      const detail=measured?(door?48:32):64;
      const thick=available>=detail;
      const sides=thick?detail:16;
      const underside=available>=sides+4;
      const cost=sides+(underside?4:0);
      if(!frames)frames={items:new Map(),cost:0};
      frames.items.set(b,{corners,floor,door,measured,thick,underside});
      frames.cost+=cost;
      available-=cost;
      if(available<16)return frames;
    }
  }
  return frames;
}

// Closed vertical faces have the same winding, quantised normals, material
// and UV scale as a normal facade. The exposed underside faces downwards.
export function terraceWalls(frame,top,tint,panel,soffit) {
  const {floor:bottom,corners:p,measured,door,thick,underside}=frame;
  const colour=measured?[202,209,220]:tint;
  function side(x,z,X,Z) {
    const dx=X-x,dz=Z-z,l=Math.hypot(dx,dz);
    opaquePanel(panel,x,z,X,Z,Math.round(127*dz/l),Math.round(-127*dx/l),l,bottom,top,colour);
  }
  function rib(a,b,start,end,depth) {
    const dx=b.x-a.x,dz=b.z-a.z;
    const x=a.x+dx*start,z=a.z+dz*start,X=a.x+dx*end,Z=a.z+dz*end;
    const u=-dz*depth/a.length,v=dx*depth/a.length;
    side(x,z,X,Z);
    side(X+u,Z+v,x+u,z+v);
    if(thick) {
      side(X,Z,X+u,Z+v);
      side(x+u,z+v,x,z);
    }
  }
  if(measured||!thick) {
    const first=p[0].length+p[2].length<p[1].length+p[3].length?0:1;
    for(const i of [first,first+2]) {
      const a=p[i],b=p[(i+1)%4];
      if(door&&thick&&a.x+b.x>p[(i+2)%4].x+p[(i+3)%4].x) {
        rib(a,b,0,.37,.265);
        rib(a,b,.63,1,.265);
      } else rib(a,b,0,1,measured?.265:.45);
    }
  } else {
    const width=Math.min(.92,.28+.025*(top-bottom));
    for(let i=0;i<4;i++) {
      const a=p[i],b=p[(i+1)%4],offset=width/a.length;
      rib(a,b,offset*.3,offset*1.3,width);
    }
  }
  if(underside)soffit(p,top,colour);
}
