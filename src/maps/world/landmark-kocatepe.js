// Kocatepe Camii. All elevations are relative to the roof of the existing
// 4 m shopping/parking podium whose OSM placement is independent of the hall.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { alem, cutStone, domeCap, drum, gold, ivory, lead, ogive, windowLight } from './landmark-ottoman.js';

const pi=Math.PI, base=4.18, pale=0xfaf3e4, cornice=0xc6b5a0, bronze=0x815938, dark=0x354350;
const minarets=[[-28.7,-23.2],[32.9,-22.1],[-30.5,28.2],[32.7,30.3]];

function minaret(m,x,z) {
  const {detail,night,beam,tower}=m;
  const light=night?glow(0xffcd7c):ivory;
  const sections=[[-12,3.2],[14,3.2,cutStone],[18.36,1.69,ivory],[19,1.68,light]];
  for(const [j,y] of [39.1,50.7,62.3].entries()) {
    const a=1.61-j*.066,b=2.71-j*.09;
    sections.push([y-3.56,a,night?glow(0xae824c):pale]);
    if(detail)sections.push([y-3.2,a+.25,light],[y-2.82,a+.23,lead],
      [y-2.13,b-.51,ivory],[y-1.67,b-.28,cutStone]);
    sections.push([y-1.11,b,light],[y,b,ivory],[y+.05,a-.05,light]);
    if(!detail)continue;
    for(let i=0;i<12;i++) {
      const point=(r,h)=>[x+Math.sin(tau*i/12)*r,base+h,z+Math.cos(tau*i/12)*r];
      beam(point(a+.14,y-3.12),point(b+.09,y-1.09),.16,cornice);
      const p=wall(x,z,Math.sin(tau*(i+.5)/12),Math.cos(tau*(i+.5)/12));
      panel(m,p,0,base+y-.89,.49,.61,b*.966+.034,dark);
    }
  }
  sections.push([72.7,1.4,pale],[73.1,1.59,lead],[86.64,.097,dark]);
  lathe(m,x,z,sections.map(([y,r,c])=>[y+base,r,c]),detail?12:6);
  tower(x,base+86.54,z,.144,1.46,.046,night?glow(0xffd262):gold,5);
  if(!detail)return;
  for(let i=0;i<6;i++) {
    const a=i*tau/6,u=Math.sin(a),v=Math.cos(a);
    beam([x+1.606*u,base+73.09,z+1.606*v],[x+.107*u,base+86.67,z+.107*v],.056,lead);
    beam([x+1.67*u,base+19,z+1.67*v],[x+1.61*u,base+35.62,z+1.61*v],.061,ivory);
  }
}

function semi(m,a,x,z,y,r,rise,large) {
  const n=m.detail?large?12:6:large?6:4, rows=m.detail?large?4:3:2;
  const h=large?4.25:2.65;
  if(large)drum(m,x,y-h-.86,z,r,.86,n,cutStone,0,a);
  drum(m,x,y-h,z,r,h,n,ivory,m.detail?large?1.49:1.07:0,a);
  domeCap(m,x,y,z,r,rise,n,rows,lead,a,m.detail&&large?3:0);
  // Vertical cheek on the flat side closes the recess above the drum.
  const p=wall(x,z,-Math.sin(a),-Math.cos(a));
  let prev=p(-r,y);
  for(let j=1;j<=rows*2;j++) {
    const v=pi*j/(rows*2),b=p(-r*Math.cos(v),y+rise*Math.sin(v));
    m.face(cutStone,p(0,y-h),b,prev);
    prev=b;
  }
}

function roofscape(m) {
  const {detail,night,box,tower}=m;
  const n=detail?32:12;
  const rim=night?glow(0xb28248):ivory;
  box(0,base+22.3,0,27.44,10.98,27.44,cutStone);
  drum(m,0,base+33.23,0,13.71,5.17,n,rim,detail?1.39:0);
  tower(0,base+38.4,0,13.86,.48,12.75,pale,n);
  domeCap(m,0,base+38.88,0,12.75,9.62,n,detail?6:3,lead,null,detail?2:0);
  alem(m,0,base+48.5,0,2.36);
  for(let i=0;i<4;i++) {
    const a=i*pi/2, u=Math.sin(a),v=Math.cos(a);
    const x=12.99*u,z=12.99*v;
    semi(m,a,x,z,base+29.56,12.69,7.21,true);
    for(let j=-1;j<=1;j++) {
      const angle=a+pi*j/3;
      semi(m,angle,x+11.65*Math.sin(angle),z+11.65*Math.cos(angle),base+22.6,5.17,4.14,false);
    }
    const b=a+pi/4,bx=18.91*Math.sin(b),bz=18.91*Math.cos(b);
    tower(bx,base+23.96,bz,1.88,9.72,1.82,ivory,detail?8:5);
    domeCap(m,bx,base+33.68,bz,1.87,1.79,detail?8:5,2,dark);
    if(detail) {
      tower(bx,base+35.43,bz,.14,1.5,.03,gold,5);
      // The rising abutments behind the four small turrets.
      for(let k=0;k<5;k++) {
        const d=7.78+k*1.26;
        box((bx>0?1:-1)*d,base+31.09,(bz>0?1:-1)*d,2.38,6.44-k*1.19,2.38,lead);
      }
    }
  }
  for(const s of sides)for(const t of sides) {
    const x=s*21.21,z=t*19.87;
    tower(x,base+18.28,z,5.36,3.93,5.35,ivory,detail?10:6);
    domeCap(m,x,base+22.21,z,5.5,4.3,detail?10:6,detail?3:2);
    if(detail)tower(x,base+26.38,z,.14,1.56,.059,gold,5);
  }
}

