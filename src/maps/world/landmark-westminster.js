// Palace of Westminster. +X faces the Thames and -Z the clock tower, which
// stays a separate landmark. Coordinates are metres on the palace grid.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const stone=0xd3b684, pale=0xe2cb9e, dim=0xb3966a, deep=0x8d7550;
const slate=0x747b80, iron=0x8a8f8f, glass=0x3b4148, black=0x24231f, gold=0xd9a83a;

const lit=(m,i,j)=>m.night&&(i*5+j*7)%13<4?glow(0xffd391):glass;
// One pane stands for two bays and all their storeys: some are half bright.
const far=(m,i,n)=>m.night&&(i*7+n*3)%5<3?glow(0xc9a25c):glass;

// Outward wall frame from its left end to its right end, seen from outside.
function facade(a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  return {p:wall((a[0]+b[0])/2,(a[1]+b[1])/2,-dz/length,dx/length),length};
}

// Three exposed sides of a buttress and its gablet.
function pier(m,p,u,y,w,h,d,col) {
  const r=w/2;
  m.face(col,p(u-r,y,d),p(u+r,y,d),p(u+r,y+h,d),p(u-r,y+h,d));
  m.face(col,p(u+r,y,d),p(u+r,y,0),p(u+r,y+h,0),p(u+r,y+h,d));
  m.face(col,p(u-r,y,0),p(u-r,y,d),p(u-r,y+h,d),p(u-r,y+h,0));
}

function pinnacle(m,p,u,y,w,h,d) {
  const r=w/2, tip=p(u,y+h,d-r), base=[p(u-r,y,d),p(u+r,y,d),p(u+r,y,d-w),p(u-r,y,d-w)];
  for(let i=0;i<4;i++)if(i!==2)m.face(pale,base[i],base[(i+1)%4],tip);
}

// Perpendicular bays: buttress, pinnacle, traceried windows and carved bands.
function bays(m,a,b,n,h,rows) {
  const {p,length}=facade(a,b), step=length/n;
  if(!m.detail) {
    // Two bays share one opening and one pinnacle in the distance.
    const k=Math.ceil(n/2), wide=length/k;
    for(let i=0;i<k;i++) {
      const u=(i+.5)*wide-length/2;
      panel(m,p,u,2,wide*.4,h-4,.16,far(m,i,n));
      pinnacle(m,p,u-wide/2,h,1.5,4.4,.5);
    }
    panel(m,p,0,h*.52,length,1.5,.24,stone);
    return;
  }
  for(let i=0;i<=n;i++) {
    const u=i*step-length/2;
    pier(m,p,u,-8,1.15,h+9.4,.85,pale);
    pinnacle(m,p,u,h+1.4,1.35,3.7,.95);
    if(i===n)continue;
    rows.forEach(([y,t],j)=>{
      const w=Math.min(step-1.9,3.3), c=u+step/2;
      panel(m,p,c,y,w,t,.12,lit(m,i+Math.round(Math.abs(a[0]+a[1])),j));
      panel(m,p,c,y,.26,t,.22,pale);
      panel(m,p,c,y+t*.56,w,.24,.2,pale);
    });
  }
  for(let j=0;j<rows.length;j++) {
    const y=rows[j][0]+rows[j][1]+.3, next=rows[j+1]?.[0]??h-.2;
    panel(m,p,0,y,length,Math.max(.4,next-y-.45),.1,dim);
    panel(m,p,0,y,length,.28,.36,pale);
  }
  panel(m,p,0,h-.2,length,1.3,.3,pale);
}

// Plain court elevation without buttresses.
function panes(m,a,b,n,rows) {
  const {p,length}=facade(a,b), k=m.detail?n:Math.ceil(n/2), step=length/k;
  for(let i=0;i<k;i++)rows.forEach(([y,h],j)=>{
    if(m.detail||!j)panel(m,p,(i+.5)*step-length/2,y,step*.46,m.detail?h:rows.at(-1)[0]+rows.at(-1)[1]-y,.12,m.detail?lit(m,i,j):far(m,i,n));
  });
}

