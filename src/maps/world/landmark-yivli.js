// Antalya. Heights follow the measured north elevation and section A–A
// published by Ü. Avcı. Petals are tangent to eight independent circular arcs.
import { sides, tau, glow, wall, panel } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { ogive, lead, gold, windowLight } from './landmark-ottoman.js';
import { ashlar, lime } from './landmark-kaleici.js';

const cream=0xf4e1bf, mortar=0xbea785, brown=0x957051, dark=0x44332e;
const brick=0xbb7f65, red=0xa55d42, terracotta=0xb86a48, teal=0x397d7e;
const x=20.89,z=2.85;
const pt=(a,y,r)=>[x+r*Math.sin(a),y,z+r*Math.cos(a)];

function plinth(m) {
  const {detail,box,face,skin,tower}=m;
  box(x,-5,z,5.22,8.84,5.18,mortar);
  box(x,3.84,z,5.18,2.61,5.16,brick);
  const side=i=>wall(x,z,Math.sin(tau*i/8),Math.cos(tau*i/8));
  for(let i=0;i<4;i++) {
    const p=side(i*2);
    const d=i%2?2.61:2.59;
    ashlar(m,p,i%2?5.18:5.22,0,3.84,9,6,d+.008,lime,3*i);
    if(detail)for(let j=0;j<18;j++)panel(m,p,0,3.89+.14*j,5.15,.023,2.598,mortar);
    if(i===2) {
      panel(m,p,0,.56,.99,1.48,2.677,cream);
      panel(m,p,0,.56,.65,1.2,2.689,dark);
      if(detail)for(let k=0;k<5;k++)panel(m,p,0,.68+.21*k,.53,.175,2.706,brown);
    }
  }
  const oct=y=>Array.from({length:8},(_,i)=>pt((i+.5)*tau/8,y,2.78));
  const ring=oct(6.45);
  skin(ring,oct(9.56),brick);
  for(let i=0;i<8;i++) {
    const p=side(i),d=2.78*Math.cos(tau/16);
    panel(m,p,0,6.88,1.41,2.15,d+.026,brown);
    panel(m,p,0,6.97,1.19,1.89,d+.043,brick);
    ogive(m,p,0,7.05,1.06,1.49,d+.062,cream);
    if(!detail)continue;
    panel(m,p,0,8.67,1.13,.26,d+.07,i===2?mortar:cream);
    for(const s of sides) {
      const [a,,b]=p(s*.889,0,d+.031);
      tower(a,6.91,b,.131,2.02,.133,red,7);
      panel(m,p,s*.681,6.97,.059,2.06,d+.113,mortar);
    }
    if(i%2) {
      const [a,,b]=p(0,0,3.63);
      face(red,p(-1.06,6.45,d),[a,5.31,b],p(1.06,6.45,d));
    }
  }
  lathe(m,x,z,[[9.56,2.61],[9.77,2.55,red],[9.96,2.55,cream],[10.57,2.52,mortar],
    [10.68,2.57,cream],[10.81,2.47,red],[11.56,2.47,brick],[12.26,2.48,cream],
    [12.61,2.41,mortar]],detail?24:12);
}

function flutes(m) {
  const {detail,face,night}=m;
  const n=detail?10:4,rows=detail?17:2;
  for(let k=0;k<8;k++) {
    const a=k*tau/8,c=Math.cos(a),s=Math.sin(a);
    // Half-cylinder lobes cut back to the common groove at 22.5 degrees.
    const point=(i,v,relief=0)=>{
      const theta=(i/n-.5)*Math.PI;
      const scale=1-.079*v;
      const r=1.699*scale+(.704*scale+relief)*Math.cos(theta);
      const u=(.704*scale+relief)*Math.sin(theta);
      return [x+r*s+u*c,12.61+16.36*v,z+r*c-u*s];
    };
    for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
      const lo=j/rows,hi=(j+1)/rows;
      const col=i===0||i===n-1?brown:j%4===0?0xc98e71:j%3?brick:0xbd8262;
      face(col,point(i,lo),point(i+1,lo),point(i+1,hi),point(i,hi));
    }
    if(!detail)continue;
    // Turquoise and indigo tesserae are sparse on the surviving brickwork.
    for(let j=0;j<44;j++) {
      const u=2+((j+3*k)%6),v=.015+.022*j;
      const col=j%3?teal:0x354665;
      face(col,point(u,v,.035),point(u+.367,v+.004,.035),point(u,v+.008,.035),
        point(u-.367,v+.004,.035));
    }
    const u=a+tau/16;
    m.beam(pt(u,12.61,1.884),pt(u,28.97,1.736),.054,night?glow(0xfebb69):cream);
  }
}

