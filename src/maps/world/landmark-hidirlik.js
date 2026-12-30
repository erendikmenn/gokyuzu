// At the end of the land walls, the entrance is on the high north-east
// side. The low seaward wall needs a deeper skirt than the city side.
import { sides, tau, glow, panel, wall } from './landmark-architecture.js';
import { ashlar, ensign, lime, travertine } from './landmark-kaleici.js';
import { lathe } from './landmark-classical.js';

const sand=0xd1b892, cornice=0xe0c8a9, black=0x352f28, shadow=0x826e52;
const floor=0xb49b7e, iron=0x493b30, bed=0xa8947d, rubble=0x9e8f76;
const aged=[0xbfa889,0xb29c7d,0xbea27e,0xc5b19a,0xceb998,0xaf9b81,0xa49378];
const w=17.2,d=17.3;
const point=(a,r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
const light=m=>m.night?glow(0xf2b968):cornice;

function portal(m,p,y,width,h,main) {
  const {detail,face}=m;
  panel(m,p,0,y,width+.43,h+.21,.082,cornice);
  panel(m,p,0,y,width+.22,h+.12,.113,shadow);
  panel(m,p,0,y,width,h,.129,black);
  panel(m,p,0,y+h+.21,width+.638,.168,.174,light(m));
  if(!detail)return;
  for(let j=-4;j<=4;j++)panel(m,p,width*j/10,y,.031,h,.176,iron);
  for(let j=0;j<4;j++)panel(m,p,0,y+j*h*.25,width,.042,.179,iron);
  for(const s of sides) {
    const u=s*(width*.5+.19);
    face(sand,p(u-.124,y,.157),p(u+.124,y,.157),p(u+.11,y+h,.167),p(u-.11,y+h,.167));
    panel(m,p,u,y+h-.103,.354,.221,.19,cornice);
    if(!main)continue;
    for(let j=0;j<3;j++) {
      const x=s*(2.02+j*.744);
      panel(m,p,x,y+.54,.302,1.877,.066,shadow);
      for(let k=-1;k<=1;k++)panel(m,p,x+k*.09,y+.55,.066,1.865,.084,sand);
      for(let k=0;k<3;k++)panel(m,p,x,y+.88+k*.61,.322,.069,.106,cornice);
      face(cornice,p(x,y+1.96,.133),p(x+.34*s,y+1.93,.156),
        p(x+.32*s,y+2.38,.128),p(x,y+2.28,.145));
    }
  }
}

function podium(m) {
  const {box,detail}=m;
  box(0,-11,0,w,17.15,d,bed);
  box(0,6.15,0,w+.174,.12,d+.174,shadow);
  box(0,6.27,0,w+.17,.23,d+.17,sand,w+.51,d+.51);
  box(0,6.5,0,w+.53,.163,d+.53,light(m));
  box(0,6.663,0,w+.28,.216,d+.28,floor);
  for(let i=0;i<4;i++) {
    const u=Math.sin(i*tau/4),v=Math.cos(i*tau/4);
    const p=wall(w*u/2,d*v/2,u,v),span=i%2?d:w;
    ashlar(m,p,span,-.76,6.15,14,14,.023,aged,11+i);
    if(i!==0)ashlar(m,p,span,-7.42,-.76,9,11,.014,travertine,7*i);
    if(i===0)portal(m,p,0,1.48,2.65,true);
    if(i===1)portal(m,p,.01,1.09,1.57,false);
    if(i===2) {
      panel(m,p,0,1.26,2.17,2.34,.054,shadow);
      panel(m,p,0,1.35,1.9,2.15,.091,bed);
      ashlar(m,p,1.9,1.35,3.5,6,3,.103,lime);
    }
    if(!detail)continue;
    for(let j=-5;j<=5;j++) {
      const x=1.421*j;
      panel(m,p,x,6.068,.295,.146,.085,shadow);
      panel(m,p,x,6.22,.386,.137,.189,sand);
    }
  }
}

function drum(m) {
  const {detail,face,box}=m;
  // The visible outer drum spans roughly 92 percent of the plinth in the
  // two seaward views. The smaller catalogue dimension is discussed in docs.
  const n=detail?48:20,r=7.95;
  lathe(m,0,0,[[6.879,r+.16],[7.03,r+.16,sand],[7.17,r,shadow],[12.061,r,bed],
    [12.131,r+.112,sand],[12.215,r+.133,shadow],[12.36,r+.312,light(m)],
    [12.55,r+.312,sand],[12.61,r+.027,shadow],[13.83,r-.066,rubble],
    [13.883,r-.526,sand],[13.39,r-.588,shadow],[13.39,1.46,floor]],n);
  const p=wall(0,r);
  portal(m,p,7.036,1.37,2.08,false);
  box(0,13.39,0,3.12,.345,3.12,sand);
  box(0,13.735,0,2.68,.265,2.68,cornice);
  if(!detail)return;
  for(let i=0;i<n;i++) {
    const a=tau*i/n,b=tau*(i+1)/n;
    for(let j=0;j<15;j++) {
      const v=7.17+j*.326;
      const u=(j%2)*.5;
      const l=a+.003+u*tau/n,t=b-.003+u*tau/n;
      const radius=r+.034+.004*((i+j*j)%4);
      face(aged[(i*i+j*3+i*j)%7],point(l,radius,v),point(t,radius,v),
        point(t,radius,v+.308),point(l,radius,v+.308));
    }
    for(let j=0;j<5;j++) {
      const v=12.621+.241*j;
      const l=a+.002,t=b-.002;
      const R=r+.052-.016*j;
      face(travertine[(i*3+j)%7],point(l,R,v),point(t,R,v),point(t,R,v+.231),point(l,R,v+.231));
    }
    if(i%4===2) {
      const a=tau*(i+.5)/n;
      const pos=(u,y,r)=>point(a+u,r,y);
      face(shadow,pos(-.024,10.91,8.001),pos(.024,10.91,8.001),
        pos(.026,11.19,8.24),pos(-.026,11.19,8.24));
      face(sand,pos(-.026,11.19,8.24),pos(.026,11.19,8.24),
        pos(.026,11.36,8.24),pos(-.026,11.36,8.24));
      for(const s of sides)
        face(shadow,pos(s*.024,10.91,8.001),pos(s*.026,11.19,8.24),
          pos(s*.026,11.36,8.24),pos(s*.026,11.36,7.94));
    }
  }
}

function wallPlants(m) {
  // Low tufts in the broken joints on the seaward elevations.
  const leaf=[0x676b35,0x47542a,0x7a813a,0x6d7c43];
  const sprig=(x,y,z,r)=>{
    for(let j=0;j<12;j++) {
      const a=j*2.4;
      const h=r*(1.28-.072*j),l=r*(.23+.043*j);
      const u=x+l*Math.sin(a),v=z+l*Math.cos(a);
      const ring=Array.from({length:5},(_,k)=>
        [u+.36*r*Math.sin(k*tau/5),y+h*.03,v+.36*r*Math.cos(k*tau/5)]);
      for(let k=0;k<5;k++) {
        const p=ring[k],q=ring[(k+1)%5];
        m.face(leaf[j%4],p,q,[u,y+h*.49,v]);
        m.face(leaf[(j+1)%4],q,p,[u,y-h*.96,v]);
      }
    }
  };
  for(const [x,y,z,r] of [[-4.53,4.33,-8.65,.746],[1.1,3.22,-8.61,.487],
    [4.2,2.23,-8.64,.72],[5.6,6.74,-8.69,.391],[-8.22,6.94,-7.88,.57],
    [-8.54,1.19,-4.37,.44],[8.62,4.46,-5.08,.63],[8.47,6.79,3.67,.565]])
    sprig(x,y,z,r);
  for(let j=0;j<9;j++) {
    const a=1.65+j*.382,h=j%2?12.42:7.08;
    sprig(...point(a,h>10?8.21:8.03,h),.33+.094*(j%4));
  }
}

export function hidirlik(m) {
  m.footing(()=>{
    podium(m);
    drum(m);
    if(m.detail)wallPlants(m);
    ensign(m,0,14,0,5.14,1.34);
  },0,7.41);
}