// A range on the palace grid with its iron-tiled roof.
function range(m,x0,x1,z0,z1,h,ridge=0,col=stone) {
  const x=(x0+x1)/2, z=(z0+z1)/2, w=x1-x0, d=z1-z0;
  m.box(x,-8,z,w,h+8,d,col);
  if(m.detail&&h>=12)m.box(x,h,z,w,.9,d,pale,w-.4,d-.4);
  if(!ridge)return;
  const in_=Math.min(w,d)-1.6;
  m.box(x,h+(m.detail?.6:0),z,w-.9,ridge-h-.6,d-.9,slate,w-in_,d-in_);
}

// Octagonal corner turret with a panelled shaft, crown and crocketed spire.
function turret(m,x,z,r,base,crown,tip) {
  if(!m.detail)return lathe(m,x,z,[[base,r],[crown,r,stone],[tip,.1,pale]],4,false);
  lathe(m,x,z,[[base,r],[crown-1.4,r,stone],[crown-1.1,r*1.25,pale],[crown+1.4,r*.8,dim],[tip,.08,pale]],r<1.5?6:8,false);
}

// Square tower on the river front.
function pavilion(m,x,z,w,d,h,tip,faces) {
  const {box,detail}=m;
  box(x,-8,z,w,h+8,d,stone);
  box(x,h-.3,z,w+.7,1.6,d+.7,pale);
  box(x,h+1.3,z,w-1.6,3,d-1.6,slate,w-6,d-6);
  for(const s of sides)for(const t of sides)turret(m,x+s*(w/2-.1),z+t*(d/2-.1),1.15,detail?-8:h-6,h+3.2,tip);
  for(const [nx,nz] of faces) {
    const p=wall(x+nx*w/2,z+nz*d/2,nx,nz), wide=(nx?d:w)-4;
    if(!detail){panel(m,p,0,3,wide*.62,h-6,.14,far(m,1,Math.round(x+z)));continue;}
    [[2,4.2],[8,4.6],[14.4,4.6],[21,3.8],[h-7,3.6]].forEach(([y,t],j)=>{
      panel(m,p,0,y,wide,t,.14,lit(m,Math.round(x+z)+90,j));
      for(const k of [-.3,-.1,.1,.3])panel(m,p,k*wide,y,.24,t,.26,pale);
      panel(m,p,0,y+t*.55,wide,.24,.24,pale);
      panel(m,p,0,y+t+.35,wide+1.6,.35,.4,pale);
    });
  }
}

function riverFront(m) {
  const rows=[[1.6,4],[7.6,5],[14.4,3.6]];
  range(m,21.6,36.4,-96,-31,19.6,24.6);
  range(m,26.6,36.4,-23,39.7,22.6,27.6);
  range(m,21.6,36.4,48,113,19.6,24.6);
  bays(m,[36.4,-31.4],[36.4,-95.6],13,19.6,rows);
  bays(m,[36.4,39.6],[36.4,-22.8],12,22.6,[...rows,[19.1,2.6]]);
  bays(m,[36.4,112.6],[36.4,48.4],13,19.6,rows);
  pavilion(m,31.3,-27,10.6,8.4,33,45,[[1,0]]);
  pavilion(m,31.4,43.9,10.6,8.4,33,45,[[1,0]]);
  for(const s of sides) {
    // Two-tower end pavilions stand forward onto the terrace.
    const outer=s<0?-120.5:137, inner=s<0?-100.3:117, mid=(outer+inner)/2;
    pavilion(m,41.5,outer,11,8.8,30.5,41,[[1,0],[0,s]]);
    pavilion(m,41.5,inner,11,8.6,30.5,41,[[1,0],[0,-s]]);
    range(m,37.4,46.4,mid-6.2,mid+6.2,21.6,26);
    bays(m,[46.4,mid+4.8],[46.4,mid-4.8],2,21.6,[...rows,[19,1.8]]);
    range(m,21.8,37,Math.min(inner-s*3,outer-s*4),Math.max(inner-s*3,outer-s*4),19.6,23);
  }
  // Terrace between the pavilions and the embankment wall.
  m.box(41.5,-10,8.3,10.4,10.9,204,dim);
  if(m.detail)for(let i=0;i<20;i++)m.box(43.7,.9,-86+i*9.9,3.4,2.6,8.4,i<7?0xc7cbbf:0xd6d8d5,2.4,8);
}

