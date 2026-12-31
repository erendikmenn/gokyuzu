// Como cathedral: Gothic nave, Renaissance apses, Juvarra's dome. +Z is the
// front on the Piazza del Duomo, the dome stands on the survey origin.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { lancet, rose } from './landmark-gothic.js';

const marble=0xd3ccbf, pale=0xe4ded2, shadeStone=0xb5ada0, roof=0x8c8478, copper=0x6fa08f, rib=0x86b3a2;
const glass=0x2e3742, dark=0x2b2723, gold=0xc6a24e;
const mid=-1, half=20.6, inner=9.6;
const window=m=>m.night?glow(0xc98f4e):glass;

function pinnacle(m,x,z,y,h,r=.55) {
  if(!m.detail) { m.tower(x,y,z,r,h,.05,pale,4); return; }
  m.box(x,y,z,2*r,h*.42,2*r,marble);
  m.box(x,y+h*.42,z,2.7*r,h*.05,2.7*r,pale);
  m.tower(x,y+h*.47,z,r,h*.53,.05,pale,4);
}

function nave(m) {
  const {box,detail,face}=m, from=9.6, to=61.6, z=(from+to)/2, l=to-from;
  box(mid,-6,z,2*half,25.2,l,marble);
  box(mid,19,z,2*inner,10.5,l,marble);
  const front=wall(mid,to);
  gable(m,front,2*inner+1,l,29.4,4.6,roof);
  // Lean-to roofs over the aisles.
  for(const s of sides) {
    const p=(x,y,z)=>[mid+s*x,y,z];
    const q=[p(half+.5,19.2,to),p(half+.5,19.2,from),p(inner,23.6,from),p(inner,23.6,to)];
    face(roof,...(s>0?q:q.reverse()));
    const flank=wall(mid+s*half,z,s,0), clere=wall(mid+s*inner,z,s,0);
    if(detail)for(const [y,h] of [[2.2,.5],[13.5,.4],[18.5,.8]])panel(m,flank,0,y,l,h,.35,pale);
    for(let i=0;i<5;i++) {
      const u=(i-2)*10.3;
      lancet(m,flank,u,5,2.4,9.6,window(m),pale,.3);
      if(detail)m.arch(...clere(u,24.8,.05),s*Math.PI/2,1.9,3.1,window(m),pale);
    }
    // Buttresses, thin next to the Broletto on the northern side.
    for(let i=0;i<6;i++) {
      const v=from+.8+i*10.1, tight=s<0&&v>44, out=tight?.7:1.7;
      if(v>to)continue;
      box(mid+s*(half+out/2),-6,v,out,25.6,1.7,marble);
      pinnacle(m,mid+s*(half+out/2-.2),v,19.6,7.5,tight?.4:.62);
    }
  }
}

