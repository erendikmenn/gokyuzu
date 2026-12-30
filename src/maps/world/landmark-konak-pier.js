// Yerel +Z faces the shore. The customs buildings and later Büyük Hol
// share a quay, with a covered passage between the two different roof types.
import { gable, glow, panel, prism, sides, wall } from './landmark-architecture.js';

const ochre=0xe4b282, white=0xffedd3, stone=0xc8b9a3, brick=0xac6650;
const iron=0x4c5557, blue=0x7ba2ab, brown=0x754839, tile=0xbc6245, zinc=0x859396;
const quay=2.65;
const glass=(m,i)=>m.night&&i%4?glow(0xffcd80):i%2?0x36535c:0x3f4747;

function opening(m,p,u,y,w,h,depth,index) {
  const col=glass(m,index);
  panel(m,p,u,y-.12,w+.49,h+.22,depth,white);
  panel(m,p,u,y,w,h,depth+.044,col);
  if(!m.detail)return;
  panel(m,p,u,y,w*.061,h,depth+.068,iron);
  panel(m,p,u,y+.71*h,w,.101,depth+.095,iron);
  panel(m,p,u,y+h,w+.78,.12,depth+.107,white);
  m.face(white,p(u-w*.63,y+h+.08,depth+.089),p(u+w*.63,y+h+.08,depth+.089),
    p(u,y+h+.43,depth+.089));
  for(const t of sides) {
    const a=u+t*(.5*w+.17);
    panel(m,p,a,y-.18,.14,h+.21,depth+.128,stone);
    panel(m,p,a,y+h-.22,.34,.16,depth+.179,white);
  }
  panel(m,p,u,y-.154,w+.57,.16,depth+.123,white);
}

function facade(m,x,z,w,d,y,rise,colour) {
  const {detail,box,beam}=m;
  box(x,quay-.23,z,w,y-quay+.23,d,colour);
  const p=wall(x,z+d*.5);
  const shed=colour===stone;
  gable(m,p,w,d,y,rise,shed?zinc:tile,colour);
  box(x,y+rise-.059,z,.36,.22,d+.16,shed?iron:brick);
  if(detail&&!shed)for(const t of sides) {
    for(let k=1;k<=6;k++) {
      if(k===6&&x<0&&t>0)continue; // common valley belongs to the right roof
      const u=t*k*w/12,h=y+rise*(1-k/6)+.046;
      beam(p(u,h),p(u,h,-d),.054,k===6?brown:0xce7355);
    }
  }
  for(const s of sides) {
    const q=wall(x,z+s*d/2,0,s);
    panel(m,q,0,y-.27,w,.32,.057,white);
    for(const t of sides)beam(q(0,y+rise,.069),q(t*w*.5,y,.069),.149,white);
    if(!detail)continue;
    for(const t of sides)for(let j=0;j<10;j++) {
      const u=t*(w*.5-.33);
      panel(m,q,u,quay+(y-quay)*j/10,.61,(y-quay)/10-.072,.121,j%2?white:stone);
    }
    if(colour===ochre) {
      panel(m,q,0,y-.67,w,.16,.114,white);
      for(let j=-6;j<=6;j++)panel(m,q,j*w/13,y-.81,.35,.56,.151,stone);
    }
    const centre=y+rise*.464,r=.53;
    for(let j=0;j<12;j++) {
      const at=(i,r,d)=>q(r*Math.sin(i*Math.PI/6),centre+r*Math.cos(i*Math.PI/6),d);
      m.face(iron,q(0,centre,.067),at(j+1,r,.067),at(j,r,.067));
      m.face(white,at(j,r,.08),at(j+1,r,.08),at(j+1,r+.13,.085),at(j,r+.13,.085));
    }
    const n=colour===stone?3:4;
    for(let j=0;j<n;j++) {
      const u=(j+.5-n/2)*w/n;
      const door=j===(s<0?1:2);
      opening(m,q,u,door?quay+.06:quay+1.03,door?3.14:1.62,door?4.67:2.61,.09,j);
    }
  }
}

function greatHall(m) {
  const {detail,beam,box,face}=m;
  for(let i=-1;i<=1;i++) {
    const x=-51.81+i*16.37;
    facade(m,x,53.64,16.37,96.51,9.92,2.78,stone);
    // Pairs of pale glazed clerestories rise out of the grey pitched sheds.
    const span=82.2;
    for(const s of sides) {
      const a=z=>[x+3.33*s,11.63,z],b=z=>[x+.55*s,13.99,z];
      face(blue,a(12.53),a(12.53+span),b(12.53+span),b(12.53));
      face(zinc,a(12.53),b(12.53),[x,13.99,12.53],[x,12.58,12.53]);
      face(zinc,b(94.73),a(94.73),[x,12.58,94.73],[x,13.99,94.73]);
      if(!detail)continue;
      for(let j=0;j<=18;j++) {
        const z=12.53+j*span/18;
        beam(a(z),b(z),.102,iron);
      }
      beam(a(12.53),a(94.73),.092,white);
    }
    box(x,13.87,53.63,1.42,.26,span,white);
  }
  if(!detail)return;
  const p=wall(-76.365,53.64,-1,0);
  for(let i=0;i<18;i++) {
    const u=(i-8.5)*5.29;
    opening(m,p,u,quay+.67,2.22,3.77,.143,i);
    beam(p(u-2.57,quay,.18),p(u-2.57,10,.18),.17,iron);
  }
}

