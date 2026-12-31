// 25 de Abril Bridge between Alcântara (+Z) and Almada (-Z), with the bent
// viaduct on the Lisbon side. Zero is the water of the Tagus.
// Axis, spans and heights: docs/map/world-landmarks.md.
import { glow, sides, wash } from './landmark-stonework.js';
import { offset } from './bridge-bend.js';

const TOWER=506.44, ANCHOR=989.86, STEEL=1189.14, TOP=190.47;

export function abrilBridge(m,site) {
  const {box,face,beam,detail,night}=m, [south,north]=site.ends, W=site.halfWidth;
  const red=0xa9523f, shade=0x7c4136, asphalt=0x4c4d50, concrete=0xaaa59a, line=0xcfccc0, lamp=night?glow(0xffd48c):0xb9b4a6;
  wash(m,[asphalt,shade],.75,0xffd6b0,.0012);
  const [atSouth,atNorth]=site.deck;
  const road=z=>{
    if(Math.abs(z)<=ANCHOR)return 70+5*(1-(Math.min(TOWER,Math.abs(z))/TOWER)**2);
    const end=z<0?south:north,t=(Math.abs(z)-ANCHOR)/(Math.abs(end)-ANCHOR);
    return 70+((z<0?atSouth:atNorth)-70)*t*t*(3-2*t);
  };
  const bend=z=>offset(site.bend,z);
  // Unit normal of the centre line, so that the deck keeps its width.
  const at=(z,u,y=0)=>{
    const s=(bend(z+8)-bend(z-8))/16,l=Math.hypot(1,s);
    return [bend(z)+u/l,road(z)+y,z-u*s/l];
  };
  const run=(z0,z1,n,draw)=>{for(let i=0;i<n;i++)draw(z0+(z1-z0)*i/n,z0+(z1-z0)*(i+1)/n,i);};
  const slab=(a,b,w,y,h,top,side)=>{
    face(top,at(a,-w,y),at(b,-w,y),at(b,w,y),at(a,w,y));
    face(side,at(a,w,y-h),at(b,w,y-h),at(b,-w,y-h),at(a,-w,y-h));
    face(side,at(a,w,y),at(b,w,y),at(b,w,y-h),at(a,w,y-h));
    face(side,at(a,-w,y-h),at(b,-w,y-h),at(b,-w,y),at(a,-w,y));
  };
  // Stiffening truss with the road on top and the railway inside.
  const D=10.7;
  run(south,STEEL,detail?80:22,(a,b,i)=>{
    slab(a,b,W,0,1,asphalt,red);
    slab(a,b,5,-D+1.4,1,shade,shade);
    const c=(a+b)/2;
    for(const s of sides) {
      const x=s*W;
      if(!detail) {
        beam(at(a,x,-D),at(b,x,-D),.7,red);
        if(i%2===0)beam(at(a,x,-1),at(b,x,-D),.5,red);else beam(at(a,x,-D),at(b,x,-1),.5,red);
        continue;
      }
      beam(at(a,x,-D),at(b,x,-D),.55,red);
      beam(at(a,x,-1),at(c,x,-D),.38,red);beam(at(c,x,-D),at(b,x,-1),.38,red);
      beam(at(a,x,1.1),at(b,x,1.1),.12,red);
      if(i%2)continue;
      beam(at(a,x,0),at(a,x,7),.11,line);
      beam(at(a,x,7),at(a,x-s*1.6,7.2),.3,lamp);
    }
    if(detail)beam(at(a,-W,-D),at(a,W,-D),.4,red);
    if(detail&&i%2)for(const u of [-3.6,3.6])face(line,at(a,u-.12,.06),at(b,u-.12,.06),at(b,u+.12,.06),at(a,u+.12,.06));
  });
  // Concrete viaduct: road and railway one above the other on common piers.
  run(STEEL,north,detail?30:12,(a,b)=>{
    slab(a,b,W,0,2.2,asphalt,concrete);
    slab(a,b,5.4,-8.2,1.6,shade,concrete);
    if(detail)for(const s of sides) {
      beam(at(a,s*W,1),at(b,s*W,1),.12,line);
      beam(at(a,s*W,0),at(a,s*W,7),.11,line);beam(at(a,s*W,7),at(a,s*(W-1.6),7.2),.3,lamp);
    }
  });
  // Its piers stand between the houses of Alcântara.
  [1262,1344,1422.5,1500,1576,1655,1748,1832,1910,1985].forEach((d,i)=>{
    if(detail||i%2===0)for(const s of sides) {
      const [x,y,z]=at(d,s*6.6);
      box(x,-9,z,2.6,y+6.8,3.4,concrete);
    }
  });
  // Two towers with cross-braced legs on piers in the river.
  for(const s of sides) {
    const z=s*TOWER,y=road(z);
    box(0,-9,z,46,14,24,concrete,43,21);
    for(const k of sides) {
      box(k*14.6,5,z,9,6,12,concrete);
      box(k*14.6,11,z,5.4,TOP-14,7.6,red,4.2,5.4);
      box(k*14.6,TOP-3,z,5.4,3,7.4,red);
      beam([k*14.6,TOP,z],[k*14.6,TOP+4,z],.12,lamp);
    }
    const levels=[13,y-D-3,y+5,104,140,176];
    for(let i=0;i<levels.length;i++) {
      const v=levels[i];
      box(0,v,z,27,i===1?3.4:2.6,4.4,red);
      if(i===levels.length-1||i===1)continue;
      const a=v+2.6,b=levels[i+1];
      for(const f of detail?[-1.9,1.9]:[0]){beam([-12.4,a,z+f],[12.4,b,z+f],.85,red);beam([12.4,a,z+f],[-12.4,b,z+f],.85,red);}
    }
    box(0,TOP-3.4,z,27,2.6,4,red);
  }
  // Anchorages and the piers of the short spans behind them.
  for(const s of sides) {
    const y=road(s*ANCHOR);
    box(0,-9,s*(ANCHOR+3),31,y-D+8.6,18,concrete,27,15);
  }
  for(const z of [ANCHOR+99.64,STEEL,-ANCHOR-99.64])for(const s of sides)box(bend(z)+s*7.4,-9,z,4,road(z)-D+9,5,concrete);
  // The first pair of cables and the second one hung above it in 1999.
  const curve=(z,o)=>{
    const d=Math.abs(z);
    if(d<=TOWER){const t=d/TOWER,low=road(0)+2.6+o;return low+(TOP+o*.3-low)*t*t;}
    const t=(d-TOWER)/(ANCHOR-TOWER),end=road(ANCHOR)+1;
    return TOP+o*.3+(end-TOP-o*.3)*t-44*t*(1-t);
  };
  for(const s of sides)for(const o of detail?[0,4]:[1]) {
    const x=s*(W+1.1);
    for(const [a,b,n] of [[-ANCHOR,-TOWER,detail?12:4],[-TOWER,TOWER,detail?28:10],[TOWER,ANCHOR,detail?12:4]])
      run(a,b,n,(p,q)=>beam([x,curve(p,o),p],[x,curve(q,o),q],detail?.42:.6,red));
  }
  const step=detail?24.12:101.3;
  for(const s of sides)for(let i=-Math.floor(ANCHOR/step);i*step<ANCHOR;i++) {
    const z=i*step;
    if(Math.abs(Math.abs(z)-TOWER)<6)continue;
    beam([s*(W+1.1),road(z)-.8,z],[s*(W+1.1),curve(z,detail?4:1),z],detail?.14:.24,red);
  }
}
