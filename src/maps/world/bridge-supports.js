// Generic pier spacing is an estimate. Slide a support within its bay to
// clear mapped roads below it. The small lookup covers only the candidate
// pier positions in this tile, never a second copy of the street network.
import { section } from './bridge-corridors.js';

function near(px,pz,x,z,u,v,radius) {
  const dx=u-x,dz=v-z,a=px-x,b=pz-z;
  const t=Math.min(1,Math.max(0,(a*dx+b*dz)/(dx*dx+dz*dz||1)));
  return (a-t*dx)**2+(b-t*dz)**2<radius*radius;
}

export function supports(routes) {
  const rows=[];
  let cells,highest=0,x0=20,x1=-20,z0=20,z1=-20;
  for(const r of routes) {
    if(r.seine||r.suspension)continue;
    const count=Math.round(r.length/(r.wet?95:52));
    if(count<2)continue;
    highest=Math.max(highest,r.level);
    const bay=r.length/count,step=Math.min(9,bay*.145);
    r.piers=[];
    for(let i=1;i<count;i++) {
      const s=i*bay,{x,z}=section(r,s);
      // Even at the equator a z14 tile is less than 40 cells wide.
      const iCell=Math.floor(x/64),jCell=Math.floor(z/64);
      x0=Math.min(x0,iCell);x1=Math.max(x1,iCell);
      z0=Math.min(z0,jCell);z1=Math.max(z1,jCell);
      const key=(iCell+20)*40+jCell+20;
      cells??=new Array(1600);
      const pier={x,z,s,step,r,foot:Math.hypot(Math.max(.65,r.width*.185),1.05)+.45};
      (cells[key]??=[]).push(pier);
      rows.push(pier);
    }
  }
  if(!rows.length)return;

  function segment(x,z,u,v,width,level) {
    const pad=width/2+30;
    const i0=Math.max(x0,Math.floor((Math.min(x,u)-pad)/64)),i1=Math.min(x1,Math.floor((Math.max(x,u)+pad)/64));
    const j0=Math.max(z0,Math.floor((Math.min(z,v)-pad)/64)),j1=Math.min(z1,Math.floor((Math.max(z,v)+pad)/64));
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++) {
      const group=cells[(i+20)*40+j+20];
      if(!group)continue;
      for(const p of group) {
        if(level>=p.r.level)continue;
        const radius=p.foot+width/2;
        const reach=Math.max(p.foot+2*p.step,p.r.width/2+5);
        if(!near(p.x,p.z,x,z,u,v,reach+width/2))continue;
        (p.obstacles??=[]).push(x,z,u,v,radius);
      }
    }
  }

  if(highest>1)for(const r of routes) {
    if(r.level>=highest)continue;
    for(let j=1;j<r.points.length;j++) {
      const a=r.points[j-1],b=r.points[j];
      segment(a.x,a.z,b.x,b.z,r.width,r.level);
    }
  }

  function resolve() {
    for(const p of rows) {
      const {r,s,obstacles}=p;
      if(!obstacles) { r.piers.push(s);continue; }
      function clear(x,z,foot=p.foot) {
        for(let j=0;j<obstacles.length;j+=5) {
          const radius=obstacles[j+4]-p.foot+foot;
          if(near(x,z,obstacles[j],obstacles[j+1],obstacles[j+2],obstacles[j+3],radius))return false;
        }
        return true;
      }
      let placed=false;
      for(const shift of [0,1,-1,2,-2]) {
        const d=s+p.step*shift,{x,z}=shift?section(r,d):p;
        if(!clear(x,z))continue;
        r.piers.push(d);placed=true;
        break;
      }
      // A road can run under the entire elevated route. Use a portal
      // only if there is room for both legs outside the carriageway.
      if(placed||r.width>30||r.level===1&&(r.wet||r.kind==='walk'))continue;
      const {u,v}=section(r,s);
      for(const margin of [2.1,.5,3.5]) {
        const w=r.width/2+margin;
        if(!clear(p.x-v*w,p.z+u*w,1.5)||!clear(p.x+v*w,p.z-u*w,1.5))continue;
        (r.portals??=new Map()).set(s,w);
        r.piers.push(s);placed=true;
        break;
      }
      // A parallel street can block an entire shoulder. Look for a seat
      // under the other half of the slab for a narrow hammerhead pier.
      if(placed||r.width<9||r.length<140)continue;
      for(const t of [.16,-.16,.24,-.24,.33,-.33]) {
        const offset=r.width*t;
        if(!clear(p.x-v*offset,p.z+u*offset,2))continue;
        (r.offsets??=new Map()).set(s,offset);
        r.piers.push(s);
        break;
      }
    }
  }
  return {segment,resolve};
}
