// Atakule. The rebuilt podium fronts two streets. Its third, stepped and
// glazed side looks north over the Botanik Park slope.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const white=0xf3eee1, stone=0xcec8bc, silver=0x9fadb5, bronze=0x94775a;
const deep=0x1d3447, sky=0x6089a0, rail=0x435460, metal=0xbbc4c7;
const lit=m=>m.night?glow(0xffbc66):white;
const points=[[48.5,-8],[-22.9,53.3],[-28.8,56.5],[-36.6,56.1],[-42.1,53.3],
  [-47.6,47.8],[-51.3,39.1],[-54.9,26.3],[-68.7,-41.9],[-65.9,-42.3],[-61.3,-41],
  [-58.6,-43.7],[-38.5,-28.6],[-26.6,-20.8],[-23.3,-26.8],[-16.9,-24.5],
  [-19.7,-18.1],[-16.5,-16.7],[5.9,-13.5],[28.4,-14],[38.9,-15.8],[43,-14]];

function podium(m) {
  const {night,detail,beam,box}=m;
  prism(m,points,-14,20.48,rail,0x968e80);
  for(let i=0;i<points.length;i++) {
    const [x,z]=points[i],[X,Z]=points[(i+1)%points.length];
    const w=Math.hypot(X-x,Z-z);
    const p=wall((x+X)/2,(z+Z)/2,(Z-z)/w,(x-X)/w);
    const entrance=i>=1&&i<=5,park=i>=8;
    const fascia=entrance?(night?glow(0xf48137):0x914834):park?sky:white;
    panel(m,p,0,13.74,w,6.64,.123,fascia);
    panel(m,p,0,12.77,w,1,.155,metal);
    panel(m,p,0,20.22,w,.36,.167,white);
    if(!detail)continue;
    const n=Math.ceil(w/2.6);
    for(let j=0;j<n;j++) {
      const u=(j+.5)*w/n-w/2;
      const mullion=u-w/(2*n);
      for(let k=park?-2:0;k<3;k++) {
        const y=k*4.39;
        const c=night&&(i+j+k*2)%4?glow(k===1?0xb29876:0x7b95a2):k%2?deep:sky;
        panel(m,p,u,y,w/n-.12,4.01,.078,c);
      }
      beam(p(mullion,park?-7.5:0,.14),p(mullion,12.93,.14),.105,entrance?bronze:silver);
      if(!entrance)panel(m,p,mullion,13.79,.129,6.51,.169,park?rail:0xc6d0ce);
      if(!park&&!entrance&&Math.abs(u)<w*.26)for(const s of sides)
        beam(p(u+s*w/n*.5,7.31,.22),p(u-s*w/n*.5,12.77,.22),.122,metal);
    }
    if(park) {
      for(const y of [3.94,8.45,16.7])panel(m,p,0,y,w,.25,.19,white);
      continue;
    }
    if(entrance) {
      beam(p(-w/2,4.2,.28),p(-w/2,12.88,.28),.31,bronze);
      for(let j=0;j<n;j++) {
        const u=(j+.5)*w/n-w/2;
        panel(m,p,u,13.9,w/n-.05,6.23,.16,[0xad4a2b,0xb67550,0xd99269,0x91312e][(i+j)%4]);
      }
    } else {
      for(let j=0;j<2;j++)panel(m,p,0,6.92+j*5.74,w,.38,.24,white);
    }
  }
  // Recessed roof terrace, two planted bands and the curved skylight.
  prism(m,[[-54,-21],[-34,-16],[-16,-9],[-9,-5],[-7,4],[-19,18],[-45,24]],20.48,22.81,white,0x747f5b);
  prism(m,[[-39,46],[-44,36],[-17,24],[-15,36],[-27,46]],20.48,21.82,stone,0x6a814a);
  prism(m,[[7,-11],[35,-11],[16,5],[6,7]],20.48,23.51,sky,metal);
  if(!detail)return;
  const at=(i,z)=>{
    const a=i*Math.PI/9;
    return [-30-10.32*Math.cos(a),22.79+3.94*Math.sin(a),z];
  };
  for(let i=0;i<9;i++) {
    m.face(i%2?sky:0x49768c,at(i,14.23),at(i+1,14.23),at(i+1,-10.71),at(i,-10.71));
    beam(at(i,14.23),at(i,-10.71),.093,metal);
    for(let j=0;j<8;j++) {
      const z=14.23-j*24.94/7;
      beam(at(i,z),at(i+1,z),.123,silver);
    }
  }
  for(const z of [14.23,-10.71])for(let j=1;j<9;j++)m.face(deep,at(0,z),at(j,z),at(j+1,z));
  for(let j=0;j<4;j++)box(-38+j*5.3,21.59,36.3-j*1.7,3.77,.82,3.91,rail);
  for(let j=0;j<6;j++)box(11+j*2.6,23.52,-7.64,1.97,.35,5.04,silver);
  for(let j=0;j<7;j++)box(-49,20.48,-10+j*4,2.7,1.41,2.9,stone);
}

