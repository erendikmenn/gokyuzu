// Restored Kalekapısı clock. The cut-stone square rises out of a much
// older, five-sided bastion. Three openings on each face frame the bell.
import { glow, wall, panel, prism, tau, sides } from './landmark-architecture.js';
import { ashlar, travertine, ensign } from './landmark-kaleici.js';
import { dial, lathe } from './landmark-classical.js';
import { domeCap, lead, ogive } from './landmark-ottoman.js';

const cream=0xe3d3b7, deep=0x503e2b, mortar=0xa08c70, oak=0xa3805d, stone=0xd5bd99;
const iron=0x2f3339, gold=0xb78348;
const base=[[-4.85,3.42],[4.85,3.42],[4.7,-1.17],[0,-3.65],[-4.7,-1.17]];
const scaled=k=>base.map(([x,z])=>[x*k,z*k]);

function rampart(m) {
  const {detail,face}=m;
  prism(m,base,-8,10.22,mortar,stone);
  prism(m,scaled(1.039),9.61,9.94,stone,cream);
  prism(m,scaled(1.021),9.39,9.61,oak);
  const ring=(k,y)=>base.map(([x,z])=>[x*k,y,z*k]);
  const edge=ring(1.012,10.88),inner=ring(.895,10.88);
  m.skin(ring(1,10.22),edge,stone,false);
  m.skin(inner,ring(.895,10.22),mortar,false);
  m.skin(edge,inner,cream,false);
  for(let i=0;i<base.length;i++) {
    const [x,z]=base[i],[X,Z]=base[(i+1)%base.length],w=Math.hypot(X-x,Z-z);
    const p=wall(.5*(X+x),.5*(Z+z),(z-Z)/w,(X-x)/w);
    ashlar(m,p,w,-.71,9.39,detail?25:1,Math.round(w/.72),.015,travertine,4*i);
    if(i===2||i===3) {
      const u=i===3?-.61:.32;
      panel(m,p,u,6.21,1.12,1.84,.054,deep);
      panel(m,p,u,6.22,.846,1.69,.093,iron);
      if(detail) {
        panel(m,p,u,8.05,1.58,.34,.146,cream);
        face(oak,p(u+.56,6.21,.059),p(u+.43,6.21,.11),p(u+.43,7.92,.11),p(u+.56,8.05,.059));
      }
    }
    if(i===0) {
      panel(m,p,0,-.45,1.43,3.21,.055,deep);
      panel(m,p,0,2.75,1.92,.29,.099,cream);
    }
    if(!detail)continue;
    const n=Math.ceil(w/.38);
    for(let j=0;j<n;j++) {
      const u=w*((j+.5)/n-.5);
      face(oak,p(u-.17,9.79,.24),p(u,9.52,.241),p(u+.17,9.79,.24));
      face(cream,p(u-.17,9.79,.24),p(u,9.52,.241),p(u,9.86,.305));
    }
  }
}

function surround(m,p,level) {
  const {face,night,detail}=m;
  const n=detail?32:12;
  const polar=(j,r,d)=>p(r*Math.sin(j*tau/n),level+r*Math.cos(j*tau/n),d);
  for(let i=0;i<n;i++) {
    face(oak,polar(i,.64,.064),polar(i+1,.64,.064),polar(i+1,.765,.108),polar(i,.765,.108));
    face(cream,polar(i,.765,.108),polar(i+1,.765,.108),polar(i+1,.71,.183),polar(i,.71,.183));
    face(deep,polar(i,.71,.183),polar(i+1,.71,.183),polar(i+1,.559,.132),polar(i,.559,.132));
    if(!detail)continue;
    face(iron,polar(i,.258,.224),polar(i+1,.258,.224),polar(i+1,.271,.224),polar(i,.271,.224));
  }
  dial(m,(u,y,d)=>p(u,y,.145+d),level,.518,night?glow(0xffefd1):0xf9f7f1,iron,iron);
  if(detail)for(let i=0;i<12;i++) {
    const a=i*tau/12;
    for(const s of sides) {
      const point=(r,t)=>p(r*Math.sin(a+t),level+r*Math.cos(a+t),.219);
      face(iron,point(.337,s*.023),point(.343,s*.096),point(.443,s*.146),point(.417,s*.111));
    }
  }
}