function hall(m) {
  const {box,detail,night}=m;
  const pane=windowLight(m);
  box(0,-10,3.01,64,base+10,66.98,cutStone);
  box(0,base,1.31,59.3,13.82,55.25,ivory);
  box(0,base+13.82,1.31,59.59,.37,55.54,lead);
  box(-.28,base+14.19,1.75,53.19,5.99,48.1,pale);
  box(-.28,base+20.18,1.75,53.44,.38,48.44,lead);
  box(0,base+20.56,0,42.66,3.91,42.98,ivory);
  box(0,base+24.47,0,42.95,.44,43.29,lead);
  for(const s of sides)for(const end of [true,false]) {
    const p=end?wall(0,1.31+27.625*s,0,s):wall(29.65*s,1.31,s,0);
    const q=end?wall(-.28,1.75+24.05*s,0,s):wall(-.28+26.595*s,1.75,s,0);
    if(!detail) {
      panel(m,p,0,base+9.5,39.22,1.55,.06,night?glow(0xd58c44):cornice);
      continue;
    }
    for(let j=-6;j<=6;j++) {
      const u=j*3.73;
      if(Math.abs(j)>1||end&&s<0) {
        ogive(m,p,u,base+2,1.8,3.77,.049,pane);
        panel(m,p,u,base+3.15,1.8,.11,.071,ivory);
      }
      ogive(m,p,u,base+8.33,1.68,3.52,.053,pane);
      panel(m,p,u,base+8.33,.113,3.36,.079,ivory);
      ogive(m,q,u,base+15.79,1.53,3.46,.056,pane);
    }
    for(const y of [6.68,7.19,13.1])panel(m,p,0,base+y,55.19,.23,.097,cutStone);
    if(end&&s<0)continue;
    const cc=wall(0,0,end?0:s,end?s:0);
    const d=end?27.625+s*1.31:29.65;
    const [x,,z]=cc(0,0,d-.82);
    box(x,base,z,end?8.31:4.26,8.29,end?3.52:8.31,cutStone);
    const f=end?z+.03+s*1.76:s*x+2.16;
    ogive(m,cc,0,base,5.72,7.96,f,bronze);
    ogive(m,cc,0,base,4.13,6.54,f+.071,dark);
    for(const t of sides) {
      panel(m,cc,t*1.014,base+.13,1.91,4.42,f+.105,bronze);
      for(let k=0;k<3;k++)panel(m,cc,t*1.014,base+.48+1.26*k,1.39,.95,f+.154,0x60432e);
    }
    domeCap(m,x,base+8.25,z,4.17,2.54,10,3);
  }
}

function courtyard(m) {
  const {detail,box,night}=m;
  box(-.14,-9,51.3,61.61,base+9.035,37.39,cutStone);
  const soffit=night?glow(0xd58c44):cornice;
  for(const s of sides) {
    box(-.14,base+7.91,s>0?66.89:32.59,61.9,1.62,6.42,ivory);
    box(-.14,base+9.53,s>0?66.89:32.59,62.01,.33,6.63,lead);
    box(s*27.85,base+7.91,49.67,6.32,1.72,27.95,ivory);
    box(s*27.85,base+9.63,49.67,6.53,.34,28,lead);
    for(let i=-4.5;i<=4.5;i++) {
      const x=i*6.12,z=s>0?66.89:32.59;
      box(x,base,z,1.14,7.91,1.33,ivory);
      if(!detail||i===4.5)continue;
      domeCap(m,x+3.06,base+9.86,z,3.01,1.85,7,2,0x647781);
    }
    for(let i=0;i<5;i++) {
      box(s*27.85,base,36.27+i*6.69,1.23,7.91,1.25,ivory);
      if(!detail||i===4)continue;
      domeCap(m,s*27.85,base+9.97,39.61+6.69*i,3.12,1.92,7,2,0x647781);
    }
    if(!detail)continue;
    const p=wall(0,66.89+s*.63,0,s);
    for(let i=-4;i<=4;i++)for(const t of sides) {
      const u=i*6.12;
      m.face(soffit,p(u+t*2.83,base+5.17),p(u+t*1.91,base+6.4),p(u,base+7.92),p(u+t*2.83,base+7.92));
    }
  }
  box(0,base+9.73,66.82,8.89,.52,6.83,pale);
  for(const s of sides) {
    box(s*3.56,base,66.82,1.77,9.73,6.83,cutStone);
    const p=wall(0,66.82+s*3.42,0,s);
    for(const t of sides) {
      const a=p(2.69*t,base+5.19),b=p(1.91*t,base+6.67),c=p(0,base+7.93);
      m.face(pale,a,b,c,p(2.69*t,base+7.93));
      if(detail) {
        m.beam(a,b,.18,ivory);
        m.beam(b,c,.18,ivory);
      }
    }
    panel(m,p,0,base+7.92,5.4,1.88,.006,cutStone);
  }
  if(detail) {
    for(let i=-4;i<=4;i++)m.face(cornice,...m.rect(i*5.62,base+.061,49.78,.1,27.9));
    for(let i=-2;i<=2;i++)m.face(cornice,...m.rect(0,base+.06,49.78+i*5.4,54.3,.099));
  }
}

export function kocatepe(m) {
  m.footing(()=>{
    hall(m);
    courtyard(m);
    roofscape(m);
    for(const [x,z] of minarets)minaret(m,x,z);
  },36.4,24.1);
}
