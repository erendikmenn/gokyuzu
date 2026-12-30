// Burj Al Arab. +Z faces the beach. The hotel is built around a bowed
// fabric atrium and two glazed wings with a separate external steel frame.
import { glow, pipe, prism, sides, tau } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const white=0xf7faf8, blue=0x25709a, navy=0x173e58, silver=0xa4bbc8, shadow=0x637787;
const steelBlue=0x7b9fb0, alloy=0xcbd7da;
const panes=[0x1c608b,0x225884,0x376e8a,0x195075,0x307fa1,0x4186a3,0x22628b];
// Section through the leading corner of the two wings. Width recedes as
// the steel bows away from the hotel to meet the top of the mast.
const rib=[
  [0,38.8,27.7],[35,39.8,32.47],[73,39.44,33.63],[106,38.5,31.9],
  [140,36.12,27.8],[174,31.84,21.7],[206,26.15,10.1],[226,21.47,-1.3],
  [246,14.34,-18.62],[260,9.43,-34.58],[273,2.63,-55.18],
];
function corner(y) {
  let j=1;
  while(j<rib.length-1&&rib[j][0]<y)j++;
  const [low,x,z]=rib[j-1],[high,X,Z]=rib[j],t=(y-low)/(high-low);
  return [x+(X-x)*t,z+(Z-z)*t];
}

// Twelve individual billows. Arched panel joints use a continuous function
// on the two principal axes so there is no daylight between fabric strips.
function sail(m) {
  const {face,detail,beam,night}=m;
  const nx=detail?12:6,ny=detail?5:2;
  function membrane(i,h) {
    const u=2*i/nx-1,y=7+h*16.4;
    const [w,z]=corner(y);
    const fold=2.36*Math.sin(Math.PI*(h-Math.floor(h)));
    return [u*w,y,z+(1-u*u)*(13.14-.037*y+fold)];
  }
  const fabric=[0xdae3e7,0xfafbf0,0xf0f2ed,0xe9eff1,0xe6eff8];
  for(let k=0;k<12;k++)for(let i=0;i<nx;i++) {
    const a=membrane(i,k),b=membrane(i+1,k);
    if(detail)beam(a,b,.117,silver);
    for(let j=0;j<ny;j++) {
      const f=k+j/ny,g=k+(j+1)/ny;
      const col=night?glow(j===0?0x4578b3:0x649cdb):fabric[j];
      face(col,membrane(i,f),membrane(i+1,f),membrane(i+1,g),membrane(i,g));
      if(detail&&i%3===0)beam(membrane(i,f),membrane(i,g),.068,silver);
    }
  }
  for(let i=0;i<nx;i++) {
    face(silver,membrane(i,12),membrane(i+1,12),[0,203.8,-52]);
    face(navy,membrane(i+1,0),membrane(i,0),[0,7,-52]);
  }
  for(const s of sides) {
    const end=membrane(s>0?nx:0,12),back=[6.76*s,203.8,-54.8];
    face(silver,[0,203.8,-52],s>0?end:back,s>0?back:end);
  }
}

function facade(m,s) {
  const {detail,night,beam,face}=m;
  // u = 0 at the sail, u = 1 at the lift core on the sea side.
  function p(u,y,d=0) {
    const [w,z]=corner(y);
    const x=w+(6.76-w)*u;
    return [s*(x+d),y,z-(z+54.8)*u];
  }
  const n=detail?28:14,N=detail?9:2;
  for(let j=0;j<n;j++) {
    const y=7+j*196.8/n,Y=y+196.8/n;
    for(let i=0;i<N;i++) {
      const u=(s>0?i:i+1)/N,v=(s>0?i+1:i)/N;
      const k=(i*13+29*j+5*i*j)%19;
      const glass=night&&k<4?glow(k%3?0xaddbf3:0xefbb72):panes[k%7];
      const h=Y-(detail?1.47:2.36);
      face(glass,p(u,y),p(v,y),p(v,h),p(u,h));
      face(white,p(u,h),p(v,h),p(v,Y),p(u,Y));
    }
    if(detail) {
      beam(p(.02,Y,.12),p(.98,Y,.12),.19,white);
      beam(p(0,y),p(0,Y),.97,white);
      beam(p(.091,y,.32),p(.091,Y,.32),.47,white);
      for(let k=1;k<8;k++) {
        const u=k/8;
        face(navy,p(u,y,.16),p(u+.0028,y,.16),p(u+.0028,Y,.16),p(u,Y,.16));
      }
    }
  }
  const lit=night?glow(0xa1cbfd):white;
  const arch=y=>{
    const [w,z]=corner(y),t=Math.min(1,(273-y)/68);
    return [s*(w+2.14*t),y,z-13.7*t];
  };
  const count=detail?30:12;
  for(let i=0;i<count;i++) {
    const a=arch(273*i/count),b=arch(273*(i+1)/count);
    const width=y=>y<240?5.25:5.25-(y-240)*.087;
    m.skin(m.rect(...a,4.04,width(a[1])),m.rect(...b,4.04,width(b[1])),lit,false);
    if(detail) {
      const line=([x,y,z])=>[x+s*2.07,y,z+.51];
      beam(line(a),line(b),.28,silver);
      if(i<22)beam(a,p(.21,a[1],1.12),.4,shadow);
    }
  }
  m.box(s*40.94,-9,14,5.1,10.28,7.9,white);
  // Three exposed triangulated ties transfer the curved members to the
  // sail's straight spine. The gap above the roof remains open to the sky.
  const spine=y=>[s*8.13,y,-54.07];
  for(const [low,high] of [[8,69],[69,132],[132,196]]) {
    const a=spine(low),b=arch(high);
    beam(a,b,detail?.54:.89,lit);
    beam(spine(high),b,1.69,lit);
    if(!detail)continue;
    const truss=(t,d)=>[a[0]+t*(b[0]-a[0])+s*.5,a[1]+t*(b[1]-a[1])+d,a[2]+t*(b[2]-a[2])];
    beam(truss(0,4.23),truss(1,4.23),.38,white);
    for(let i=0;i<11;i++) {
      beam(truss(i/11,0),truss((i+1)/11,4.23),.23,white);
      beam(truss((i+1)/11,0),truss((i+1)/11,4.23),.16,steelBlue);
    }
    for(const off of [-1,1]) {
      const step=t=>[a[0]+t*(b[0]-a[0])+s*1.12,high+off*1.23,a[2]+t*(b[2]-a[2])];
      beam(step(0),step(1),.29,white);
    }
  }
  if(detail)beam(arch(228),spine(202),.3,silver);
}

