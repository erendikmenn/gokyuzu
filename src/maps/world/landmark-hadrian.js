// Üçkapılar, Antalya. Three clear semicircular vaults. Their carved
// coffers and projecting cornice share a mesh with the two flanking towers.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { ashlar, travertine } from './landmark-kaleici.js';

const marble=0xf5eee4, fine=0xf1dfc4, beige=0xd4ba91, gold=0xbb996a;
const worn=0xcbb494, shade=0x996e4b, deep=0x745439, iron=0x514137;
const pitch=5.27,spring=4.12,radius=2.075,deck=6.66;
const light=m=>m.night?glow(0xffdca4):fine;

function vault(m,x) {
  const {detail,face}=m;
  const n=detail?15:9;
  const p=(i,r,z)=>[x+r*Math.cos(i*Math.PI/n),spring+r*Math.sin(i*Math.PI/n),z];
  for(let i=0;i<n;i++) {
    const j=i+1;
    if(!detail)face(beige,p(i,radius,-1.26),p(i,radius,1.26),p(j,radius,1.26),p(j,radius,-1.26));
    for(const s of sides) {
      const z=s*1.26;
      const band=(u,d,v,e,col)=>{
        const a=p(i,u,z+s*d),b=p(j,u,z+s*d),c=p(j,v,z+s*e),t=p(i,v,z+s*e);
        if(s<0)face(col,a,b,c,t);
        else face(col,b,a,t,c);
      };
      const a=p(i,2.537,z),b=p(j,2.537,z);
      const A=[a[0],deck,z],B=[b[0],deck,z];
      if(s>0)face(worn,b,a,A,B);
      else face(worn,a,b,B,A);
      if(!detail) {
        band(radius,0,2.537,0,light(m));
        continue;
      }
      band(radius,0,2.166,.057,fine);
      band(2.166,.057,2.252,.029,beige);
      band(2.252,.029,2.393,.072,i%2?light(m):m.night?glow(0xe1a05a):fine);
      band(2.393,.072,2.48,.146,marble);
      band(2.48,.146,2.537,0,shade);
    }
    if(!detail)continue;
    for(let k=0;k<5;k++) {
      const z=(k-2)*.504;
      const tile=(a,d,r)=>[p(i+a,r,z-d),p(i+a,r,z+d),p(j-a,r,z+d),p(j-a,r,z-d)];
      // The chamfer around each sunken rosette is visible from below.
      const inner=tile(.149,.17,2.15);
      m.skin(tile(0,.252,radius),inner,gold,false);
      face(deep,...inner);
      face(beige,p(i+.236,2.122,z),p(i+.5,2.122,z+.121),
        p(i+.764,2.122,z),p(i+.5,2.122,z-.121));
    }
  }
}

function column(m,x,s) {
  const {box,detail,face}=m;
  const z=s*3.53;
  box(x,-5,z,1.26,5.37,1.25,worn);
  box(x,.37,z,1.18,.29,1.18,fine,.93,.94);
  box(x,.66,z,.88,.874,.89,beige);
  box(x,1.534,z,.97,.186,.97,fine,1.18,1.18);
  if(detail) {
    box(x,.388,z,1.22,.084,1.211,gold);
    box(x,1.46,z,1.03,.073,1.04,fine);
    lathe(m,x,z,[[1.72,.433],[1.816,.416,fine],[1.885,.322,beige],[1.942,.358,marble],
      [2.041,.255,worn],[5.911,.214,m.night?glow(0x977451):marble],[5.971,.271,fine],[6.102,.253,gold],
      [6.401,.381,fine],[6.519,.437,beige]],10);
    for(let i=0;i<8;i++) {
      const a=i*tau/8,leaf=(o,h,r)=>[x+r*Math.sin(a+o),h,z+r*Math.cos(a+o)];
      face(marble,leaf(-.34,6.18,.332),leaf(0,5.986,.262),leaf(.34,6.18,.332),leaf(0,6.39,.489));
      face(creamShadow,leaf(-.223,6.386,.473),leaf(.223,6.386,.473),leaf(0,6.486,.42));
    }
    box(x,6.52,z,.871,.14,.88,fine);
  } else {
    m.tower(x,1.72,z,.293,4.31,.226,marble,6);
    box(x,6.03,z,.581,.63,.581,fine,.92,.92);
  }
  box(x,deck,2.642*s,1.21,.66,2.765,fine);
  box(x,7.32,2.831*s,1.43,.26,2.795,beige);
  box(x,7.58,2.991*s,1.61,.36,2.96,marble);
  if(!detail)return;
  face(shade,...m.rect(x,deck,s*2.635,1.21,2.75).reverse());
  box(x,6.12,1.536*s,.77,.541,.616,beige,1.167,1.16);
  box(x,7.89,2.96*s,1.73,.126,3.15,worn);
  for(let j=-2;j<=2;j++)box(x+j*.26,7.48,s*4.224,.134,.146,.179,shade);
}

