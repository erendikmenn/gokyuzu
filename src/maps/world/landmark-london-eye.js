// London Eye. The glazed capsules stay level around a 64-chord open rim.
// Local +Z points inland, along the spindle toward the two backstay anchors.
import { glow, pipe, sides, tau } from './landmark-architecture.js';

const white=0xf2f6f5, steel=0xc1ccd0, navy=0x324e5d, red=0xe12d22;
const hubY=69;
function rim(i,r,z) {
  const a=tau*i/64;
  return [r*Math.sin(a),hubY+r*Math.cos(a),z];
}

function capsule(m,i) {
  const {face,beam,detail,night}=m;
  const [x,y]=rim(i,135-hubY-2.2*1.043,0), n=detail?10:6;
  const colour=night?glow(i===6?0xfe392d:0x8cc8fc):i===6?red:0x80b8ce;
  const hoop=(z,r)=>Array.from({length:n},(_,j)=>{
    const a=tau*(j+.5)/n;
    return [x+2.02*r*Math.cos(a),y+2.2*r*Math.sin(a),z];
  });
  if(!detail) {
    const a=hoop(-3.54,1.043), b=hoop(3.54,1.043);
    m.skin(a,b,colour);
    for(let j=2;j<n;j++)face(colour,a[0],a[j],a[j-1]);
    beam(rim(i,59.8,0),[x,y,0],.41,steel);
    return;
  }
  const rings=[[-4.12,.32],[-3.53,.77],[-2.12,1],[2.12,1],[3.53,.77],[4.12,.32]]
    .map(([z,r])=>hoop(z,r));
  for(let j=0;j<n;j++) {
    const k=(j+1)%n;
    for(let b=0;b<rings.length-1;b++) {
      const a=rings[b],c=rings[b+1];
      const col=j===6||j===7?navy:j===1||j===2?white:i===6?red:b===0||b===4?0x557681:colour;
      face(col,a[j],a[k],c[k],c[j]);
    }
  }
  for(const s of sides) {
    const end=rings[s>0?5:0],tip=[x,y,4.24*s];
    for(let j=0;j<n;j++) {
      const k=(j+1)%n;
      face(steel,tip,end[s>0?j:k],end[s>0?k:j]);
    }
    const mount=i===6?red:white;
    m.skin(hoop(s*1.32-.15,1.043),hoop(s*1.32+.15,1.043),mount,false);
    beam(rim(i,60,s*2.46),[x,y,s*1.32],.22,mount);
    // Equatorial glazing bars along the long axis.
    beam([x+s*2.02,y,-2.34],[x+s*2.02,y,2.34],.07,navy);
  }
}

function supports(m) {
  const {box,beam,night,detail,tower}=m;
  const light=night?glow(0xf53432):white;
  const n=detail?12:6;
  pipe(m,[0,hubY,-5.15],[0,hubY,5.05],2.09,white,n);
  pipe(m,[0,hubY,5.04],[0,hubY,18.85],1.51,steel,n,.98);
  for(const s of sides) {
    const x=12.6*s;
    pipe(m,[x,1.7,36.5],[0,hubY,6.7],1.33,light,n,1.01);
    // The DEM climbs from the water to the embankment. Extend the metal
    // supports into their stone plinths without distorting the axle.
    tower(x,-6,36.5,2.26,9.82,1.84,steel,n);
    const foot=6*s;
    box(foot,-5,52,7.2,9.17,10.51,0xa5a09c);
    beam([foot,3.4,52],[0,hubY,18.6],.25,steel);
    if(!detail)continue;
    for(const j of [-1,1]) {
      beam([foot+j*1.1,3.65,51.7],[j*.32,hubY,18.17],.14,navy);
      beam([foot+j*1.1,3.65,53.1],[j*.32,hubY,17.2],.14,navy);
    }
    for(const z of [3.64,4.79])pipe(m,[0,hubY,s*z],[0,hubY,s*(z+.27)],2.56,steel,16);
    for(let j=0;j<16;j++) {
      const p=rim(j*4,2.42,s*4.1);
      beam(p,[p[0],p[1],s*5.01],.14,navy);
    }
  }
  if(detail) {
    pipe(m,[0,hubY,-5.1],[0,hubY,-5.65],1.53,steel,16,1.18);
    pipe(m,[0,hubY,-5.58],[0,hubY,-5.77],.88,navy,12);
    box(0,66.17,11,3.6,.4,12.7,navy);
  }
}

function pier(m) {
  const {box,beam,detail}=m;
  box(-1.2,.86,9.76,61,1.15,6.05,steel);
  for(const s of sides) {
    box(s*25,-6,.77,6.55,10.87,12.69,0xa8aaae);
    box(s*25,-6,9.7,6.5,8.3,6,steel);
    if(detail) {
      for(const z of [-4.7,4.77]) {
        box(s*24.62,4.8,z,7.8,.5,1.37,navy);
        for(let i=-2;i<=2;i++)box(s*24.62+i*1.53,5.21,z,1.41,.79,.95,red);
      }
      for(let i=-2;i<=2;i++)box(10.47*s+i*1.62,-4,5.68,.69,8.8,1.15,navy);
      beam([-30.78,5.34,9.75+s*2.75],[29.11,5.34,9.75+s*2.75],.14,white);
    }
  }
  if(!detail)return;
  box(0,.89,5.22,40,1,3.13,white);
  // Narrow glazed loading canopy. No slab across the river.
  for(let k=-5;k<=5;k++) {
    const x=5.37*k;
    box(x-1.24,5.2,9.7,5.35,.12,5.72,0x9bbbc8);
    beam([x-3.92,1.78,11.77],[x-3.92,5.38,11.77],.17,white);
    beam([x-3.92,5.39,6.94],[x-3.92,5.39,12.65],.13,steel);
  }
}

export function londonEye(m) {
  const {beam,night,detail}=m;
  const outer=night?glow(0xf33330):white;
  const inner=night?glow(0xb32933):steel;
  pier(m);
  supports(m);
  for(let i=0;i<64;i++) {
    if(i%2===0)capsule(m,i);
    if(!detail) {
      beam(rim(i,60,0),rim(i+1,60,0),.85,outer);
      if(i%2===0)beam(rim(i,59.8,0),[0,hubY,0],.24,steel);
      continue;
    }
    const p=rim(i,54.8,0),q=rim(i+1,54.8,0);
    beam(p,q,.29,inner);
    for(const s of sides) {
      const a=rim(i,60,s*3.86),b=rim(i+1,60,s*3.86);
      beam(a,b,.31,outer);
      beam(a,p,.19,white);
      beam(i%2?p:q,i%2?b:a,.155,steel);
      if(i%2===0) {
        beam(p,rim(i,2.27,s*4.71),.088,0x9aaeb7);
        if(i%8===0)beam(rim(i,60,s*3.86),rim(i+16*s,2.35,s*4.1),.093,navy);
      }
    }
    beam(rim(i,60,-3.86),rim(i,60,3.86),.19,white);
    beam(rim(i,60,-3.86),rim(i+1,60,3.86),.13,steel);
  }
}