function helipad(m) {
  const {tower,beam,night,detail,face}=m;
  const x=2.13,z=28.19,y=212;
  const yellow=night?glow(0xffda69):0xffcf38;
  // The OSM way traces the touchdown deck. The circular safety edge extends
  // to the publicised 27 m overall diameter.
  lathe(m,x,z,[[205.14,2.15],[207.13,4.73,silver],[210.48,13.5,white],
    [211.78,13.5,white],[211.94,12.93,0x42685f]],detail?32:16);
  for(const s of sides) {
    beam([x,205.89,z],[x+s*6.66,187.17,9.72],1.23,white);
    beam([x+s*9.22,210.6,z-3.24],[x+s*13.8,195.6,12.13],.71,white);
  }
  m.box(x,206.96,12.92,4.71,2.48,12.68,white);
  if(!detail)return;
  const r=(i,R)=>[x+R*Math.sin(i*tau/32),211.99,z+R*Math.cos(i*tau/32)];
  for(let j=0;j<32;j++) {
    face(white,r(j,9.64),r(j,10.05),r(j+1,10.05),r(j+1,9.64));
    if(j%2===0) {
      const [a,,b]=r(j,13.22);
      tower(a,211.66,b,.19,.34,.16,night?glow(0x7fe8cc):silver,5);
    }
  }
  for(const s of sides)face(yellow,...m.rect(x+s*2.73,y,z,1.02,9.31));
  face(yellow,...m.rect(x,y,z,4.44,1.06));
}

function diningRoom(m) {
  const {detail,beam,night,box}=m;
  // Projecting transverse restaurant, with elliptical ends facing the sea.
  box(0,192.3,-66.02,17.6,6.76,24.12,white);
  const glass=night?glow(0x7fd5ee):blue;
  const n=detail?20:10;
  const deck=(y,rx,rz)=>Array.from({length:n},(_,j)=>[rx*Math.sin(tau*j/n),y,-79.3+rz*Math.cos(tau*j/n)]);
  const a=deck(192.91,20.16,6.88),b=deck(196.6,26.43,8.75);
  const c=deck(204.27,26.2,8.64),d=deck(205.57,27.14,9.18);
  m.skin(a,b,white,false);
  m.skin(b,c,glass,false);
  m.skin(c,d,white);
  for(let j=2;j<n;j++)m.face(shadow,a[0],a[j],a[j-1]);
  if(detail)for(let j=0;j<n;j++) {
    beam(b[j],c[j],.14,white);
    const p=i=>[b[i][0],200.9,b[i][2]];
    beam(p(j),p((j+1)%n),.19,white);
  }
}

export function burjAlArab(m) {
  const {tower,box,night,detail,beam}=m;
  const mast=night?glow(0x95baf1):white;
  const plan=[[-38.86,28],[-27,37],[-12,42],[0,43.31],[12,42],[27,37],[38.71,27.63],
    [16.46,-31.05],[1.12,-65.21],[-14,-32]];
  prism(m,plan,-8,7,navy,silver);
  box(-.25,-7,-20.57,60.46,12,20.67,white);
  const spine=[[-8.87,-49.2],[8.86,-49.2],[7,-61.7],[0,-65.36],[-7,-61.7]];
  prism(m,spine,-8,204.1,white);
  const upper=spine.map(([x,z])=>[x*.36,273,-56+(z+56)*.42]);
  m.skin(spine.map(([x,z])=>[x,204.1,z]),upper,white);
  tower(0,248,-56.94,3.1,25,2.21,mast,10);
  tower(0,273,-56.94,1.84,46.89,.92,mast,10);
  tower(0,319.89,-56.94,.83,1.11,.64,night?glow(0xff402f):alloy,6);
  for(const s of sides) {
    facade(m,s);
    beam([s*7.04,1,-61.67],[s*7.04,204.1,-61.67],.72,navy);
    if(!detail)continue;
    beam([s*4.12,204.11,-62.72],[s*1.53,272.87,-59.53],.31,silver);
    for(let k=0;k<14;k++) {
      const a=tau*(k-6.5)/71;
      const x=64.6*Math.sin(a),z=64.6*Math.cos(a)-21;
      if(s*x>0)beam([x,0,z],[x,7,z],.33,white);
    }
    for(let i=0;i<15;i++) {
      const x=7.32*s;
      pipe(m,[x,10.3+11.25*i,-56],[x+s*1.29,10.3+11.25*i,-56],.81,navy,8);
    }
  }
  sail(m);
  diningRoom(m);
  helipad(m);
}
