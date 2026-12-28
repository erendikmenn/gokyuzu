// Former hotel on Gazi Osman Paşa. Every projecting or recessed fold has
// its own normal. The corner piers follow the surveyed skewed footprint.
import { glow, panel, prism, wall } from './landmark-architecture.js';

// Leave the top of the adjoining 19 m roof clear of the projecting rear piers.
const plan=[[-18.5,17.7],[15.4,17.9],[17,-19.06],[-15.4,-17.46]];
const ivory=0xe0dccc, ash=0xc7c5ba, grey=0x96999b, brown=0x827867;
const dark=0x303942, glass=0x4c5963;

function curtain(m,p,w,index) {
  const {detail,night,face,beam}=m;
  const n=detail?index%2?14:16:4, count=detail?20:10;
  const edge=w/2-1.98;
  const u=i=>edge*(2*i/n-1);
  const point=(i,y,offset=0)=>p(u(i),y,offset+(i%2?.152:-.674));
  for(let j=0;j<n;j++) {
    for(let i=0;i<count;i++) {
      const y=37.34+82.4*i/count,Y=37.34+82.4*(i+1)/count,mid=y+(Y-y)*.51;
      const lit=night&&(i*17+3*j+index*9)%13<2;
      const pane=lit?glow(0xcaa47c):i%3?dark:glass;
      face(i%2?ivory:ash,point(j,y),point(j+1,y),point(j+1,mid),point(j,mid));
      face(pane,point(j,mid),point(j+1,mid),point(j+1,Y),point(j,Y));
      if(detail) {
        const a=u(j),b=u(j+1);
        face(grey,p(.54*a+.46*b,mid,-.227),p(.46*a+.54*b,mid,-.227),
          p(.46*a+.54*b,Y,-.227),p(.54*a+.46*b,Y,-.227));
      }
    }
    if(detail)beam(point(j,37.36,.028),point(j,119.77,.028),.054,grey);
  }
  for(const t of [-1,1]) {
    const v=t*(w/2-.92);
    panel(m,p,v,27.88,1.84,92.04,.103,ivory);
    face(ash,p(v-.95*t,37.34,.11),point(t>0?n:0,37.34),
      point(t>0?n:0,119.76),p(v-.95*t,119.76,.11));
  }
  panel(m,p,0,119.74,w,.69,.05,ash);
  panel(m,p,0,120.43,w-.5,3.22,-.25,glass);
  panel(m,p,0,123.65,w-1.4,.53,-.52,ash);
  panel(m,p,0,124.18,w-2.1,4.34,-.96,glass);
  if(!detail)return;
  for(let j=-7;j<=7;j++) {
    panel(m,p,j*(w-2.1)/15,120.43,.108,3.21,-.16,grey);
    panel(m,p,j*(w-2.6)/15,124.16,.135,4.4,-.88,grey);
  }
}

function base(m,p,w,front) {
  const {detail,night}=m;
  if(!detail) {
    for(let i=0;i<3;i++)panel(m,p,0,18.39+i*6,w-3.82,2.5,.09,glass);
    return;
  }
  for(let i=0;i<22;i++)panel(m,p,0,2.35+1.59*i,w,.061,.048,ash);
  for(let i=0;i<8;i++) {
    const u=(i-3.5)*(w-2.58)/8;
    for(const y of [27.64,32.59]) {
      panel(m,p,u,y,1.98,2.09,.081,brown);
      panel(m,p,u,y+.12,1.74,1.87,.109,dark);
    }
    for(let j=0;j<2;j++) {
      const y=5.26+5.67*j;
      panel(m,p,u,y,3.36,4.26,.074,night&&(i+j)%3?glow(0xd9bc88):glass);
      panel(m,p,u,y, .14,4.31,.123,grey);
    }
  }
  for(let i=-1;i<=1;i++) {
    const u=i*(w-3.24)/3,r=(w-5.23)/6;
    const y=20.12,Y=24.16;
    panel(m,p,u,y,2*r,Y-y-.89,.094,dark);
    m.face(dark,p(u-r,Y-.89,.094),p(u+r,Y-.89,.094),p(u+r-.87,Y,.094),p(u-r+.87,Y,.094));
    for(let k=-1;k<=1;k++)panel(m,p,u+k*r*.5,y,.134,Y-y,.124,brown);
  }
  if(front) {
    panel(m,p,0,1.11,w*.49,5.71,.174,dark);
    m.face(ash,p(-8,6.49,2.16),p(8,6.49,2.16),p(8,6.49,0),p(-8,6.49,0));
    panel(m,p,0,6.04,16,.46,2.16,ivory);
  }
}

export function izmirHilton(m) {
  const at=s=>plan.map(([x,z])=>[x*s,z*s]);
  prism(m,plan,-10,37.33,ivory,grey);
  prism(m,at(.939),37.31,128.47,grey,dark);
  prism(m,at(.836),128.47,140.73,ivory,ash);
  for(let i=0;i<4;i++) {
    const [x,z]=plan[i],[X,Z]=plan[(i+1)%4];
    const w=Math.hypot(X-x,Z-z),nx=(z-Z)/w,nz=(X-x)/w;
    const p=scale=>wall((x+X)*.5*scale,(z+Z)*.5*scale,nx,nz);
    base(m,p(1),w,i===3);
    curtain(m,p(1),w,i);
    const q=p(.836);
    for(let j=-2;j<=2;j++)panel(m,q,j*4.51,130.67,1.98,2.49,.069,dark);
    panel(m,q,0,139.87,w*.836,.39,.103,ash);
  }
  m.box(0,140.73,-1,13.8,1.27,8.7,grey);
  if(m.detail)for(let i=0;i<5;i++)
    m.box(-8.42+i*4.23,140.73,7.01,3.5,.67,3.23,ash);
}
