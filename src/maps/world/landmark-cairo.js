// The Great Sphinx, the Cairo Tower and the mosque of Muhammad Ali on the
// Citadel. The mosque is drawn with its courtyard towards +Z.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { alem, domeCap, drum, ogive, windowLight } from './landmark-ottoman.js';

// The Sphinx looks due east (+X). Each course of the body is one bed of the
// bedrock, so the bands of soft and hard limestone run on around the flanks.
export function sphinx(m) {
  const {detail,face,skin}=m;
  m.floodlight(0xffcf8a,(code,x,y)=>.34+.012*y);
  const beds=[0xc9a673,0xb58f60,0xd0ae7c,0xb8936a,0xc6a270,0xd6b684];
  const loft=(rings,colour,cap=true)=>{
    for(let j=1;j<rings.length;j++)skin(rings[j-1],rings[j],colour(j-1),cap&&j===rings.length-1);
  };
  // Plan of the body: chest to the east, haunches to the west.
  const n=detail?40:16;
  const body=(t,y)=>Array.from({length:n},(_,i)=>{
    const a=-i*tau/n,c=Math.cos(a),s=Math.sin(a);
    const x=-9.6+Math.sign(c)*28.2*Math.abs(c)**.62*(1-.13*t);
    const haunch=Math.max(0,1-Math.abs(x+27)/12),waist=x>14?.86:1;
    const w=(5.4+4.7*haunch*(1-.55*t))*waist*(1-.36*t**2);
    // The back is level, the rump lower than the shoulders.
    return [x,x<-22?y*(1-.12*(-22-x)/16*t):y,2+Math.sign(s)*w*Math.abs(s)**.55];
  });
  const levels=detail?[-6,1.4,2.7,3.6,5,6.1,7.4,8.4,9.6,10.6,11.4]:[-6,3.6,7.4,11.4];
  loft(levels.map((y,j)=>{
    const t=Math.max(0,y)/11.4,k=detail&&j&&j%2?.012:0;
    return body(t+k,y).map(p=>[p[0],p[1],p[2]]);
  }),j=>beds[j%beds.length]);
  // Masonry paws, each 15 m long, with the toes rounded at the end.
  for(const s of sides) {
    const z=s>0?7.4:-3;
    const paw=(k,y)=>[[16,-2.7],[33.6,-2.7],[36.2,-1.8],[36.8,0],[36.2,1.8],[33.6,2.7],[16,2.7]]
      .map(([x,v])=>[16+(x-16)*(1-.05*k),y,z+v*(1-.2*k)]).reverse();
    loft([paw(0,-6),paw(0,2.2),paw(.4,3.3),paw(1,4)],j=>[0xc7a878,0xd2b484,0xdabd8e][j]);
    if(detail)for(const v of [-1.1,0,1.1])m.beam([33,2.8,z+v],[36.9,.4,z+v],.14,0x8f7048);
    // Forelegs rise from the paws into the chest.
    m.box(14.6,0,z,8,6.6,4.6,0xc4a06e,5,3.4);
  }
  m.box(18.8,0,2.2,1.1,3.6,2.2,0xb88f73); // the Dream Stela
  // Head: the hood is widest below the ears and falls back to the crown, the
  // face stands out in front of it on the weathered neck.
  const head=(y,back,edge,front,wide,face)=>[[back,-wide*.5],[back+2.4,-wide*.93],[edge-.6,-wide],[edge,-face-.25],[front-1.1,-face],[front,-face*.45],
    [front,face*.45],[front-1.1,face],[edge,face+.25],[edge-.6,wide],[back+2.4,wide*.93],[back,wide*.5]].map(([x,z])=>[x,y,2+z]).reverse();
  loft([head(8,6,15.6,18.4,4.9,3.9),head(10.4,7,14.2,16.5,3.9,3),head(11.8,6.9,13.8,16.2,3.8,2.2),head(12.6,6.2,13.7,17.5,4.7,2.2),head(14.6,6,13.7,18,5.1,2.7),
    head(16.8,6.6,13.8,17.8,4.6,2.75),head(18.6,7.8,13.9,17.3,3.7,2.6),head(19.8,9.4,14,16.6,2.5,2),head(20.2,11.4,14,15.6,1.2,1)],
    j=>[0xb28d5e,0xaa8455,0xb08a5a,0xcfad79,0xd2b17f,0xcaa671,0xd4b482,0xd8b98a][j]);
  if(!detail)return;
  const f=wall(17.9,2,1,0);
  for(const e of sides) {
    panel(m,f,e*1.35,15.9,1.35,.5,.12,0x7d5e3b);
    panel(m,f,e*1.35,16.6,1.6,.22,.2,0xdcc092);
    // Ears.
    m.box(14.3,14.9,2+e*2.95,1,1.9,.7,0xbf9b68);
  }
  panel(m,f,0,14.4,1,1.3,.08,0xa07d50); // where the nose was
  panel(m,f,0,13.5,2.1,.26,.12,0x7b5c3a);
}