function westminsterHall(m) {
  const {box,detail}=m, nx=.047, nz=-.9989;
  const north=wall(-60.5,-75,nx,nz), L=74;
  const at=(u,y,v)=>north(u,y,-v);
  const ring=(y,a,b,c,d)=>[at(a,y,d),at(b,y,d),at(b,y,c),at(a,y,c)].reverse();
  m.skin(ring(-8,-11.7,11.7,0,L),ring(15,-11.7,11.7,0,L),stone,false);
  gable(m,north,24.4,L,14.8,13.4,slate,stone);
  // Lower aisle against Old Palace Yard. u is west-positive in this frame.
  m.skin(ring(-8,11.7,17,9,L-6),ring(9.4,11.7,15.6,9,L-6),stone);
  if(detail)for(let i=0;i<7;i++) {
    const v=13+i*9, a=at(16.8,0,v), b=at(11.8,14.5,v);
    box(a[0],-8,a[2],2.4,17.5,1.5,pale,1.6,1.2);
    m.beam([a[0],8.5,a[2]],b,.55,pale);
    panel(m,wall(at(16,0,v+4.5)[0],at(16,0,v+4.5)[2],-.9989,-.047),0,2,4,4.6,.6,glass);
    // Dormers between the principal trusses.
    for(const s of sides) {
      const q=at(s*8.6,18.4,v+3);
      box(q[0],q[1],q[2],2.2,2.6,2,iron,.5,2);
    }
  }
  // North front: porch towers, great window and gable pinnacle.
  for(const s of sides) {
    const c=at(s*10.6,0,-2.6);
    box(c[0],-8,c[2],6.8,29,6.4,stone);
    box(c[0],21,c[2],7.4,1.2,7,pale);
    for(const a of detail?sides:[])for(const b of sides)box(c[0]+a*3,22.2,c[2]+b*2.8,.9,3.2,.9,pale,.1,.1);
    if(detail)for(const y of [8,14.5])panel(m,wall(c[0],c[2]-3.2,0,-1),0,y,2.2,4,.12,glass);
  }
  m.arch(...north(0,8.5,.5),Math.PI,8.6,12.5,m.night?glow(0xffd391):glass,detail?pale:undefined);
  m.arch(...north(0,0,.5),Math.PI,5,7,black,detail?pale:undefined);
  const ridge=north(0,28,0);
  m.beam(ridge,[ridge[0],33,ridge[2]],.35,pale);
}

function stStephens(m) {
  const {detail}=m;
  // The hall lies a few degrees off the grid, like Westminster Hall.
  const {p,length}=facade([-80.6,13],[-19,15.2]);
  const q=(u,y,d)=>p(u,y,d);
  const ring=(y,i)=>[q(-length/2+i,y,-i),q(length/2-i,y,-i),q(length/2-i,y,-13.4+i),q(-length/2+i,y,-13.4+i)];
  m.skin(ring(-8,0),ring(21,0),stone);
  m.skin(ring(21,.4),ring(28,6.2),slate);
  const a=q(-length/2+.6,0,0), b=q(-2,0,0);
  bays(m,[a[0],a[2]],[b[0],b[2]],6,21,[[2,5],[9.6,9]]);
  const west=wall(q(-length/2,0,-6.7)[0],q(-length/2,0,-6.7)[2],-.9994,.0357);
  gable(m,west,13.4,3,21,7,slate,stone);
  m.arch(...west(0,8.4,.4),-Math.PI/2,7.4,13.4,m.night?glow(0xffd391):glass,detail?pale:undefined);
  m.arch(...west(0,0,.4),-Math.PI/2,4,6.6,black,detail?pale:undefined);
  for(const [x,z] of [[-79.7,-1.5],[-80.3,11.6],[-48.6,14.6],[-50,-.5]])turret(m,x,z,2,detail?-8:12,29.5,39);
}