function facade(m) {
  const {box,detail,face,beam}=m, z=61.6, p=wall(mid,z+1);
  // Three stepped bays between four piers of statues.
  const slab=(points,d,col)=>{
    const a=points.map(([u,y])=>p(u,y)),b=points.map(([u,y])=>p(u,y,-d));
    for(let i=2;i<a.length;i++){ face(col,a[0],a[i-1],a[i]); face(col,b[0],b[i],b[i-1]); }
    for(let i=0;i<a.length;i++){ const j=(i+1)%a.length; face(pale,b[i],b[j],a[j],a[i]); }
  };
  slab([[0,-6],[half,-6],[half,20.6],[inner,26],[inner,30],[0,36.8],[-inner,30],[-inner,26],[-half,20.6],[-half,-6]],1.6,pale);
  for(const u of [-half+.9,-inner,inner,half-.9]) {
    const wide=Math.abs(u)>12, h=wide?23:32.5, a=p(u,0,.4);
    box(a[0],-6,a[2],1.9,h+6,1.7,marble);
    if(detail)for(let y=6;y<h-3;y+=3.6) {
      panel(m,p,u,y,1,2.5,1.3,shadeStone);
      box(p(u,0,1.5)[0],y,p(u,0,1.5)[2],.6,2,.5,pale);
    }
    pinnacle(m,a[0],a[2],h,wide?9:10,.85);
  }
  // The gugliotto, a small columned spire on the gable, 45 m above the square.
  const [gx,,gz]=p(0,0,-.8);
  if(detail) {
    box(gx,35.4,gz,3,1.8,2.6,marble);
    for(let i=0;i<8;i++)m.tower(gx+1.15*Math.sin(i*tau/8),37.2,gz+1.15*Math.cos(i*tau/8),.14,3.2,.14,pale,4);
    m.tower(gx,40.4,gz,1.5,.5,1.4,pale,8);
    m.tower(gx,40.9,gz,1.05,3.2,.12,pale,8);
    beam([gx,44,gz],[gx,45,gz],.08,gold);
  } else m.tower(gx,36,gz,1.4,9,.1,pale,5);
  rose(m,p,21.8,3.4,marble,detail?24:12);
  for(const u of [-6,6])lancet(m,p,u,15.6,1.7,8.6,window(m),marble,.3);
  for(const u of [-15,15])lancet(m,p,u,11.4,1.7,7.2,window(m),marble,.3);
  m.arch(...p(0,0,.25),0,4.4,8.8,dark,marble);
  for(const u of [-15,15])m.arch(...p(u,0,.25),0,2.9,6.2,dark,marble);
  if(detail) {
    for(const [y,h] of [[1.2,.4],[10.4,.45],[14.6,.4]])for(const [u,w] of [[-15,8.6],[0,17],[15,8.6]])panel(m,p,u,y,w,h,.2,marble);
    // Row of niches with the saints over the main door.
    for(let i=-2;i<=2;i++) {
      panel(m,p,i*1.5,11.4,1.1,2.6,.25,shadeStone);
      const [x,,v]=p(i*1.5,0,.5); box(x,11.5,v,.5,1.9,.35,pale);
    }
    for(const s of sides)beam(p(s*inner,30.2,.3),p(0,37,.3),.3,marble);
  }
}

// One of the three equal apses: five sides of pilasters under a copper half dome.
function apse(m,x,z,a) {
  const {detail}=m, n=detail?16:8, r=8.6;
  lathe(m,x,z,[[-6,r],[10.6,r,marble],[11,r+.5,pale],[11.6,r+.5,pale],[11.7,r-.1,marble],[21.4,r-.1,marble],
    [21.8,r+.7,pale],[22.8,r+.7,pale],[23,r-.2,pale],[25.6,r-.9,copper],[27.7,r-2.6,copper],[29.2,r-5.2,copper],[29.9,.3,copper]],n);
  if(detail)m.tower(x,29.7,z,.5,2,.05,gold,6);
  for(let i=-2;i<=2;i++) {
    const t=a+i*.6,p=wall(x+(r-.05)*Math.cos(Math.PI/n)*Math.sin(t),z+(r-.05)*Math.cos(Math.PI/n)*Math.cos(t),Math.sin(t),Math.cos(t));
    panel(m,p,0,13.2,1.6,5.8,.2,window(m));
    if(!detail)continue;
    panel(m,p,0,3.4,1.5,5.2,.3,window(m));
    const q=wall(x+r*Math.sin(t+.3),z+r*Math.cos(t+.3),Math.sin(t+.3),Math.cos(t+.3));
    panel(m,q,0,-1,1,23,.3,pale);
  }
}