// Naoum Shebib's tower: a drum of lattice that narrows like the stem of a
// lotus and opens into a flower under the terraces.
export function cairoTower(m) {
  const {detail,night,beam}=m,concrete=0xd9cdb8,shade=night?glow(0x7d5a34):0x8d8270,pane=night?glow(0xf3cf8f):0x46545c;
  m.floodlight(0xffd9a0,(code,x,y)=>.62-.0012*y);
  const R=y=>y<96?6.9+2.9*Math.pow(1-y/96,1.7):6.9+2.6*Math.pow((y-96)/46,2.1);
  // Entrance block of pink granite, 20 m high in the survey. The steps and
  // the portal with the eagle are to the north.
  m.box(0,-6,0,23.4,26,24.6,0xb5917f,21.4,22.6);
  m.box(0,-6,-12.1,15,22.4,1.4,0xc6a591);
  const front=wall(0,-12.8,0,-1);
  panel(m,front,0,0,12.4,14.6,.1,pane);
  if(detail){panel(m,front,0,0,.8,14.6,.2,0xc6a591);panel(m,front,0,6.4,12.4,.6,.2,0xc6a591);}
  m.box(0,7.2,-13.1,4.2,6,.6,0x9c7360);
  // Low ranges of its garden, which touch the block. The map gives them no
  // height, so the city would raise blocks of flats against the tower.
  for(const ring of [[[-32,-28],[-31.5,-4.8],[-28.4,-1.2],[-25.3,-.2],[-11.7,-.2],[-11.7,7.5],[-31,8],[-30.5,26.6],[-33.1,32.7],[-38.8,29.7],[-40.3,-27.5]],
    [[2.6,43],[3.7,41.5],[9.9,44.1],[29,43.5],[29,51.3],[7.8,51.3],[-16.5,41.5],[-33.1,32.7],[-30.5,26.6],[-15.5,34.8],[0,40.5],[-.5,42]],[[-11.3,12.3],[11.9,12.1],[12.5,28.6],[-11.3,29.1]],
    [[29.5,-6.4],[28,-3.8],[24.9,-1.2],[20.7,-1],[20.7,3.9],[11.7,3.9],[11.4,-4.3],[13,-4.8],[13,-6.4],[22.3,-6.9],[23.8,-5.9],[22.8,-31.6],[24.4,-31.6],[24.4,-60.4],[28.5,-61]]])
    prism(m,ring,-6,5,0xc9b698,0xb9ac96);
  // The core shows through the lattice.
  const k=detail?12:5,core=[[1.4,5.2]];
  for(let j=1;j<=k;j++)core.push([142*j/k,R(142*j/k)-1.15,shade]);
  lathe(m,0,0,core,detail?20:10,false);
  const n=detail?16:8,rows=detail?17:7,top=142;
  const at=(i,y,r=R(y))=>[r*Math.sin(i*tau/n),y,r*Math.cos(i*tau/n)];
  for(let j=0;j<rows;j++) {
    const y=8.8+(top-8.8)*j/rows,Y=8.8+(top-8.8)*(j+1)/rows;
    for(let i=0;i<n;i++) {
      const a=i+(j%2)*.5;
      beam(at(a,y),at(a+.5,Y),detail?.42:.8,concrete);
      beam(at(a,y),at(a-.5,Y),detail?.42:.8,concrete);
    }
  }
  // Petals of the flower.
  const petals=detail?16:8;
  for(let i=0;i<petals;i++) {
    const p=(o,y,r)=>[r*Math.sin((i+o)*tau/petals),y,r*Math.cos((i+o)*tau/petals)];
    const low=[p(0,140,R(140)),p(1,140,R(140))],mid=[p(.02,146.6,10.3),p(.98,146.6,10.3)],tip=p(.5,151.4,11.2);
    m.face(concrete,low[0],low[1],mid[1],mid[0]);
    m.face(concrete,mid[0],mid[1],tip);
    const back=q=>[q[0]*.97,q[1]+.1,q[2]*.97];
    m.face(shade,back(low[1]),back(low[0]),back(mid[0]),back(mid[1]));
    m.face(shade,back(mid[1]),back(mid[0]),back(tip));
  }
  // Restaurant, café and the open terrace below the mast.
  lathe(m,0,0,[[142,8.4],[146.4,8.4,pane],[146.4,9.2,concrete],[147.4,9.2,concrete],[147.4,8.2,concrete],[150.8,8.2,pane],[150.8,8.9,concrete],
    [151.8,8.9,concrete],[151.8,7.6,concrete],[155,7.6,pane],[155,8.4,concrete],[156.4,8.4,concrete],[156.4,4.2,0xb9ad99],
    [161,3.8,concrete],[161,4.6,concrete],[162,4.6,concrete],[162,1.5,concrete],[170,1.25,concrete],[170.2,.8,0xb7473a],[176,.7,0xe8e6e0],[176.2,.55,0xb7473a],
    [182,.45,0xb7473a],[187,.18,night?glow(0xff3a28):0xe8e6e0]],detail?24:10);
  if(detail)for(let i=0;i<24;i++) {
    const a=i*tau/24,u=Math.sin(a),v=Math.cos(a);
    beam([8.25*u,156.4,8.25*v],[8.25*u,157.7,8.25*v],.09,0x8f9698);
  }
}

