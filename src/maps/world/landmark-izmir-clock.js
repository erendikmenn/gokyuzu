// İzmir Saat Kulesi. The four sebils are on the narrow octagon faces.
// The iron gates and clock faces look through the diagonals between them.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { domeCap } from './landmark-ottoman.js';

const marble=0xf3eee5, stone=0xe7d9c6, cut=0xc0aa90, recess=0x776451;
const brass=0xb58645, iron=0x2b3435, green=0x74928d, rose=0xbf9992, shadow=0x4e3e36;
const polar=(i,r,y)=>[r*Math.sin(i),y,r*Math.cos(i)];
const lit=m=>m.night?glow(0xffcb84):marble;

function octagon(m,levels,angle=0) {
  const ring=(y,r,h)=>[[h,r],[r,h],[r,-h],[h,-r],[-h,-r],[-r,-h],[-r,h],[-h,r]]
    .map(([x,z])=>[x*Math.cos(angle)+z*Math.sin(angle),y,z*Math.cos(angle)-x*Math.sin(angle)]);
  let a=ring(...levels[0]);
  for(let i=1;i<levels.length;i++) {
    const [y,r,h,col]=levels[i],b=ring(y,r,h);
    m.skin(a,b,col,i===levels.length-1);
    a=b;
  }
}

// Shallow horseshoe opening. On the arcades the void below the arch is
// left empty. Where a railing is present the wrought iron has its own plane.
function arch(m,p,x,y,w,h,d,solid=false) {
  const {face,detail}=m,r=w*.53;
  const n=detail?10:4, top=y+h;
  const scale=solid?1.08:Math.min(1.62,h/(1.41*r));
  const centre=top-1.17*r*scale;
  const line=(j,k=1)=>{
    const a=(j/n-.5)*3.78;
    const f=solid||!detail?1:j%2?.97:.88;
    return p(x+k*r*Math.sin(a)*f,centre+scale*k*r*Math.cos(a)*f,d+(k>1?.027:0));
  };
  for(let j=0;j<n;j++) {
    const a=line(j),b=line(j+1);
    const u=j<n/2?-w*.63:w*.63;
    if(solid)face(iron,p(x,centre,d),b,a);
    else face(stone,a,b,p(x+u,top,d));
    if(detail)face(j%2?marble:cut,a,line(j,1.115),line(j+1,1.115),b);
  }
  if(solid) {
    face(iron,p(x-.5*w,y,d),p(x+.5*w,y,d),line(n),line(0));
    face(iron,line(0),line(n),p(x,centre,d));
    if(!detail)return;
    for(let j=-3;j<=3;j++)panel(m,p,x+j*w*.119,y,.034,h*.79,d+.027,bronze(m));
    for(let i=1;i<=5;i++)panel(m,p,x,y+i*h*.126,w,.032,d+.033,cut);
  } else face(stone,p(x-w*.63,top,d),line(n/2),p(x+w*.63,top,d));
}
const bronze=m=>m.night?glow(0xc89350):recess;

function base(m) {
  const outline=(r,h,b)=>Array.from({length:4},(_,i)=>{
    const a=i*tau/4,c=Math.cos(a),s=Math.sin(a);
    return [[-h,r],[h,r],[h,b],[b,h]].map(([x,z])=>[x*c+z*s,z*c-x*s]);
  }).flat();
  for(const [k,r] of [6.42,6.13,5.83,5.53].entries())
    prism(m,outline(r,2.74-.241*k,4.16-.216*k),k===0?-6:.25*k,.25*(k+1),k%2?stone:marble,marble);
  octagon(m,[[1,3.17,1.31],[1.46,3.17,1.31,marble],[1.61,3.1,1.26,cut],
    [4.5,3.1,1.26,stone],[4.68,3.22,1.33,marble],[4.92,3.27,1.39,cut],[5.04,3.27,1.39,stone],
    [5.12,2.91,1.21,marble],[5.52,2.91,1.21,stone]]);
  for(let i=0;i<4;i++) {
    const a=tau*(i+.5)/4,p=wall(0,0,Math.sin(a),Math.cos(a));
    arch(m,p,0,1.01,1.23,3.49,3.111,true);
    if(!m.detail)continue;
    for(const s of sides) {
      panel(m,p,s*.94,1.09,.059,3.41,3.105,cut);
      panel(m,p,s*1.04,1.09,.077,3.41,3.116,marble);
      for(let j=0;j<7;j++)panel(m,p,s*1.14,1.32+.44*j,.31,.022,3.128,recess);
    }
    panel(m,p,0,4.49,2.5,.061,3.127,cut);
  }
}