function interior(m) {
  const {detail}=m, two=[[3,3.6],[10.5,4.4]];
  // Speaker's and Commons courts.
  range(m,-23,-9,-131,-79,19.2,24.4);
  range(m,-13,35.8,-124.4,-116,19.6,24.6);
  bays(m,[34.6,-124.4],[-11.5,-124.4],9,19.6,[[1.6,4],[7.6,5],[14.4,3.6]]);
  bays(m,[-23,-130.4],[-23,-83],10,19.2,[[7.8,4.6],[14.2,3.6]]);
  m.box(-26.6,-8,-107,7,12.6,49,stone);
  if(detail)for(let i=0;i<10;i++)m.arch(-30.2,.2,-128.6+i*4.8,-Math.PI/2,3,3.9,black,pale);
  range(m,-23,21.6,-82,-71,19.4,24.6);
  bays(m,[21,-82],[-8,-82],6,19.4,two);
  range(m,-46,-23,-78.4,-72,19.4,24);
  bays(m,[-26,-78.4],[-45,-78.4],4,19.4,[[2,4.4],[8.6,4.4],[14.8,3]]);
  panes(m,[-9,-83],[-9,-115],7,[...two,[16,2.4]]);
  panes(m,[21.6,-115],[21.6,-97],4,[...two,[16,2.4]]);
  panes(m,[-8,-116],[21,-116],6,[...two,[16,2.4]]);
  range(m,-18.6,-2.2,-72,-34,21.5,28.2);
  range(m,-18,-3,-34,-19,22.5,28);
  range(m,-13,-8,-19.4,-1,20,27);
  range(m,-13,-8,18,38,20,27);
  range(m,-18.2,-2.4,46,125.4,19.8,25.4);
  if(detail)for(let i=0;i<9;i++) {
    // Clerestory of the Lords Chamber and Royal Gallery.
    const z=52+i*8;
    for(const s of sides)panel(m,wall(s>0?-2.4:-18.2,z,s,0),0,12.2,3.2,5.6,.12,glass);
    if(i<4)for(const s of sides)panel(m,wall(s>0?-2.2:-18.6,-68+i*9,s,0),0,14,3.4,5,.12,glass);
  }
  range(m,-3,26.6,-33,-25.4,18.4,23.4);
  range(m,-20,26.4,41.6,45.8,20,26.6);
  range(m,-2,27,3,14,21,28);
  // South front to Victoria Tower Gardens.
  range(m,-30,-5.8,125.4,140.8,19.6,24.6);
  range(m,-6,36,133,140.8,19.6,24.6);
  bays(m,[-29,140.8],[35.2,140.8],13,19.6,[[1.6,4],[7.6,5],[14.4,3.6]]);
  // Old Palace Yard front with its clock gable.
  range(m,-48.6,-39.6,14.4,121.4,19.2,24.4);
  bays(m,[-48.6,17],[-48.6,62.6],10,19.2,[[1.6,3.6],[7.2,4.6],[13.8,3.6]]);
  bays(m,[-48.6,72],[-48.6,119],10,19.2,[[1.6,3.6],[7.2,4.6],[13.8,3.6]]);
  range(m,-49.6,-39.6,63.2,71.6,24,0);
  const clock=wall(-49.6,67.4,-1,0);
  gable(m,clock,8.2,10,24,7,slate,stone);
  for(const s of sides)turret(m,-49.4,67.4+s*4.4,.95,detail?-8:16,30.4,38);
  if(detail) {
    for(const [y,h] of [[8,4.8],[14.6,4.6]])for(const u of [-2,0,2])panel(m,clock,u,y,1.5,h,.14,glass);
    panel(m,clock,0,20.6,2.4,2.4,.2,m.night?glow(0xffe9b8):0xf1ead6);
    m.box(-51.6,-8,67.4,4.8,14,10.4,pale);
    m.arch(-54.02,0,67.4,-Math.PI/2,3.4,5,black,pale);
  }
  panes(m,[-39.6,113],[-39.6,53],9,[[16,2.6]]);
  // Lower offices around the light wells.
  for(const [x0,x1,z0,z1,h,ridge] of [
    [13.8,21.8,-71,-35,16.5,20],[14,21.8,46,91,16.5,20],[4,22,90,96,19],[-39.8,-33,52,115,14.6],
    [-40,-21,27.6,36.4,19],[-40,-21.4,38,46.6,14.6],[-44,-18,46.4,52,19.4,23],[-33,-21,78.4,95.4,18.6],
    [-39,-18,113.4,125,15.6],[11,22,-20,-3,9.6],[-21.6,-.4,-19,0,9.6],[-21.4,-.4,18,36.6,9.6],[11,22,19,36.4,9.6],
    [-23.4,-18.6,-72,-34,9.6],[-2.2,2,-72,-36,9.6],[-21.6,-18.2,52,95,9.6],[-2.4,1,52,96,9.6],
    [-49.6,-25.6,-35.6,-2.4,9.6],[-45,-36.4,-72,-41,16.6,20],[-28.6,-20.6,-35.6,-20,20],
    [-93,-75,-77.4,-65,12,15.4],[-104,-97.2,-83.4,-66.4,6.6]])range(m,x0,x1,z0,z1,h,ridge);
  // Windows of the two buildings beside the hall.
  for(const [x0,x1,z0,z1,n,k,rows] of [[-93,-75,-77.4,-65,5,3,[[1.6,3.6],[7,3.4]]],[-104,-97.2,-83.4,-66.4,2,5,[[1.6,3.2]]]]) {
    if(!m.detail)break;
    panes(m,[x1,z0],[x0,z0],n,rows);
    panes(m,[x0,z0],[x0,z1],k,rows);
    panes(m,[x0,z1],[x1,z1],n,rows);
  }
}

