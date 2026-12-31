// Surveyed outlines only. As in city_prep and city_towers_osm, infer small
// mechanical rooms and rooftop units on flat buildings. Adaptive positions
// must clear every perimeter and never cross a courtyard or a party wall.
function clearance(x,z,p) {
  let hit=false,d2=Infinity;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2) {
    const ax=p[j],az=p[j+1],bx=p[i],bz=p[i+1];
    if((az>z)!==(bz>z)&&x<ax+(bx-ax)*(z-az)/(bz-az))hit=!hit;
    const ux=bx-ax,uz=bz-az,vx=x-ax,vz=z-az;
    const t=Math.max(0,Math.min(1,(ux*vx+uz*vz)/Math.max(.001,ux*ux+uz*uz)));
    const dx=vx-ux*t,dz=vz-uz*t;
    d2=Math.min(d2,dx*dx+dz*dz);
  }
  return hit?Math.sqrt(d2):0;
}
// Corrugations, membrane seams and rooftop units share the longest
// exterior wall. Interior courtyard edges cannot change the roof bearing.
export function roofAxis(out,flat,corners=flat.length/2) {
  let edge=0,dx=1,dz=0;
  for(let i=0,j=corners*2-2;i<corners*2;j=i,i+=2) {
    const u=flat[i]-flat[j],v=flat[i+1]-flat[j+1],d=u*u+v*v;
    if(d>edge){edge=d;dx=u;dz=v;}
  }
  const length=Math.sqrt(edge)||1;
  const sign=dx<0||dx===0&&dz<0?-1:1;
  out.length=length;out.ux=sign*dx/length;out.uz=sign*dz/length;
}

export function roofPlan(out,flat,b,style,index,limit,axis) {
  if(out.length>=limit*8||b.base||b.height<=8||b.area<250||b.area>32000||
    flat.length>96||style.wall.name==='parking'||style.roof.name==='roof_tile'||style.roof.regional||
    style.roof.name==='roof_shingle'||b.tags?.['roof:shape']&&b.tags['roof:shape']!=='flat')return;
  const {ux,uz,length}=axis,yaw=Math.atan2(uz,ux);
  const {key,height,cx,cz}=b;
  // Every point of the rectangle must fit inside the inscribed circle.
  // Leave at least a metre of uninterrupted perimeter around equipment.
  let room=clearance(cx,cz,flat)-1.5;
  const tower=height>=30;
  const size=Math.min(tower?10:3.2,Math.sqrt(b.area)*(tower?.22:.12));
  let x=cx,z=cz;
  if(room<size) {
    const shift=Math.min(length*.19,7.5);
    for(const delta of [shift,-shift]) {
      const a=cx+ux*delta,c=cz+uz*delta;
      const r=clearance(a,c,flat)-1.5;
      if(r>room){x=a;z=c;room=r;}
    }
  }
  if(room<1.45)return;
  // Factories with a broad, clear roof can take parallel rooflights.
  // Their outermost corner lies within sqrt(.64²+.59²) of the free
  // radius. A narrow wing or irregular roof keeps the smaller housings.
  if(!tower&&style.ground?.name==='gf_warehouse'&&b.area>=1200&&room>=8&&key%4!==0) {
    const rows=Math.min(5,1+Math.floor(room/6),limit-out.length/8);
    const interval=Math.min(9,room/Math.max(1,rows-1));
    const width=Math.min(22,room*1.28),depth=Math.min(2.4,room*.18);
    for(let i=0;i<rows;i++) {
      const delta=interval*(i-(rows-1)*.5);
      out.push(index,x-uz*delta,z+ux*delta,height,yaw,width,depth,.54);
    }
    return;
  }
  const radius=Math.min(room,size*(.8+(key&31)*.01));
  const width=radius*1.58,depth=radius*(.78+((key>>>8)&31)*.013);
  const rise=tower?Math.min(4.5,1.8+width*.22):1.1+((key>>>17)&255)/250;
  out.push(index,x,z,height,yaw,width,depth,rise);
  // Keep the SF limit by floor area and the worker's shared instance
  // ceiling. Each additional unit fits in its own 2.1 m radius circle.
  const count=Math.min(tower?4:3,Math.floor(b.area/350),(key>>>16)%4+1);
  const shift=radius+2.75;
  if(room<shift+2.1)return;
  const first=(key>>>8)&3;
  for(let k=0;k<count&&out.length<limit*8;k++) {
    const direction=(first+k)&3,sign=direction&2?-1:1;
    const u=direction&1?-uz:ux,v=direction&1?ux:uz;
    out.push(index,x+sign*u*shift,z+sign*v*shift,height,yaw,3.4,2.3,1.55);
  }
}