function balcony(m) {
  const {detail,night,face,beam,tower}=m;
  const light=night?glow(0xffcc7c):cream;
  lathe(m,x,z,[[28.94,2.22],[29.1,2.18,brick],[29.63,2.38,brown],
    [30.11,2.38,mortar],[30.26,2.46,light],[30.38,2.44,cream]],detail?36:16);
  const n=detail?36:12;
  for(let i=0;i<n;i++) {
    const a=i*tau/n,b=(i+1)*tau/n;
    face(i%2?cream:mortar,pt(a,30.38,2.345),pt(b,30.38,2.345),pt(b,31.23,2.345),pt(a,31.23,2.345));
    if(!detail)continue;
    const middle=(a+b)*.5;
    face(cream,pt(a,29.65,2.415),pt(middle,29.08,2.281),pt(b,29.65,2.415));
    face(red,pt(a,29.65,2.415),pt(middle,29.08,2.281),pt(middle,29.65,2.248));
    beam(pt(a,30.38,2.345),pt(a,31.23,2.345),.035,brick);
  }
  tower(x,30.38,z,1.448,4.43,1.423,brick,detail?24:10);
  if(detail) {
    for(let i=0;i<16;i++) {
      const a=tau*i/16,b=tau*(i+1)/16;
      for(let j=0;j<9;j++) {
        const y=31.38+j*.361;
        face(mortar,pt(a,y,1.481),pt(b,y,1.481),pt(b,y+.039,1.481),pt(a,y+.039,1.481));
      }
      beam(pt(a,34.92,1.55),pt(a,38.24,.127),.039,0x9ca9ac);
    }
  }
  lathe(m,x,z,[[34.81,1.46],[34.94,1.529,cream],[38.25,.113,lead],
    [38.42,.106,gold],[38.55,.166,gold],[38.74,.091,gold],[39.62,.02,light]],detail?16:8);
}

function tileRoof(m,x,z) {
  const {detail,face}=m;
  const n=detail?28:10,rows=detail?5:2;
  const r=3.32;
  const at=(i,j)=>{
    const angle=tau*i/n,theta=j*tau/(4*rows);
    const radius=r*Math.cos(theta)*(i%2?.966:1);
    return [x+radius*Math.sin(angle),7.61+2.79*Math.sin(theta),z+radius*Math.cos(angle)];
  };
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const col=i%2?terracotta:j%2?0x8f4631:0x9e523a;
    if(j===rows-1)face(col,at(i,j),at(i+1,j),[x,10.4,z]);
    else face(col,at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
  }
}

function mosque(m) {
  const {detail,box,beam,face}=m;
  const w=26.28,d=14.36;
  box(0,-7,0,w,14.35,d,0xb5a38c);
  box(0,7.35,0,w+.23,.26,d+.26,brown);
  for(let i=0;i<4;i++) {
    const nx=Math.sin(i*tau/4),nz=Math.cos(i*tau/4);
    const p=wall(nx*w*.5,nz*d*.5,nx,nz),width=i%2?d:w;
    ashlar(m,p,width,-.76,7.35,16,i%2?13:24,.014,lime,i+3);
    const portal=i===1?2.47:i===2?0:null;
    for(let j=0;j<(i%2?3:6);j++) {
      const u=i%2?4.07*(j-1):3.96*(j-2.5);
      if(portal!==null&&Math.abs(portal-u)<2.28)continue;
      panel(m,p,u,.96,1.33,2.51,.061,brown);
      panel(m,p,u,1.04,1.12,2.33,.097,windowLight(m));
      if(!detail)continue;
      panel(m,p,u,3.49,1.59,.18,.121,cream);
      for(let k=-1;k<=1;k++)panel(m,p,u+k*.32,1.04,.041,2.33,.129,dark);
    }
    const upper=i%2?2:3;
    for(let j=0;j<upper;j++) {
      const u=(j-(upper-1)*.5)*6.85;
      ogive(m,p,u,5.41,.81,1.18,.066,dark);
    }
    if(portal===null)continue;
    panel(m,p,portal,0,3.05,4.83,.139,mortar);
    panel(m,p,portal,.23,2.75,4.4,.174,cream);
    ogive(m,p,portal,.23,2.38,3.64,.202,brown);
    panel(m,p,portal,.23,1.87,2.72,.233,dark);
    if(detail) {
      panel(m,p,portal,3.97,1.71,.469,.201,mortar);
      for(const s of sides)beam(p(portal+s*1.29,.31,.234),p(portal+s*1.29,4.47,.234),.089,cream);
    }
  }
  for(const s of sides)for(let j=-1;j<=1;j++)tileRoof(m,1.96+7.16*j,s*3.52);
  // The western aisle is vaulted under a separate tiled hip.
  const ridge=q=>[-11.12,8.75,q*5.44],corner=(s,q)=>[-11.12+s*2.27,7.6,7.29*q];
  for(const s of sides) {
    face(red,corner(s,s),corner(s,-s),ridge(-s),ridge(s));
    face(terracotta,corner(-s,s),corner(s,s),ridge(s));
    if(detail)for(let j=-8;j<=8;j++)
      beam([-11.12+s*2.27,7.64,j*.713],[-11.12,8.75,j*.63],.068,brick);
  }
}

export function yivliMinare(m) {
  mosque(m);
  m.footing(()=>{
    plinth(m);
    flutes(m);
    balcony(m);
  },x,z);
}
