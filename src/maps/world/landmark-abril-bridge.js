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
  // Ships have 70 m under the truss, not under the road: 82 m at the towers and
  // highest in mid-river. The ends leave the curve at its own slope.
  const road=z=>{
    if(Math.abs(z)<=ANCHOR)return 85.7-14.2*(z/ANCHOR)**2;
    const l=Math.abs(z<0?south:north)-ANCHOR,t=(Math.abs(z)-ANCHOR)/l;
    return 71.5+((z<0?atSouth:atNorth)-71.5)*t*t*(3-2*t)-28.4/ANCHOR*l*t*(1-t)**2;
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
  [1262,1344,1422.5,1500,1576,1655,1746,1832,1910,1985].forEach((d,i)=>{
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
    box(0,y-D-3.6,z,27,3.4,4.4,red);
    // Two crosses below the deck and three above it, with nothing between them.
    for(const [a,b] of [[17,40],[44,67],[105,127],[132,154],[159,181]])
      for(const f of detail?[-1.9,1.9]:[0]){beam([-12.4,a,z+f],[12.4,b,z+f],.85,red);beam([12.4,a,z+f],[-12.4,b,z+f],.85,red);}
    box(0,TOP-3.4,z,27,2.6,4,red);
  }
  // The side spans end at steel portals that carry the cables above the road.
  const SADDLE=road(ANCHOR)+5.4;
  for(const s of sides) {
    const z=s*ANCHOR,y=road(z)-D-1.4;
    for(const k of sides) {
      box(k*12.9,-9,z,7,13,8,concrete);
      box(k*12.9,4,z,2.6,SADDLE-4,3.4,red);
      beam([-11.6,k>0?6:y,z],[11.6,k>0?y/2+2:y/2+4,z],.6,red);beam([11.6,k>0?6:y,z],[-11.6,k>0?y/2+2:y/2+4,z],.6,red);
    }
    box(0,y,z,23.2,1.3,2.6,red);box(0,SADDLE-1.5,z,23.2,1.2,2,red);
  }
  // Behind them: one more steel pier to the north, then the concrete ends.
  for(const s of sides)box(s*10.3,-9,ANCHOR+99.64,2.4,road(ANCHOR+99.64)-D+8.7,2.4,red);
  box(0,-9,STEEL+6,29.5,road(STEEL)-D+8.4,12,concrete);
  box(0,-9,-ANCHOR-118,30,road(-ANCHOR-118)+7.7,36,concrete);
  // The first pair of cables and the second one hung above it in 1999.
  const curve=(z,o)=>{
    const d=Math.abs(z);
    if(d<=TOWER){const t=d/TOWER,low=road(0)+2.6+o;return low+(TOP+o*.3-low)*t*t;}
    const t=(d-TOWER)/(ANCHOR-TOWER),end=SADDLE+.2;
    return TOP+o*.3+(end-TOP)*t-92*t*(1-t);
  };
  for(const s of sides)for(const o of detail?[0,4]:[1]) {
    const x=s*(W+1.1);
    for(const [a,b,n] of [[-ANCHOR,-TOWER,detail?12:4],[-TOWER,TOWER,detail?28:10],[TOWER,ANCHOR,detail?12:4]])
      run(a,b,n,(p,q)=>beam([x,curve(p,o),p],[x,curve(q,o),q],detail?.42:.6,red));
    // Down through the truss to the anchorages.
    for(const [z,y] of [[STEEL+4,32],[-ANCHOR-104,54]])beam([x,curve(ANCHOR,o),Math.sign(z)*ANCHOR],[x,y+o*.3,z],detail?.42:.6,red);
  }
  const step=detail?24.12:101.3;
  for(const s of sides)for(let i=-Math.floor(ANCHOR/step);i*step<ANCHOR;i++) {
    const z=i*step;
    if(Math.abs(Math.abs(z)-TOWER)<6)continue;
    beam([s*(W+1.1),road(z)-.8,z],[s*(W+1.1),curve(z,detail?4:1),z],detail?.14:.24,red);
  }
}
