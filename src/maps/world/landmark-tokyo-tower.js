// Tokyo Tower. Physical heights above the footings, not the 150 / 250 m
// visitor deck labels. Each face of the trellis is open right through.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const orange=0xef4927, red=0xc63318, white=0xf7f4ea, grey=0xc2c4bf;
const dark=0x28323a, steel=0x636d77, glass=0x4b6374, silver=0xa9b7c1;
const cardinal=[[0,1],[1,0],[0,-1],[-1,0]];
function enamel(m,y,lit=false) {
  const pale=y>=161&&y<188||y>=217&&y<246||y>=274&&y<301;
  if(m.night&&lit)return glow(pale?0xffecce:y<120?0xff8938:0xe65a25);
  return pale?white:orange;
}

function footTown(m) {
  const {detail,night,box,beam}=m;
  const plan=[[-38.35,-22.51],[37.91,-22.51],[37.91,30.06],[20.1,30.06],
    [16.38,27.45],[16.38,23.84],[-38.35,23.38]];
  prism(m,plan,-11,19.87,0x4d4b56,0x888783);
  box(0,19.86,0,31.68,1.17,28.1,dark);
  if(!detail)return;
  for(let i=0;i<plan.length;i++) {
    const [x,z]=plan[i],[X,Z]=plan[(i+1)%plan.length],w=Math.hypot(X-x,Z-z);
    if(w<5)continue;
    const p=wall((x+X)/2,(z+Z)/2,(Z-z)/w,(x-X)/w);
    const n=Math.ceil(w/5.67);
    for(let j=0;j<n;j++) {
      const u=(j+.5)*w/n-w/2;
      for(let k=0;k<4;k++) {
        const col=night&&(j+3*k)%4?glow(0xe4b77c):k%2?glass:dark;
        panel(m,p,u,1+k*4.42,w/n-.31,3.46,.1,col);
      }
      panel(m,p,u-w/(2*n),.7,.32,17,.18,grey);
      if(j%2===0)beam(p(u-w/n*.42,1,.24),p(u+w/n*.42,13.99,.24),.24,grey);
    }
    for(const y of [5.1,14.12,19.77])panel(m,p,0,y,w,.36,.2,grey);
  }
  box(-7,4.45,24.66,29.3,.77,3.14,silver);
  for(const s of sides) {
    beam([15.6*s,22.07,14],[15.6*s,22.07,-14],.109,silver);
    for(let j=0;j<=5;j++)beam([s*15.6,21.02,j*4.66-11.67],[s*15.6,22.11,j*4.66-11.67],.086,silver);
    for(let i=0;i<4;i++)box(s*11.24,21.03,-10+i*6.6,3.61,.23,5.09,steel);
  }
  for(const x of [-29,-23,22,28]) {
    box(x,19.87,-11.1,4.86,2.4,8.42,steel);
    for(let j=-2;j<=2;j++)box(x,22.23,-11.1+j*1.46,4.25,.21,.81,grey);
  }
}