const brown=0xb79a76,alabaster=0xdccbab,trim=0xe6d9c0,tin=0xc3c8cb;

function pencil(m,x,z) {
  // Two fluted shafts of 82 m over the courtyard front.
  const {detail,night}=m,n=detail?12:6,light=night?glow(0xffd28a):trim;
  m.box(x,-6,z,6.2,25,6.2,brown);
  m.box(x,19,z,6.2,4.2,6.2,brown,4.6,4.6);
  const s=[[23.2,2.15],[27,1.95,trim],[45,1.8,brown]];
  for(const [y,r] of [[46,1.75],[62,1.6]]) {
    s.push([y,r+.05,brown],[y+1.6,r+1.05,trim],[y+1.6,r+1.15,trim],[y+2.8,r+1.15,light],[y+2.85,r-.1,trim]);
  }
  s.push([70.5,1.4,brown],[71.2,1.65,trim],[80.4,.14,0x9aa0a2]);
  lathe(m,x,z,s,n);
  alem(m,x,80.3,z,1.7);
  if(detail)for(let i=0;i<12;i++) {
    const a=i*tau/12,u=Math.sin(a),v=Math.cos(a);
    m.beam([x+2*u,27,z+2*v],[x+1.84*u,45.5,z+1.84*v],.1,0x8f7657);
  }
}
function turret(m,x,z,y,h,r) {
  const n=m.detail?8:5;
  lathe(m,x,z,[[y,r*1.25],[y+h*.12,r,brown],[y+h*.52,r*.94,brown],[y+h*.54,r*1.15,trim],[y+h*.6,r*.94,trim],[y+h,r*.9,brown]],n);
  domeCap(m,x,y+h,z,r*.98,r*.95,n,2,tin);
  alem(m,x,y+h+r*.9,z,1.5);
}