function fountain(m,i) {
  const {box,detail,tower}=m;
  const a=i*tau/4,nx=Math.sin(a),nz=Math.cos(a),p=wall(0,0,nx,nz);
  const x=4.08*nx,z=4.08*nz;
  const block=(y,w,h,d,c)=>box(x,y,z,i%2?d:w,h,i%2?w:d,c);
  block(1,2.68,.56,2.01,stone);
  block(1.56,2.75,.17,2.06,marble);
  block(4.47,2.83,.53,2.16,stone);
  block(4.91,2.94,.14,2.25,marble);
  for(const s of sides)for(const t of sides) {
    const [u,,v]=p(s*1.08,0,4.08+.792*t);
    const col=t===s?rose:green;
    tower(u,1.69,v,.123,2.67,.103,col,detail?7:4);
    if(detail) {
      tower(u,1.72,v,.181,.23,.158,marble,6);
      tower(u,3.52,v,.124,.27,.214,marble,6);
      tower(u,3.79,v,.196,.113,.196,cut,6);
    }
  }
  arch(m,p,0,3.47,1.74,1.35,4.925);
  for(const s of sides) {
    const b=a+s*tau/4,q=wall(x,z,Math.sin(b),Math.cos(b));
    arch(m,q,0,3.72,1.32,.93,1.117);
  }
  domeCap(m,x,5.05,z,1.01,.87,detail?10:5,detail?4:2,cut);
  tower(x,5.91,z,.071,.39,.025,brass,5);
  if(!detail)return;
  lathe(m,x,z,[[1.73,.183],[1.96,.13,marble],[2.47,.082,marble],
    [2.51,.32,marble],[2.72,.51,marble],[2.74,.44,lit(m)],[2.57,.22,cut]],10);
  // Three bowls and spouts on the outward faces of each pavilion.
  for(const t of [-1,0,1]) {
    const b=a+t*tau/4, u=Math.sin(b),v=Math.cos(b);
    const d=t?1.36:1.04, R=d+.22;
    const X=x+u*R,Z=z+v*R;
    box(X,1.05,Z,.75,.26,.75,stone,.93,.93);
    box(X,1.31,Z,.99,.091,.99,marble);
    box(X,1.401,Z,.78,.018,.78,green);
    m.beam([x+u*d,1.61,z+v*d],[X,1.58,Z],.046,brass);
  }
}

function arcade(m,y,r,h,n,upper) {
  const {detail,tower,beam}=m;
  const count=detail?n:n/2;
  const width=2*r*Math.sin(Math.PI/count);
  const height=upper?h*.55:h*.668;
  const radius=upper?.075:.089;
  for(let j=0;j<count;j++) {
    const a=(j+.5)*tau/count,b=(j+1)*tau/count;
    const [x,,z]=polar(a,r,0);
    tower(x,y,z,radius,h,radius,upper?marble:j%2?rose:green,detail?6:4);
    if(!detail)continue;
    const [X,,Z]=polar(b,r*Math.cos(Math.PI/count),0);
    const p=wall(X,Z,Math.sin(b),Math.cos(b));
    const archTop=h-(upper?.01:.26),curve=width*.75*.53;
    arch(m,p,0,y+height,width*.75,archTop-height,.04);
    tower(x,y+archTop-2.23*curve-.155,z,radius,.193,radius*1.86,lit(m),6);
    beam(p(-width*.5,y+h),p(width*.5,y+h),.057,cut);
  }
}