function feet(m) {
  const {box,beam,detail}=m;
  const lit=enamel(m,20,true);
  for(const sx of sides)for(const sz of sides) {
    const x=sx*40.91,z=sz*40.91;
    box(x,-11,z,7.5,18,7.5,grey,6.82,6.82);
    if(!detail) {
      beam([x,7,z],[sx*25.92,43,sz*25.92],1.6,lit);
      continue;
    }
    // Each flaring leg becomes a small hollow truss of its own, with
    // unequal outer and inner chords. The clear distance grows towards +Y.
    const corners=(i)=>{
      const y=7+9*i, h=40.91-5.04*i,d=2.55+.79*i;
      return [[h+d,h+d],[h+d,h-d],[h-d,h-d],[h-d,h+d]].map(([u,v])=>[sx*u,y,sz*v]);
    };
    for(let i=0;i<4;i++) {
      const a=corners(i),b=corners(i+1);
      for(let k=0;k<4;k++) {
        const j=(k+1)%4;
        beam(a[k],b[k],k===0?.88:.54,k%2?orange:lit);
        beam(b[k],b[j],.36,orange);
        beam(i%2?a[j]:a[k],i%2?b[k]:b[j],.31,red);
      }
    }
  }
  for(const [nx,nz] of cardinal) {
    const p=wall(0,0,nx,nz);
    const at=t=>p(t*(detail?30:35.5),43.4-23.51*t*t,26.41+(detail?7.51:9.09)*t*t);
    const n=detail?12:6;
    for(let i=0;i<n;i++) {
      const t=2*i/n-1,u=2*(i+1)/n-1;
      beam(at(t),at(u),.72,lit);
      if(detail) {
        const a=at(t),b=at(u);
        const cable=v=>p(23.57*v,46.56,24.22);
        beam(a,cable(t),.32,red);
        beam(i%2?a:b,cable(i%2?u:t),.27,orange);
      }
    }
    beam(p(-26.4,43,26.4),p(26.4,43,26.4),.64,lit);
    if(detail) {
      beam(p(-26.4,43,26.4),p(-4.23,42.88,4.42),.58,red);
      for(let j=-4;j<=4;j++)beam(p(j*4.66,43,26.41),p(j*4.36,43,21.14),.26,orange);
      beam(p(-21.14,43,21.14),p(21.14,43,21.14),.51,orange);
    }
  }
}

function shaft(m) {
  const {detail,box,beam,night}=m;
  box(0,20,0,8.13,101.4,7.83,glass,7.04,7.04);
  box(0,129.95,0,4.86,94.05,4.86,steel,3.21,3.21);
  if(!detail)return;
  for(const [nx,nz] of cardinal) {
    const p=wall(0,0,nx,nz);
    for(const u of [-3.81,0,3.81])beam(p(u,20,4.13),p(u*.92,120,3.72),.25,orange);
    for(let j=0;j<21;j++) {
      const y=20.15+4.71*j;
      panel(m,p,0,y,7.63,.77,4.17,night&&j%4===1?glow(0xf3c173):red);
    }
    for(const y of [141,165,190,205])panel(m,p,0,y,4.79,.71,2.46,white);
  }
  // External zigzag staircase up the north side of the lift core.
  for(let i=0;i<25;i++) {
    const y=20.44+3.99*i,u=i%2?4.2:-4.2;
    beam([u,y,-5.11],[-u,y+3.99,-5.11],.51,enamel(m,y,true));
    beam([u,y+1.31,-5.71],[-u,y+5.3,-5.71],.118,orange);
  }
}

// Each record is the half-span at an OSM change of section, with extra
// crossbars inserted within long runs in the near drawing.
const stations=[
  [43,26.38],[53,20.72],[66,17],[77,15.59],[88,13.99],[97,12.65],[106,11.26],[120,9.88],
  [130,9.81],[141,9.7],[151,9.41],[161,8.94],[170,8.21],[179,7.53],[188,6.87],
  [197,6.43],[207,5.92],[217,5.56],[224,4.4],[234,4.04],[241,3.94],
];

function lattice(m) {
  const {beam,detail,night}=m;
  const levels=detail?stations:stations.filter((_,i)=>[0,1,2,4,6,7,8,10,11,14,17,18,20].includes(i));
  for(const [nx,nz] of cardinal) {
    const p=wall(0,0,nx,nz);
    for(let k=0;k<levels.length-1;k++) {
      const [y,r]=levels[k],[Y,R]=levels[k+1];
      if(y===120)continue;
      const col=enamel(m,y,true),tone=enamel(m,y);
      const a=t=>p(t*r,y,r),b=t=>p(t*R,Y,R);
      const mid=t=>p(t*(r+R)*.5,(y+Y)*.5,(r+R)*.5);
      beam(a(-1),b(-1),y<120?.78:.46,col);
      beam(b(-1),b(1),detail?.39:.54,col);
      const n=detail?y<120?3:2:1;
      for(let j=0;j<n;j++) {
        const t=j*2/n-1,u=(j+1)*2/n-1;
        beam(a(t),b(u),detail?.284:.41,tone);
        beam(a(u),b(t),detail?.284:.41,col);
        if(j>0)beam(a(t),b(t),.33,tone);
      }
      if(!detail)continue;
      beam(mid(-1),mid(1),.21,tone);
      if(y<188)for(const s of sides)beam(a(s*.76),b(s*.76),.18,col);
      if(k%2===0) {
        const lamp=p(-R,Y,R+.39);
        m.tower(...lamp,.61,.91,.51,night?glow(k%3?0xffdf86:0xaed4ff):white,5);
      }
    }
  }
}