// Square ventilation turrets and the smaller octagons above the roofs.
function lanterns(m) {
  const {box,detail}=m;
  for(const [x,z,r,base,h,tip] of [[-18.2,43.7,3.1,20,42,56],[24.4,8.4,2.3,22,42,53],[-10.2,-76.9,2.4,20,37,48],[-19.2,-27.1,1.9,18,33,43]]) {
    box(x,base,z,r*2,h-base-7,r*2,stone);
    if(!detail){box(x,h-7,z,r*1.8,7,r*1.8,dim);box(x,h,z,r*1.9,tip-h,r*1.9,pale,.1,.1);continue;}
    box(x,h-7.4,z,r*2.3,.7,r*2.3,pale);
    box(x,h-7,z,r*1.2,6.6,r*1.2,black);
    for(const s of sides)for(const t of sides) {
      box(x+s*r*.82,h-7,z+t*r*.82,.9,7,.9,stone);
      box(x+s*r*.88,h,z+t*r*.88,.9,3.4,.9,pale,.06,.06);
    }
    for(const [a,b] of [[0,1],[0,-1],[1,0],[-1,0]])box(x+a*r*.82,h-7,z+b*r*.82,.4,7,.4,stone);
    box(x,h-.6,z,r*2.1,.9,r*2.1,pale);
    lathe(m,x,z,[[h+.2,r*.8,dim],[h+3,r*.62,pale],[h+3.4,r*.8,pale],[tip,.08,pale]],8,false);
  }
  turret(m,-23.2,-77.9,2.7,detail?-8:15,25,33);
  turret(m,-2.8,127,2.3,detail?-8:15,26,33);
}

function centralTower(m) {
  const {detail}=m, x=-10.5, z=8.5, n=8;
  const face=(i,r)=>{const a=(i+.5)*tau/n; return wall(x+Math.sin(a)*r,z+Math.cos(a)*r,Math.sin(a),Math.cos(a));};
  const c=Math.cos(Math.PI/n);
  if(!detail) {
    lathe(m,x,z,[[10,10.2],[50.4,9.4,stone],[57.4,5.2,dim],[72,4.4,stone],[91.4,.12,pale]],n,false);
    for(let i=0;i<n;i++) {
      panel(m,face(i,9.6*c),0,31,3.4,17,.35,glass);
      panel(m,face(i,4.9*c),0,59,1.7,10,.4,glass);
    }
    return;
  }
  lathe(m,x,z,[[10,10.4],[29,10.2,stone],[30,9.6,pale],[49,9.3,stone],[49.3,10,pale],[50.6,9.9,pale],[50.8,8.8,pale],
    [57,5.6,dim],[57.4,5.2,pale],[70.4,4.8,stone],[70.7,5.4,pale],[71.8,5.2,pale],[72,3.6,pale],[80.5,1.9,stone],[80.8,2.3,pale],[81.2,1.7,pale],[90.6,.14,stone],[91.4,.1,gold]],n,false);
  for(let i=0;i<n;i++) {
    const p=face(i,9.45*c), q=face(i,5*c), a=i*tau/n;
    for(const s of sides) {
      const o=p(s*1.5,31.4,.35);
      m.arch(...o,(i+.5)*tau/n,2.1,16.8,glass);
      panel(m,p,s*1.5,31.4,.2,15.8,.5,pale);
      const u=q(s*.95,59,.3);
      m.arch(...u,(i+.5)*tau/n,1.3,10,black);
    }
    panel(m,p,0,39.6,5.6,.35,.5,pale);
    // Detached buttress shafts and their flying struts.
    const px=x+Math.sin(a)*10.7, pz=z+Math.cos(a)*10.7;
    m.box(px,22,pz,1.3,31,1.3,stone,1,1);
    m.box(px,53,pz,1.3,6.4,1.3,pale,.06,.06);
    const lx=x+Math.sin(a)*5.9, lz=z+Math.cos(a)*5.9;
    m.beam([px,49,pz],[lx,58,lz],.3,pale);
    m.box(lx,56,lz,.8,16,.8,stone);
    m.box(lx,72,lz,.9,4.6,.9,pale,.05,.05);
  }
}