function dome(m) {
  const {box,detail}=m, n=8;
  // Crossing with short arms, all at the height of the nave.
  box(0,-6,-3.8,43,28.6,26.8,marble);
  box(0,22.6,-3.8,44,.9,27.8,pale);
  box(0,23.5,-3.8,43,3.8,26.8,roof,26,14);
  // The corners between the apses: two rows of windows, pilasters.
  for(const [x,z,nx,nz] of [[-14.8,-17.2,0,-1],[14.8,-17.2,0,-1],[-21.5,-12.6,-1,0],[21.5,-12.6,1,0]]) {
    const p=wall(x,z,nx,nz);
    for(const y of [3.4,13.2])panel(m,p,0,y,1.6,5.5,.2,window(m));
    if(detail)for(const u of [-2.9,2.9])panel(m,p,u,-1,1,23.4,.3,pale);
    if(detail)panel(m,p,0,10.6,8,.8,.3,pale);
  }
  box(0,22,0,19.4,11.4,19.4,marble);
  box(0,33.4,0,20.4,.8,20.4,pale);
  apse(m,0,-16.7,Math.PI); apse(m,-23.2,.1,-Math.PI/2); apse(m,20.9,.6,Math.PI/2);
  // Octagonal drum, flats to the four fronts.
  const ring=(y,r)=>Array.from({length:n},(_,i)=>[r*Math.sin((i+.5)*tau/n),y,r*Math.cos((i+.5)*tau/n)]);
  const rows=[[34.2,10],[36,10,marble],[36.2,9.4,pale],[46,9.4,marble],[46.3,10.5,pale],[47.2,10.5,pale],[47.3,9.7,marble],[49,9.7,marble]];
  let a=ring(...rows[0]);
  for(const [y,r,col] of rows.slice(1)){ const b=ring(y,r); m.skin(a,b,col,true); a=b; }
  for(let i=0;i<8;i++) {
    const t=i*tau/8,p=wall(9.4*Math.cos(Math.PI/8)*Math.sin(t),9.4*Math.cos(Math.PI/8)*Math.cos(t),Math.sin(t),Math.cos(t));
    if(detail)m.arch(...p(0,37.6,.08),t,2.4,6.8,window(m),pale);
    else panel(m,p,0,37.6,2.4,6.8,.1,window(m));
    const x=9.5*Math.sin(t+tau/16),z=9.5*Math.cos(t+tau/16);
    if(detail) {
      lathe(m,x,z,[[36.2,.75],[45.9,.65,pale]],6,false);
      lathe(m,x*1.05,z*1.05,[[47.2,.45],[48.6,.5,pale],[50,.05,pale]],5,false);
    }
  }
  // Copper shell in sixteen gores, ribs at the corners.
  const steps=detail?7:3, shell=[[49,9.5]];
  for(let j=1;j<=steps;j++) {
    const t=j/steps*1.38;
    shell.push([49+13.2*Math.sin(t)/Math.sin(1.38),9.5*Math.cos(t)+.2*t,copper]);
  }
  lathe(m,0,0,shell,detail?24:12);
  if(detail)for(let i=0;i<8;i++) {
    const t=(i+.5)*tau/8;
    for(let j=1;j<shell.length;j++) {
      const [[y,r],[Y,R]]=[shell[j-1],shell[j]];
      m.beam([r*Math.sin(t),y+.1,r*Math.cos(t)],[R*Math.sin(t),Y+.1,R*Math.cos(t)],.26,rib);
    }
    const u=i*tau/8,p=wall(8.9*Math.sin(u),8.9*Math.cos(u),Math.sin(u),Math.cos(u));
    panel(m,p,0,51.2,1.2,1.7,.6,dark);
  }
  lathe(m,0,0,[[61.9,2.6],[62.6,2.7,pale],[62.7,1.9,pale],[67.4,1.8,marble],[67.7,2.4,pale],[68.2,2.4,pale],
    [69.8,1.5,copper],[71.2,.5,copper],[72,.6,gold],[72.6,.1,gold]],detail?12:6);
  if(detail)for(let i=0;i<6;i++) {
    const t=i*tau/6,p=wall(1.75*Math.sin(t),1.75*Math.cos(t),Math.sin(t),Math.cos(t));
    panel(m,p,0,63.2,.9,3.4,.12,m.night?glow(0xffd48a):dark);
  }
  m.beam([0,72.4,0],[0,75,0],.13,gold);
  m.beam([-.8,74.1,0],[.8,74.1,0],.13,gold);
}

export function comoCathedral(m) {
  m.floodlight(0xffd9a6,(code,x,y)=>[glass,dark].includes(code)?.03:code===roof?.1:.42-.003*Math.max(0,y));
  nave(m);
  facade(m);
  dome(m);
}