function platforms(m) {
  const {face,skin,detail,beam,tower,night}=m;
  const lit=night?glow(0xf5d290):white;
  const pane=night?glow(0xb3cdd8):dark;
  const oct=(y,r)=>{
    const d=r*.661;
    return [[-d,y,r],[d,y,r],[r,y,d],[r,y,-d],[d,y,-r],[-d,y,-r],[-r,y,-d],[-r,y,d]];
  };
  const bands=[[119.41,11.44],[120.26,14.73,orange],[121.3,14.93,white],[124.84,14.93,pane],
    [125.48,14.93,lit],[129.05,14.93,pane],[130.31,15.12,lit],[130.76,14.12,steel]];
  let a=oct(...bands[0]);
  for(let i=1;i<bands.length;i++) {
    const b=oct(...bands[i]);
    skin(a,b,bands[i][2],i===bands.length-1);
    a=b;
  }
  if(detail) {
    const r=oct(0,14.97);
    for(let i=0;i<r.length;i++) {
      const [x,,z]=r[i],[X,,Z]=r[(i+1)%8],n=i%2?6:14;
      for(let j=0;j<n;j++) {
        const u=x+(X-x)*j/n,v=z+(Z-z)*j/n;
        beam([u,121.16,v],[u,129.22,v],.118,white);
      }
    }
    for(const h of [123.61,127.61])skin(oct(h,15.03),oct(h+.12,15.03),silver,false);
    const b=oct(119.42,11.46);
    for(let j=2;j<b.length;j++)face(red,b[0],b[j],b[j-1]);
    for(const [nx,nz] of cardinal) {
      const p=wall(0,0,nx,nz);
      for(const s of sides)beam(p(s*11,110,10.81),p(s*7,120,14.51),.48,orange);
    }
  }
  const n=detail?20:10;
  lathe(m,0,0,[[217.26,4.21],[219.97,6.9,white],[221.73,7.02,steel],[222.3,7.12,lit],
    [226.86,7.12,pane],[227.64,7.35,white],[228.12,6.58,silver]],n);
  if(detail)for(let j=0;j<n;j++) {
    const x=7.18*Math.sin(j*tau/n),z=7.18*Math.cos(j*tau/n);
    beam([x,222,z],[x,227.51,z],.137,white);
  }
  for(const [h,r] of [[241,6.62],[246,6.59]]) {
    const col=enamel(m,h,true);
    tower(0,h,0,r,5,r,col,n);
    if(detail)for(let j=0;j<3;j++)tower(0,h+1+j*1.36,0,r+.23,.34,r+.16,h>242?red:grey,12);
  }
}

function antenna(m) {
  const {detail,beam,tower,night}=m;
  for(const [y,h] of [[251,23],[274,27],[301,10]]) {
    const col=enamel(m,y,true);
    if(!detail||y===301) {
      tower(0,y,0,1.79,h,1.63,col,6);
      continue;
    }
    tower(0,y,0,.57,h,.57,steel,6);
    for(const [x,z] of cardinal) {
      const p=wall(x*1.54,z*1.54,x,z);
      beam(p(-1.54,y),p(-1.54,y+h),.24,col);
      for(let j=0;j<6;j++) {
        const a=y+h*j/6,b=y+h*(j+1)/6;
        beam(p(-1.54,a),p(1.54,b),.145,col);
        beam(p(1.54,a),p(-1.54,b),.145,col);
        beam(p(-1.54,b),p(1.54,b),.18,col);
      }
    }
  }
  tower(0,311,0,.93,20.91,.37,enamel(m,311,true),6);
  tower(0,331.91,0,.49,1.09,.41,night?glow(0xff3422):red,6);
}

export function tokyoTower(m) {
  footTown(m);
  feet(m);
  shaft(m);
  lattice(m);
  platforms(m);
  antenna(m);
}