export function muhammadAli(m) {
  const {detail,night,box}=m,pane=windowLight(m);
  m.floodlight(0xffd5a0,(code,x,y)=>.5-.0035*y);
  // Prayer hall: alabaster below, brown limestone above.
  box(0,-8,0,46.6,18.4,46.6,alabaster);
  box(0,10.4,0,46.4,8.4,46.4,brown);
  box(0,18.8,0,47.4,.7,47.4,trim);
  for(const s of sides)for(const t of sides) {
    box(s*22.1,-8,t*22.1,6.2,26.8,6.2,brown);
    if(t<0)turret(m,s*22.1,-22.1,18.8,13.5,2.35);
  }
  for(let i=0;i<4;i++) {
    const a=i*tau/4,p=wall(23.35*Math.sin(a),23.35*Math.cos(a),Math.sin(a),Math.cos(a));
    if(!detail) {
      if(i)panel(m,p,0,12.3,34,2.6,.06,night?glow(0x8a5f2c):0x7c6a52);
      continue;
    }
    for(let j=-3.5;j<=3.5;j++) {
      if(i===2&&Math.abs(j)<3)continue;
      const u=j*4.7;
      panel(m,p,u,11,2.2,3.4,.05,trim);panel(m,p,u,11.3,1.5,2.8,.1,pane);
      ogive(m,p,u,15.2,1.9,2.9,.05,trim);ogive(m,p,u,15.4,1.2,2.3,.1,pane);
      if(i)panel(m,p,u,2.4,1.9,3.4,.08,pane);
    }
    panel(m,p,0,10,46,.5,.12,trim);
  }
  // Four half domes against the piers of the great dome, four small domes in
  // the corners: the plan of Sultanahmet.
  box(0,19.5,0,24.8,12.4,24.8,brown);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,x=11.6*Math.sin(a),z=11.6*Math.cos(a),n=detail?14:6;
    drum(m,x,19.5,z,10.6,3.6,n,brown,detail?1.15:0,a);
    domeCap(m,x,23.1,z,10.7,6.4,n,detail?5:2,tin,a,detail?2:0);
    const c=a+tau/8,q=22.7;
    drum(m,q*Math.sin(c),19.5,q*Math.cos(c),5,2.8,detail?12:6,brown,detail?1:0);
    domeCap(m,q*Math.sin(c),22.3,q*Math.cos(c),5.1,3.9,detail?12:6,detail?4:2,tin);
    alem(m,q*Math.sin(c),26.1,q*Math.cos(c),2.6);
    turret(m,16.6*Math.sin(c),16.6*Math.cos(c),29,9,1.75);
    box(15.2*Math.sin(c),19.5,15.2*Math.cos(c),5.4,9.6,5.4,brown);
  }
  drum(m,0,31.9,0,12,4.6,detail?28:12,brown,detail?1.2:0);
  lathe(m,0,0,[[36.5,12.4],[37.1,12.3,trim],[37.1,11.6,trim]],detail?28:12,false);
  domeCap(m,0,37.1,0,11.6,10.6,detail?28:12,detail?7:3,tin,null,detail?2:0);
  alem(m,0,47.6,0,4.4);
  // The mihrab stands out under its own half dome.
  box(0,-8,-27.2,21.2,20.6,7.8,alabaster);
  box(0,12.6,-27.2,21.8,.6,8.2,trim);
  drum(m,0,13.2,-23.3,7.6,1.8,detail?12:6,brown,detail?.9:0,Math.PI);
  domeCap(m,0,15,-23.3,7.7,3.9,detail?12:6,detail?4:2,tin,Math.PI);
  if(detail) {
    const p=wall(0,-31.1,0,-1);
    for(const u of [-7.4,-3.2,3.2,7.4]) {
      ogive(m,p,u,6.6,1.6,3.6,.08,pane);panel(m,p,u,1.8,1.6,3,.08,pane);
    }
    for(const s of sides)turret(m,s*9.6,-30,13.2,3,.9);
  }
  // Porticoes along both flanks of the hall.
  const post=night?glow(0xffce85):0xf1e8d6;
  for(const s of sides) {
    box(s*25.7,7.6,0,4.8,1.9,40,trim);
    for(let j=0;j<=9;j++) {
      const z=-19.8+j*4.4;
      if(detail||j%3===0)m.tower(s*27.7,-6,z,.42,13.6,.36,post,detail?8:4);
      if(detail&&j<9) {
        domeCap(m,s*25.7,9.5,z+2.2,1.9,1.2,8,2,tin);
        const p=wall(s*28.13,z+2.2,s,0);
        for(const t of sides)m.face(trim,p(t*2.2,5.2),p(t*1.5,6.7),p(0,7.6),p(t*2.2,7.6));
      }
    }
  }
  // Courtyard: arcades on four sides around the ablution fountain.
  const wing=(x,z,w,d,h=9,lip=.4)=>{box(x,-15,z,w,15+h,d,alabaster);box(x,h,z,w+lip,.6,d+lip,trim);};
  wing(0,77.1,55,5.6);
  for(const s of sides)wing(s*24.7,51.8,5,45.6,9,0);
  wing(0,26.5,45.4,5.6);
  const inner=[[0,29.3,0,1,45.4],[0,74.3,0,-1,44.6],[-22.2,52,1,0,45.2],[22.2,52,-1,0,45.2]];
  const outer=[[0,79.9,0,1,55],[27.2,52,1,0,45],[-27.2,52,-1,0,45]];
  for(const [x,z,u,v,w] of inner) {
    const p=wall(x,z,u,v),c=detail?11:4;
    for(let i=0;i<c;i++) {
      const b=(i-(c-1)/2)*w/c;
      ogive(m,p,b,0,w/c*.74,7.2,.08,night?glow(0x9a6b33):0x6b5a45);
      if(detail)panel(m,p,b+w/c/2,0,.6,6,.2,post);
    }
  }
  if(detail) {
    for(const [x,z,u,v,w] of outer)for(let i=0;i<9;i++) {
      const p=wall(x,z,u,v),b=(i-4)*w/9.4;
      if(u===0&&i===4)ogive(m,p,b,0,3.4,6.6,.08,0x4a3a2a);
      else panel(m,p,b,2.2,1.6,3.2,.08,pane);
    }
    for(let i=0;i<12;i++)for(const z of [26.4,77.1])if(z>30||(i&&i<11))domeCap(m,-24.6+i*4.47,9.6,z,1.95,1.3,8,2,tin);
    for(let i=0;i<9;i++)for(const s of sides)domeCap(m,s*24.7,9.6,33.6+i*4.6,1.95,1.3,8,2,tin);
  }
  box(0,-15,51.8,44.8,15.04,45.2,0xcfc4ad); // the marble paving
  lathe(m,-.4,51.3,[[0,5.4],[5.6,5.4,alabaster],[5.8,7.4,trim],[6.8,7.4,trim],[7,4.6,trim]],8);
  domeCap(m,-.4,7,51.3,4.6,3.4,detail?16:8,detail?4:2,tin);
  alem(m,-.4,10.3,51.3,1.8);
  // The clock given by Louis Philippe, over the entrance range.
  box(0,9.6,77.1,5,4,5,trim);
  box(0,13.6,77.1,3.8,9.4,3.8,0x9b8f76);
  for(let i=0;i<4;i++) {
    const p=wall(1.9*[0,1,0,-1][i],77.1+1.9*[1,0,-1,0][i],[0,1,0,-1][i],[1,0,-1,0][i]);
    panel(m,p,0,18.6,2.5,2.5,.08,night?glow(0xfff0cf):0xf1ecdf);
    if(detail){panel(m,p,-.04,19.8,.12,1,.12,0x33302b);ogive(m,p,0,14.4,1.7,3.3,.08,pane);}
  }
  box(0,23,77.1,4.6,.7,4.6,trim);
  domeCap(m,0,23.7,77.1,2,2.4,8,2,tin);
  alem(m,0,26,77.1,1.4);
  for(const s of sides)pencil(m,s*22.1,22.1);
}
