// Section drawings for pointed openings and lead-clad domes. A half
// dome is swept through 180 degrees around a wall normal, not scaled flat.
import { glow, tau, wall } from './landmark-architecture.js';

export const lead=0x566776, gold=0xd3a446, ivory=0xf0e9d7, cutStone=0xd6cbbb;
export const windowLight=m=>m.night?glow(0xffc36a):0x3d505c;

export function ogive(m,p,u,y,w,h,d,col) {
  const r=w/2;
  const a=p(u-r,y,d),b=p(u+r,y,d);
  const c=p(u+r,y+h-r*1.21,d),f=p(u-r,y+h-r*1.21,d);
  const e=p(u,y+h,d);
  m.face(col,a,b,c,f);
  m.face(col,f,c,e);
  m.face(col,c,p(u+.76*r,y+h-.61*r,d),e);
  m.face(col,f,e,p(u-.76*r,y+h-.61*r,d));
}

export function domeCap(m,x,y,z,r,h,n,rows,colour=lead,halfAngle=null,ribs=0) {
  const angle=i=>halfAngle===null?tau*i/n:halfAngle+Math.PI*(i/n-.5);
  const arc=j=>{
    const a=Math.PI*.5*j/rows;
    return Array.from({length:n+1},(_,i)=>[x+r*Math.cos(a)*Math.sin(angle(i)),
      y+h*Math.sin(a),z+r*Math.cos(a)*Math.cos(angle(i))]);
  };
  const tip=[x,y+h,z];
  let a=arc(0);
  for(let j=1;j<=rows;j++) {
    const b=j===rows?null:arc(j);
    for(let i=0;i<n;i++) {
      if(b)m.face(colour,a[i],a[i+1],b[i+1],b[i]);
      else m.face(colour,a[i],a[i+1],tip);
      if(ribs&&i%ribs===0)m.beam(a[i],b?b[i]:tip,.069,0x9aa6ab);
    }
    a=b;
  }
}

export function drum(m,x,y,z,r,h,n,colour,windowWidth=0,halfAngle=null) {
  const angle=i=>halfAngle===null?tau*i/n:halfAngle+Math.PI*(i/n-.5);
  const at=(i,v)=>[x+r*Math.sin(angle(i)),v,z+r*Math.cos(angle(i))];
  for(let j=0;j<n;j++) {
    m.face(colour,at(j,y),at(j+1,y),at(j+1,y+h),at(j,y+h));
    if(!windowWidth)continue;
    const a=angle(j+.5), u=Math.sin(a),v=Math.cos(a);
    const p=wall(x,z,u,v),d=r*Math.cos((angle(1)-angle(0))/2);
    ogive(m,p,0,y+.115*h,windowWidth,.8*h,d+.039,windowLight(m));
  }
}

export function alem(m,x,y,z,h) {
  const goldLeaf=m.night?glow(0xffd679):gold;
  m.tower(x,y-.076,z,h*.084,h+.076,.03,goldLeaf,5);
  if(!m.detail)return;
  m.tower(x,y+.24*h,z,h*.131,.19*h,.07*h,goldLeaf,6);
  for(const s of [-1,1]) {
    const a=[x+s*.174*h,y+.885*h,z], b=[x+s*.14*h,y+h*1.06,z];
    m.beam([x,y+.77*h,z],a,h*.032,goldLeaf);
    m.beam(a,b,h*.027,goldLeaf);
  }
}