function victoriaTower(m) {
  const {box,detail}=m, x=-39.5, z=131, r=9.7, H=80;
  box(x,-8,z,2*r,H+8,2*r,stone);
  box(x,H-1,z,2*r+.7,1.05,2*r+.7,pale);
  // Iron roof behind the pierced parapet, with the flagstaff.
  box(x,H,z,17,8,17,slate,6,6);
  m.beam([x,87,z],[x,119,z],.22,iron);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2, sx=Math.round(Math.sin(a)), sz=Math.round(Math.cos(a));
    const p=wall(x+sx*r,z+sz*r,sx,sz);
    if(!detail) {
      for(const u of [-4,0,4])for(const [y,h] of [[31,14],[55,15]])panel(m,p,u,y,2.4,h,.2,glass);
      panel(m,p,0,1,8,14,.2,k%2?black:deep);
      continue;
    }
    for(const u of [-4.1,0,4.1]) {
      for(const [y,h] of [[31,14.4],[55,15.4]]) {
        m.arch(...p(u,y,.22),a,2.9,h,glass,pale);
        panel(m,p,u,y,.24,h-1,.34,pale);
        panel(m,p,u,y+h*.45,2.9,.3,.32,pale);
      }
    }
    for(const u of [-6.2,-2.05,2.05,6.2]) {
      pier(m,p,u,28,.8,49,.55,pale);
      pinnacle(m,p,u,H+1.6,1,4,.6);
    }
    // Entrance arch, carved shields and the two small arcades.
    m.arch(...p(0,0,.3),a,9.4,16.4,pale,dim);
    m.arch(...p(0,0,.45),a,7.2,14.4,k===0?deep:black);
    for(const [y,h,n] of [[19,6.6,5],[48.4,3.4,9],[73,3.6,9]])for(let i=0;i<n;i++)
      panel(m,p,(i-(n-1)/2)*13.4/n,y,13.4/n*.6,h,.18,y<20?dim:glass);
    for(const y of [17.6,27,29.4,46.6,52.8,71.4,77.6])panel(m,p,0,y,18,.55,.6,pale);
    panel(m,p,0,H,17,1.7,.2,dim);
    panel(m,p,0,H+1.5,17,.35,.35,pale);
  }
  for(const s of sides)for(const t of sides) {
    const u=x+s*9.55, v=z+t*9.55;
    if(!detail){lathe(m,u,v,[[-8,1.9],[88,1.7,stone],[98.5,.12,pale]],5,false);continue;}
    lathe(m,u,v,[[-8,2.2],[3,2.05,dim],[46.6,1.95,stone],[46.9,2.25,pale],[47.5,1.95,pale],[78,1.85,stone],[78.4,2.3,pale],[80,2.2,pale],
      [80.2,1.55,pale],[87.6,1.45,stone],[88,1.95,pale],[89,1.75,pale],[92,.95,stone],[98,.12,pale],[98.5,.1,gold]],8,false);
    // Open upper stage of the corner turret.
    for(let i=0;i<8;i+=2) {
      const a=(i+.5)*tau/8;
      panel(m,wall(u+Math.sin(a)*1.4,v+Math.cos(a)*1.4,Math.sin(a),Math.cos(a)),0,81.4,.7,5.6,.1,black);
    }
  }
}

export function westminster(m) {
  // Warm light rises from the terrace and streets. The three towers are
  // washed to their full height and the inner courts stay dark.
  m.floodlight(0xffe6c6,(code,x,y,z)=>{
    if(code===slate||code===glass||code===black)return 0;
    if(x<-28&&z>120)return .6+.14*Math.min(1,y/80);
    if(y>30)return .6;
    return x>35||z>139||z<-123||x<-48?.66-.006*Math.max(0,y):.06;
  });
  riverFront(m);
  westminsterHall(m);
  stStephens(m);
  interior(m);
  lanterns(m);
  centralTower(m);
  victoriaTower(m);
}