function customs(m) {
  const {box,beam,detail}=m;
  for(const s of sides) {
    facade(m,s*7.67-.51,75.08,15.34,53.62,10.17,3.17,ochre);
    facade(m,s*7.92-.14,2.34,15.84,91.84,9.01,2.99,brick);
    facade(m,s*7.56-.59,-77.86,15.12,46.92,8.12,2.57,0xb98e70);
    box(s*7.67-.51,quay,45.24,15.29,6.17,6.11,ochre);
    box(s*7.67-.51,quay+6.17,45.24,15.45,.46,6.32,tile);
  }
  // The cross-wing with the white upper storey faces the bay.
  box(-.31,quay,-48.91,30.02,12.97,11.31,white);
  box(-.31,15.62,-48.91,30.64,2.86,11.79,tile,20.72,.54);
  box(-.31,15.44,-48.91,30.63,.28,11.81,brown);
  for(const s of sides) {
    const p=wall(-.31,-48.91+5.655*s,0,s);
    for(let j=-3;j<=3;j++) {
      const u=j*4.07;
      if(detail)opening(m,p,u,quay+1.3,1.76,3.92,.068,j);
      opening(m,p,u,quay+8.36,1.58,2.88,.068,j);
    }
    const q=wall(-.31+15.01*s,-48.91,s,0);
    for(let k=0;k<2;k++)for(let j=-1;j<=1;j++)
      opening(m,q,j*3.04,quay+1.31+6.98*k,1.52,3.14,.099,j+k);
  }
  for(const [x,z,d,c] of [[14.83,75.08,53.62,ochre],[15.714,2.34,91.84,brick],[14.53,-77.86,46.92,stone]]) {
    const p=wall(x,z,1,0);
    const n=Math.round(d/4.82);
    if(detail)for(const y of [4.17,8.09])panel(m,p,0,y,d,.21,.078,white);
    for(let j=0;j<n;j++) {
      const u=(j+.5-n/2)*d/n;
      if(!detail) {
        panel(m,p,u,quay+.32,d/n-.75,3.61,.133,glass(m,j));
        continue;
      }
      const h=c===stone?3.63:4.4;
      opening(m,p,u,quay+.19,2.69,h,.122,j);
      beam(p(u-d/(2*n),quay,.175),p(u-d/(2*n),8.27,.175),.109,iron);
      if(z<12) {
        m.face(j%3?white:brick,p(u-2.32,quay+3.01,3.71),p(u+2.32,quay+3.01,3.71),
          p(u+2.32,quay+h+.5,.129),p(u-2.32,quay+h+.5,.129));
        beam(p(u-2.3,quay,3.69),p(u-2.3,quay+3.07,3.69),.086,brown);
      }
    }
  }
}

function arcade(m) {
  const {detail,box,beam}=m;
  const p=wall(-21.7,101.89);
  panel(m,p,0,quay,11.1,7.22,.012,glass(m,1));
  gable(m,p,11.35,97.5,9.87,1.55,zinc,blue);
  for(const s of sides) {
    const x=-21.7+s*5.39;
    box(x,quay,53.11,.34,7.26,97.53,iron);
    box(-21.7+s*2.14,10.96,53.11,.57,.084,96.61,blue);
  }
  if(!detail)return;
  for(let j=-4;j<=4;j++)panel(m,p,1.26*j,quay,.081,7.21,.075,iron);
  for(const y of [6.69,9.61])panel(m,p,0,y,11.09,.146,.109,iron);
  for(let j=0;j<18;j++)for(const s of sides) {
    const z=5.54+j*5.62;
    beam(p(s*5.69,9.91,-z),p(0,11.53,-z),.131,white);
  }
}

export function konakPier(m) {
  const edge=[[22.91,-109.77],[23.42,-2.36],[22.83,103.81],[-79.58,105.19],
    [-84.89,65.17],[-84.42,1.24],[-31.54,1.26],[-32.61,-109.09]];
  prism(m,edge,-10,quay,0x737270,0xb4ada0);
  customs(m);
  greatHall(m);
  arcade(m);
  if(!m.detail)return;
  for(const [x,z,X,Z] of [[22.41,-108.98,22.91,101.71],[-31.79,-108.28,-30.93,.44],
    [-31.69,-108.61,22.45,-109.07],[-83.71,2.12,-84.24,65.29]]) {
    const n=Math.ceil(Math.hypot(x-X,z-Z)/7);
    m.beam([x,quay+1.07,z],[X,quay+1.07,Z],.075,iron);
    for(let i=0;i<=n;i++) {
      const a=x+(X-x)*i/n,b=z+(Z-z)*i/n;
      m.tower(a,quay,b,.096,1.11,.084,iron,4);
      if(i%4===2) {
        m.tower(a,quay+1.11,b,.087,2.57,.062,iron,4);
        m.tower(a,quay+3.68,b,.24,.46,.33,m.night?glow(0xffd798):white,5);
      }
    }
  }
}