function shaft(m) {
  const {detail,night,face,tower,beam}=m;
  tower(0,5.45,0,1.91,2.28,1.91,night?glow(0xd38c45):shadow,8);
  arcade(m,5.52,2.71,2.19,24,false);
  octagon(m,[[7.48,2.68,1.17],[7.71,2.83,1.21,cut],[7.82,2.99,1.24,marble],[8.05,2.98,1.24,stone]]);
  const diagonal=tau/8;
  octagon(m,[[8.05,1.31,.88],[8.42,1.27,.81,marble],[15.94,1.21,.78,stone],
    [16.37,1.35,.89,cut],[16.61,1.49,1,stone],[16.93,1.52,1.02,marble],
    [17.06,1.44,.96,cut],[18.78,1.44,.96,stone],[19.02,1.59,1.07,cut],
    [19.17,1.63,1.11,marble],[19.33,1.56,1.02,stone]],diagonal);
  for(let i=0;i<4;i++) {
    const a=tau*(i+.5)/4,p=wall(0,0,Math.sin(a),Math.cos(a));
    dial(m,wall(1.459*Math.sin(a),1.459*Math.cos(a),Math.sin(a),Math.cos(a)),
      17.96,.375,night?glow(0xffedce):marble,iron,iron);
    if(!detail)continue;
    // Carved diamonds across the long recessed faces and a small muqarnas
    // balcony at the centre of each, above the pavilion roofs.
    for(let j=0;j<26;j++)for(let k=-2;k<=2;k++) {
      if((j>=9&&j<16&&Math.abs(k)<2)||(j>=22&&Math.abs(k)<2))continue;
      const y=8.58+j*.281,u=.286*k+(j%2?.059:-.059),d=1.306-j*.00231;
      const b=p(u,y,d+.034),l=p(u-.12,y,d),r=p(u+.12,y,d);
      face(cut,l,p(u,y-.127,d),b);
      face(marble,r,p(u,y+.127,d),b);
      face(stone,p(u,y-.127,d),r,b);
      face(recess,p(u,y+.127,d),l,b);
    }
    const petal=(j,r,d)=>p(r*Math.sin(tau*j/16),15.17+r*Math.cos(tau*j/16),d);
    for(let j=0;j<16;j++) {
      face(cut,petal(j,.48,1.267),petal(j+1,.48,1.267),petal(j+1,.39,1.291),petal(j,.39,1.291));
      face(j%2?marble:cut,petal(j,.39,1.28),petal(j+1,.39,1.28),petal(0,0,1.347));
    }
    for(const s of sides) {
      beam(p(s*.784,8.28,1.289),p(s*.761,15.98,1.243),.069,night?glow(0xd7a861):marble);
      panel(m,p,s*.71,17.31,.18,1.31,1.459,cut);
      for(let j=0;j<4;j++)panel(m,p,s*.71,17.44+j*.29,.14,.132,1.48,marble);
    }
    arch(m,p,0,11.91,.59,1.24,1.281,true);
    const [x,,z]=p(0,0,1.42);
    tower(x,11.19,z,.14,.49,.51,cut,8);
    tower(x,11.68,z,.51,.24,.51,marble,8);
    for(let k=-3;k<=3;k++) {
      const u=.26*k;
      face(cut,p(u-.119,16.71,1.535),p(u,16.19,1.45),p(u+.119,16.71,1.535));
      face(marble,p(u-.116,16.71,1.539),p(u,16.32,1.614),p(u,16.71,1.544));
    }
  }
  if(detail)for(const [n,r,y,h] of [[32,3.19,5.05,.24],[24,2.83,8.05,.27],[16,1.66,19.31,.38]]) {
    for(let j=0;j<n;j++) {
      const [x,,z]=polar((j+.5)*tau/n,r,0);
      tower(x,y,z,.087,h,.045,marble,4);
    }
  }
}

export function izmirClock(m) {
  base(m);
  for(let i=0;i<4;i++)fountain(m,i);
  shaft(m);
  const {detail,night,tower}=m;
  tower(0,19.33,0,.77,.38,.74,marble,8);
  arcade(m,19.61,.913,2.49,12,true);
  lathe(m,0,0,[[20.5,.36],[20.66,.51,brass],[20.98,.32,brass],[21.44,.29,bronze(m)],
    [21.58,.18,brass],[22.12,.09,iron]],detail?10:6);
  tower(0,22.08,0,1.069,.33,1.16,lit(m),12);
  domeCap(m,0,22.41,0,1.13,.97,detail?12:6,detail?5:2,0x86918c);
  tower(0,23.38,0,.124,.77,.069,brass,6);
  tower(0,24.15,0,.061,.85,.019,night?glow(0xffcb68):iron,5);
}