function core(m) {
  const {detail,night,face,beam}=m;
  const az=.65,pane=night?glow(0x5d8caf):deep;
  for(let i=0;i<4;i++) {
    const a=az+i*tau/4;
    const p=wall(0,0,Math.sin(a),Math.cos(a));
    face(i%2?white:stone,p(-3.48,20,3.48),p(3.48,20,3.48),p(3.01,99.8,3.01),p(-3.01,99.8,3.01));
    if(i%2===0) {
      face(pane,p(-1.27,20.46,3.54),p(1.27,20.46,3.54),p(1.13,94.28,3.11),p(-1.13,94.28,3.11));
      if(detail) {
        for(const u of [-1.37,0,1.37])beam(p(u,20.48,3.54),p(u*.88,94.23,3.12),.109,metal);
        for(let j=1;j<26;j++) {
          const y=20.53+2.83*j;
          panel(m,p,0,y,2.16,.1,3.6-.00572*(y-20),rail);
        }
      }
    }
    if(detail) {
      beam(p(-3.48,20.52,3.48),p(-3.01,99.8,3.01),.13,night?glow(0xff9c55):white);
      panel(m,p,0,94.31,6.17,.146,3.105,silver);
    }
  }
}

function decks(m) {
  const {detail,night,beam}=m;
  const glass=night?glow(0xfdd29b):0x354e62;
  const terrace=[[99.18,4.12],[99.52,6.86,lit(m)],[99.8,6.86,white],
    [102.56,6.78,glass],[102.89,9.07,lit(m)],[103.8,9.07,white],
    [103.89,4.87,silver],[107.02,4.81,stone]];
  lathe(m,0,0,terrace,12,false);
  const led=night?glow(0xff9141):stone;
  lathe(m,0,0,[[106.42,4.78],[107.61,7.62,led],[108.27,10,led],[108.9,11.45,led],
    [109.27,11.45,silver],[111.47,11.42,stone],[111.8,11.46,white],
    [112.15,10.68,rail]],detail?32:12,false);
  if(!detail)return;
  for(let j=0;j<48;j++) {
    const polar=(i,r,y)=>[r*Math.sin(tau*i/48),y,r*Math.cos(tau*i/48)];
    beam(polar(j,6.88,99.8),polar(j,6.84,102.63),.079,rail);
    beam(polar(j,11.49,109.12),polar(j,11.37,112.79),.062,metal);
    if(j%2===0) {
      beam(polar(j,9.05,103.78),polar(j,9.05,105.07),.078,bronze);
      beam(polar(j,9.05,105.07),polar(j+2,9.05,105.07),.085,rail);
      m.face(sky,polar(j,9,103.8),polar(j+2,9,103.8),polar(j+2,9,105),polar(j,9,105));
    }
    if(j%4===0)beam(polar(j,4.78,106.39),polar(j,11.35,108.96),.128,led);
  }
}

// Offset the nodes by half a bay between rings. Each bar is shared by two
// adjacent triangles, including those straddling the angle wrap.
function crown(m) {
  const {detail,night,face,beam,tower}=m;
  const n=detail?24:12;
  const bars=night?glow(0xffac51):metal;
  const glaze=[0x183544,0x2d4658,0x365d71,0x243950];
  const sections=[[112.1,10.69],[114.22,10.59],[116.39,10.05],[118.2,9.06],
    [120.08,7.47],[121.69,5.42],[122.79,2.91]];
  const point=(i,k)=>{
    const [y,r]=sections[k],a=tau*(i+.5*k)/n;
    return [r*Math.sin(a),y,r*Math.cos(a)];
  };
  for(let k=0;k<sections.length-1;k++)for(let i=0;i<n;i++) {
    const a=point(i,k),b=point(i+1,k),c=point(i,k+1),d=point(i-1,k+1);
    const g=night&&k===1&&i%3===0?glow(0xb47946):glaze[(i+k)%4];
    face(g,a,b,c);
    face(glaze[(i+k+1)%4],a,c,d);
    if(!detail)continue;
    beam(a,b,.079,bars);
    beam(a,c,.105,bars);
    beam(a,d,.105,bars);
  }
  tower(0,122.65,0,3.14,.42,1.03,bars,n);
  tower(0,123.07,0,.12,1.93,.078,night?glow(0xff4527):rail,5);
  if(detail)for(let i=0;i<6;i++) {
    const a=i*tau/6;
    beam([1.09*Math.sin(a),123.01,1.09*Math.cos(a)],[0,124.29,0],.042,metal);
  }
}

export function atakule(m) {
  podium(m);
  core(m);
  decks(m);
  crown(m);
}