const creamShadow=0xc1a376;
function gate(m) {
  const {detail,box,face}=m;
  for(const i of [-1,0,1])vault(m,i*pitch);
  for(const s of sides)for(const outer of [true,false]) {
    const x=(outer?8.125:2.635)*s,w=outer?1.56:1.12;
    box(x,-6,0,w+.64,6.48,3.54,worn);
    box(x,.48,0,w+.411,.21,3.1,fine,w+.16,2.877);
    box(x,.69,0,w,3.25,2.52,beige);
    box(x,3.94,0,w+.38,.18,2.87,fine,w+.48,3.15);
    const a=(outer?7.807:2.537)*s,b=(outer?8.905:2.733)*s;
    box((a+b)/2,spring,0,Math.abs(b-a),deck-spring,2.52,worn);
    if(detail)for(let j=0;j<5;j++)
      box(x,.75+j*.633,0,w+.026,.025,2.547,gold);
    for(const t of sides)column(m,(outer?7.905:2.635)*s,t);
  }
  box(0,deck,0,17.81,.31,2.901,fine);
  box(0,6.97,0,17.81,.35,3.021,beige);
  box(0,7.32,0,17.81,.25,3.279,gold);
  box(0,7.57,0,17.81,.37,3.791,worn);
  if(!detail)return;
  for(const s of sides) {
    const p=wall(0,s*1.892,0,s);
    for(let j=-2;j<=2;j+=2)for(let k=-8;k<=8;k++) {
      const u=j*pitch/2+k*.235;
      panel(m,p,u,7.429,.136,.142,-.207,fine);
      const v=u+.109;
      face(creamShadow,p(u,7.61,.027),p(v,7.771,.063),p(u,7.916,.026),p(u-.106,7.775,.055));
    }
  }
}

function bastion(m,s) {
  const {box,detail,night}=m;
  // The south tower (Julia Sancta) and the rebuilt northern tower have
  // unequal upper courses. Keep the walk behind the gate clear on both sides.
  const x=s*13.165,z=2.19,h=s>0?11.82:12.63;
  const w=8.52,d=14.22;
  box(x,-7,z,w,h+7,d,0xa18969);
  box(x,h,z,w+.122,.206,d+.14,worn);
  for(let i=0;i<4;i++) {
    const nx=Math.sin(i*tau/4),nz=Math.cos(i*tau/4);
    const p=wall(x+nx*w*.5,z+nz*d*.5,nx,nz),size=i%2?d:w;
    ashlar(m,p,size,-.38,h,19,i%2?12:7,.012,travertine,8+i+s);
    if(i===0||i===2) {
      panel(m,p,0,8.2,1.34,.536,.058,fine);
      if(detail)for(let j=-5;j<=5;j++)panel(m,p,j*.108,8.34,.044,.268,.081,shade);
    }
    if(i%2&&nx===-s) {
      const u=-nx*3.831;
      panel(m,p,u,7.56,.764,1.16,.06,iron);
      m.face(iron,p(u-.382,8.72,.06),p(u+.382,8.72,.06),p(u,8.99,.06));
    }
  }
  if(detail)for(let j=0;j<7;j++) {
    const v=z+(j-3)*1.98;
    box(x+s*3.561,h+.206,v,1.29,.35+.087*((j+3*s)**2%6),1.98,0xceb996);
    for(const t of sides)if((j+s+t+8)%4)
      box(x+(j-3)*1.147,h+.206,z+6.74*t,1.14,.19+.066*((j+4+t)**2%5),.699,worn);
  }
  const width=7.306;
  box(x,h+.206,z,width,.039,12.94,night?deep:shade);
}
export function hadrianGate(m) {
  gate(m);
  for(const s of sides)bastion(m,s);
}