function bellGallery(m,p) {
  const {face,detail}=m;
  const top=17.89,base=16.71;
  const slots=[[-1.03,.286,.496],[0,.387,.536],[1.03,.286,.496]];
  if(!detail) {
    panel(m,p,0,base,3.98,top-base,0,stone);
    for(const [u,r,h] of slots)ogive(m,p,u,base,2*r,h+.18,.024,iron);
    return;
  }
  let edge=-1.99;
  for(const [u,r,h] of slots) {
    const center=base+h;
    panel(m,p,(edge+u-r)*.5,base,u-r-edge,top-base,0,stone);
    for(const s of sides) {
      face(oak,p(u+s*r,base),p(u+s*r,base,-.35),p(u+s*r,center,-.35),p(u+s*r,center));
      const curve=(j,d=0)=>p(u+s*r*(1-j/5),center+.267*Math.sqrt(j/5),d);
      for(let j=0;j<5;j++) {
        const a=curve(j),b=curve(j+1);
        face(oak,a,b,curve(j+1,-.35),curve(j,-.35));
        face(cream,a,b,[b[0],top,b[2]],[a[0],top,a[2]]);
        m.beam(curve(j,.024),curve(j+1,.024),.04,mortar);
      }
    }
    edge=u+r;
  }
  panel(m,p,(edge+1.99)*.5,base,1.99-edge,top-base,0,stone);
}

export function antalyaClock(m) {
  rampart(m);
  const {box,night,detail}=m;
  box(0,10.22,0,4.22,6.49,4.22,mortar);
  const light=night?glow(0xffce84):cream;
  for(let i=0;i<4;i++) {
    const nx=Math.sin(tau*i/4),nz=Math.cos(tau*i/4);
    const p=d=>wall(nx*d,nz*d,nx,nz),q=p(2.11);
    ashlar(m,q,4.22,10.22,16.71,21,7,.016,travertine,i+1);
    if(i===0||i===2) {
      ogive(m,q,0,10.22,.93,1.74,.054,deep);
      ogive(m,q,0,10.22,.71,1.58,.077,iron);
    }
    for(const s of sides) {
      panel(m,q,s*1.86,10.22,.47,6.49,.053,stone);
      if(detail)for(let j=0;j<19;j++)
        panel(m,q,s*1.86,10.31+.333*j,.477,.021,.081,mortar);
    }
    surround(m,q,14.15);
    bellGallery(m,p(1.99));
  }
  for(const [y,size,h,c] of [[12.47,4.34,.19,cream],[12.66,4.29,.081,oak],
    [15.52,4.4,.12,cream],[15.64,4.29,.11,stone],[16.25,4.32,.091,oak],
    [16.34,4.41,.17,stone],[16.51,4.54,.2,light],[17.89,4.14,.12,lead]])
    box(0,y,0,size,h,size,c);
  lathe(m,0,0,[[16.72,.46],[16.89,.44,gold],[17.1,.331,gold],[17.66,.249,oak],
    [17.92,.092,deep]],detail?12:6);
  m.tower(0,18.01,0,1.836,.53,1.819,lead,detail?32:12);
  domeCap(m,0,18.54,0,1.819,1.91,detail?32:12,detail?8:3,0x839197,null,detail?1:0);
  if(detail)for(let i=0;i<32;i++) {
    const a=i*tau/32,at=y=>[1.83*Math.sin(a),y,1.83*Math.cos(a)];
    m.beam(at(18.01),at(18.54),.047,0xabb8c3);
  }
  lathe(m,0,0,[[20.41,.081],[20.71,.133,gold],[20.84,.063,gold],[21.12,.093,gold],
    [21.27,.034,gold],[22,.014,light]],detail?8:5);
  ensign(m,1.61,10.22,1.58,10.36,1.22);
}
