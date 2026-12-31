// The temples of the Athenian Acropolis as they stand today, and the temple
// of Hephaestus below it. Steps, axes and standing walls follow the surveyed
// parts, column orders the published measurements.
import { gable, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const marble=0xd6c5a4, pale=0xe4d9c2, worn=0xbfab88, flute=0xb7a584, dark=0x463c30;
const rock=0xa89a83, scree=0x9b8f7b, slab=0xcfc0a2, tiles=0xa68b6c;

// A fluted shaft of the given share of its height; only a whole one carries
// the cushion and square slab of the Doric order.
function doric(m,x,z,y,h,r,share=1) {
  const n=m.detail?16:5, top=y+h*share, R=r*(1-.22*share);
  if(m.detail) {
    const at=(i,h,r)=>[x+r*Math.sin((i+.5)*tau/n),h,z+r*Math.cos((i+.5)*tau/n)];
    const neck=share<1?top:top-.075*h;
    for(let i=0;i<n;i++)
      m.face(i%2?marble:flute,at(i,y,r),at(i+1,y,r),at(i+1,neck,R),at(i,neck,R));
    if(share<1) {
      lathe(m,x,z,[[top-.01,R],[top,R,worn]],8);
      return;
    }
    lathe(m,x,z,[[neck,R],[top-.035*h,r*1.03,pale]],8,false);
    m.box(x,top-.035*h,z,2.1*r,.035*h,2.1*r,pale);
  } else lathe(m,x,z,[[y,r],[top,R*1.06,share<1?worn:marble]],n,share<1);
}

function ionic(m,x,z,y,h,r,across=true) {
  if(!m.detail) {
    lathe(m,x,z,[[y,r],[y+h,r*.95,marble]],4,false);
    return;
  }
  lathe(m,x,z,[[y,1.35*r],[y+.05*h,1.3*r,pale],[y+.06*h,r,pale],[y+.94*h,.85*r,marble]],10,false);
  m.box(x,y+.94*h,z,(across?2.7:1.9)*r,.06*h,(across?1.9:2.7)*r,pale);
}

// Architrave, frieze and cornice along one side of a colonnade. The frame
// comes from wall(): u along the side, depth 0 on the outer face.
function entablature(m,p,from,to,y,h,thick,step) {
  const course=(a,b,lo,hi,out,col)=>{
    const ring=y=>[p(a,y,out),p(b,y,out),p(b,y,-thick-out),p(a,y,-thick-out)];
    m.skin(ring(lo),ring(hi),col);
  };
  if(!m.detail) {
    course(from,to,y,y+h,.12,marble);
    return;
  }
  course(from,to,y,y+.41*h,0,marble);
  course(from,to,y+.41*h,y+.82*h,-.06,worn);
  course(from,to,y+.82*h,y+h,.5,pale);
  if(step)for(let u=Math.ceil(from/step)*step;u<=to;u+=step)
    panel(m,p,u,y+.43*h,.42*step,.37*h,.03,pale);
}

const steps=(m,w,l,top,rise,count,tread)=>{
  for(let i=0;i<count;i++) {
    const out=2*tread*i, y=top-rise*(i+1);
    m.box(0,i===count-1?-3:y,0,w+out,i===count-1?y+rise+3:rise,l+out,i%2?worn:marble);
  }
};
// The rock falls away on one side by more than the relief can tell. A
// broken slope of limestone carries the platform there; uphill it is buried.
function crag(m,x,z,w,d,top,depth,slope) {
  const n=m.detail?9:3, levels=m.detail?[0,.22,.5,.75,1]:[0,1], edge=[];
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1]];
  corners.forEach(([a,b],i)=>{
    const [c,e]=corners[(i+1)%4];
    for(let k=0;k<n;k++)edge.push([a+(c-a)*k/n,b+(e-b)*k/n]);
  });
  const chance=(i,j)=>{ const v=Math.sin(i*91.7+j*47.3+x)*43758.5453; return v-Math.floor(v); };
  const ring=levels.map((t,j)=>edge.map(([u,v],i)=>{
    const out=slope*depth*t*(.75+.5*chance(i,j));
    return [x+u*(w/2+out),top-depth*t+(j&&j<levels.length-1?(chance(i,j+9)-.5)*2:0),z+v*(d/2+out)];
  }));
  for(let j=0;j+1<ring.length;j++)for(let i=0;i<edge.length;i++) {
    const k=(i+1)%edge.length, col=[rock,scree,rock,worn][chance(i>>1,j+20)*4|0];
    m.face(col,ring[j+1][i],ring[j+1][k],ring[j][k]);
    m.face(col,ring[j+1][i],ring[j][k],ring[j][i]);
  }
}
const flood=m=>m.floodlight(0xffd9a0,(code,x,y)=>code===dark?.02:[rock,scree].includes(code)?.1:.52-.012*Math.max(0,y));

export function parthenon(m) {
  const {box,detail,face}=m, y=2, h=10.43, top=y+h, r=.95;
  flood(m);
  // -Z is the west front, +X the north flank.
  steps(m,30.88,69.5,y,.52,3,.71);
  crag(m,0,0,33.4,72,.4,24,.35);
  const front=[2.15,6.44,10.74,14.42];
  for(const s of sides)for(const x of front)for(const t of sides)doric(m,t*x,s*33.72,y,h,r);
  const broken={0:.78,1:.42,2:.55,3:.86};
  for(let k=-7;k<=7;k++) {
    doric(m,14.42,4.291*k,y,h,r);
    doric(m,-14.42,4.291*k,y,h,r,broken[k]);
  }
  const west=wall(0,-34.6,0,-1), east=wall(0,34.6), north=wall(15.3,0,1,0), south=wall(-15.3,0,-1,0);
  entablature(m,west,-15.3,15.3,top,3.29,1.75,2.148);
  entablature(m,east,-15.3,15.3,top,3.29,1.75,2.148);
  entablature(m,north,-32.85,32.85,top,3.29,1.75,2.146);
  // The explosion of 1687 opened the middle of the south flank.
  entablature(m,south,-32.85,-4.75,top,3.29,1.75,2.146);
  entablature(m,south,17.15,32.85,top,3.29,1.75,2.146);
  // The western gable keeps its wall, the eastern only its corners.
  const eaves=top+3.29;
  const slab3=(p,outline,d,t,col)=>{
    const near=outline.map(([u,v])=>p(u,eaves+v,d)), far=outline.map(([u,v])=>p(u,eaves+v,d-t));
    for(let i=2;i<outline.length;i++) {
      face(col,near[0],near[i-1],near[i]);
      face(col,far[0],far[i],far[i-1]);
    }
    for(let i=0;i<outline.length;i++) {
      const j=(i+1)%outline.length;
      face(pale,far[i],far[j],near[j],near[i]);
    }
  };
  slab3(west,[[-15.5,0],[15.5,0],[2.2,3.8],[.9,3.6],[-.6,4.2],[-2.4,3.7]],-.3,1,marble);
  for(const s of sides) {
    const corner=[[s*15.5,0],[s*15.5,.35],[s*9.3,2.05],[s*7.7,1.5],[s*7.4,0]];
    slab3(east,s>0?corner:corner.reverse(),-.3,1,marble);
  }
  // Raised floor, rear porch and what the two chambers keep of their walls.
  box(0,y,0,22.3,.35,59.6,slab);
  box(0,y+.35,0,21.7,.35,59,slab);
  const floor=y+.7;
  const inner=[2.09,6.26,9.9], share=[.55,.5,.95];
  inner.forEach((x,i)=>{
    for(const s of sides) {
      doric(m,s*x,-28.1,floor,top-floor,.83);
      doric(m,s*x,28.1,floor,top-floor,.83,s>0?share[i]:[.7,.9,1][i]);
    }
  });
  entablature(m,wall(0,-28.9,0,-1),-10.7,10.7,top,2.5,1.5);
  for(const s of sides) {
    box(s*6.6,floor,-23,8.2,top-floor,2,marble);
    entablature(m,wall(s*10.7,-25.6,s,0),-3,3,top,2.5,1.3);
  }
  box(0,top,-23,21.4,2.45,2,marble);
  if(detail)for(const s of sides)box(s*2.8,floor,-23,.5,top-floor,2.3,pale);
  // [side, from, to, height]: the walls step down away from the west.
  for(const [x,a,b,h] of [[-10.3,-22,-13,6],[-10.3,-13,-8,4.4],[-10.3,-8,-2.6,2],
    [10,-22,-12,5.2],[10,-12,8,2.6],[10,8,26,2],[-10.3,16,25.8,2]])
    box(x,floor,(a+b)/2,1.2,h,b-a,x<0||h>2.5?marble:worn);
  box(6,floor,23.3,6.8,2,1.6,worn);
  box(-6,floor,23.3,6.8,2,1.6,worn);
}

export function erechtheion(m) {
  const {box,detail}=m;
  flood(m);
  // -Z is north, +X the eastern porch. The northern porch stands
  // three metres lower than the walls.
  const y=1.1, h=6.6, top=y+h;
  box(-.2,-12,2,23.6,12.7,13.2,worn);
  box(-.2,.7,2,22.8,.4,12.2,marble);
  for(const z of [-3.6,7.5]) {
    box(-1.1,y,z,18.6,h,.7,marble);
    entablature(m,z<0?wall(0,-3.95,0,-1):wall(0,7.85),z<0?-10.4:-11,z<0?11:10.4,top,1.5,.7);
  }
  // Western front: a basement wall below four half columns and windows.
  box(-10.6,y,2,.7,h,10.6,marble);
  const west=wall(-10.95,2,-1,0), east=wall(10.9,2,1,0);
  for(const u of [-3,0,3])panel(m,west,u,y+3,1.5,2.9,.04,dark);
  if(detail)for(const u of [-4.5,-1.5,1.5,4.5])ionic(m,-11.05,2+u,y+2.6,h-2.6,.32,false);
  box(8.1,y,2,.6,h,10.6,marble);
  panel(m,wall(8.4,2,1,0),0,y,2.5,4.9,.04,dark);
  for(const u of [-5.3,-3.18,-1.06,1.06,3.18,5.3])ionic(m,10.55,2+u,y,h,.36,false);
  for(const p of [west,east])entablature(m,p,-5.85,5.85,top,1.5,.7);
  // Northern porch, wider to the west than the building itself.
  box(-9.2,-12,-7.8,13,10,7.4,worn);
  for(const x of [-14.3,-10.9,-7.5,-4.1])ionic(m,x,-10.4,-2,7.3,.42);
  for(const x of [-14.3,-4.1])ionic(m,x,-7.2,-2,7.3,.42,false);
  entablature(m,wall(-9.2,-10.9,0,-1),-5.7,5.7,5.3,1.4,6.9);
  box(-9.2,6.7,-7.4,11,.5,6.6,worn,10,5.6);
  // Porch of the maidens over a solid parapet.
  box(-8.8,-12,10.1,6.8,13.1,4.6,worn);
  box(-8.8,1.1,10.1,5.7,1.8,3.8,marble);
  for(const [x,z] of [[-11.1,11.5],[-9.6,11.5],[-8,11.5],[-6.5,11.5],[-11.1,9.3],[-6.5,9.3]])
    lathe(m,x,z,detail?[[2.9,.4],[4.1,.3,pale],[4.55,.36,pale],[4.75,.13,pale],[5,.2,pale],[5.25,.42,pale]]:
      [[2.9,.4],[5.25,.34,pale]],detail?7:4,false);
  box(-8.8,5.25,9.9,5.9,.9,4.2,marble);
}

export function propylaia(m) {
  const {box,detail}=m;
  flood(m);
  // +X points east, up to the Parthenon. The hall is centred on z = 7.
  const mid=7, y=1.4;
  for(let i=0;i<4;i++)box(2.6-.18*i,i===3?-16:y-.32*(i+1),mid,24.4+.36*i,i===3?y-.96+16:.32,20+.5*i,i%2?worn:marble);
  // The way up to the western steps, over the slope of the rock.
  m.skin([[-31,-20,mid+7],[-9.8,-20,mid+7],[-9.8,-20,mid-7],[-31,-20,mid-7]],
    [[-31,-9,mid+7],[-9.8,-.1,mid+7],[-9.8,-.1,mid-7],[-31,-9,mid-7]],rock);
  const bays=[2.72,6.35,9.4], whole=[1,1,.92,1,.86,1];
  [...bays.map(b=>-b).reverse(),...bays].forEach((u,i)=>{
    doric(m,-8.4,mid+u,y,8.81,.78,whole[i]);
    doric(m,13.4,mid+u,y+1.4,8.53,.75);
  });
  box(9.8,y,mid,9.6,1.4,19.8,marble);
  entablature(m,wall(14.2,mid,1,0),-10.1,10.1,y+9.93,2.2,1.5,1.815);
  entablature(m,wall(-9.2,mid,-1,0),-10.1,-3,y+8.81,1.2,1.5);
  entablature(m,wall(-9.2,mid,-1,0),6.2,10.1,y+8.81,1.2,1.5);
  for(const s of sides) {
    box(2.4,y,mid+s*9.6,20,9.2,1,marble);
    entablature(m,wall(2.4,mid+s*10.1,0,s),-10.2,10.2,y+9.2,1.4,1);
    // Ionic pairs along the passage, only one keeps its capital.
    [-5.2,-1.6,2].forEach((x,i)=>s<0&&i===2?ionic(m,x,mid+s*2.7,y,10.2,.5,false):
      doric(m,x,mid+s*2.7,y,10.2,.52,[.62,.7,.8][i]));
  }
  // Wall of the five gates.
  for(const [a,b] of [[-9.1,-8.2],[-6.8,-5.3],[-2.4,-2.1],[2.1,2.4],[5.3,6.8],[8.2,9.1]].map(([a,b])=>a===-2.4?[-3.2,-2.1]:a===2.1?[2.1,3.2]:[a,b]))
    box(5.5,y,mid+(a+b)/2,1.3,8.6,b-a,marble);
  for(const [a,b,h] of [[-8.2,-6.8,3.4],[-5.3,-3.2,5.4],[-2.1,2.1,7.4],[3.2,5.3,5.4],[6.8,8.2,3.4]])
    box(5.5,y+h,mid+(a+b)/2,1.3,8.6-h,b-a,marble);
  // Picture gallery to the north west, the smaller wing opposite.
  box(-10.4,-20,-12.6,12.4,21.4,16,worn);
  box(-10.4,y,-15,11.6,7.34,10.6,marble);
  box(-10.4,y,-9.3,11.6,.3,1,pale);
  for(const x of [-15.8,-5])box(x,y,-7.4,.9,5.9,4.6,marble);
  for(const x of [-13,-10.4,-7.8])doric(m,x,-5.6,y,5.9,.53);
  entablature(m,wall(-10.4,-5,0,1),-5.9,5.9,y+5.9,1.5,4.7,1.27);
  const porch=wall(-10.4,-9.7);
  panel(m,porch,1,y,2.3,4.4,.05,dark);
  for(const u of [-2.6,4])panel(m,porch,u,y+1.9,1,2.3,.05,dark);
  box(-9.6,-18,21.4,10.4,19.4,10.2,worn);
  box(-9.6,y,25,9,6.2,.9,marble);
  box(-5.4,y,21.6,.9,6.2,7,marble);
  for(const x of [-12.8,-10.3,-7.7])doric(m,x,17.6,y,5.9,.53);
  entablature(m,wall(-9.6,17,0,-1),-4.9,4.9,y+5.9,1.2,1.2,1.27);
  // Agrippa's tall pedestal beside the climb.
  box(-23.8,-20,-5.4,4.4,20.6,5.2,worn);
  box(-23.8,.6,-5.4,3.4,7.4,4.2,marble);
  box(-23.8,8,-5.4,3.9,.6,4.8,pale);
  nike(m);
}

// Athena Nike on its bastion, turned 20 degrees out of the common axis.
function nike(m) {
  const a=-20*Math.PI/180, s=Math.sin(a), c=Math.cos(a), X=-26.2, Z=22.6;
  const at=(u,y,v)=>[X+c*u+s*v,y,Z-s*u+c*v];
  const block=(u,y,v,w,h,d,col)=>{
    const ring=y=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>at(u+i*w/2,y,v+j*d/2));
    m.skin(ring(y),ring(y+h),col);
  };
  block(-.6,-20,0,11.8,20.5,8.6,rock);
  block(0,.5,0,9,.45,6.2,worn);
  block(0,.95,0,8.2,.35,5.4,marble);
  block(0,1.3,0,4.2,4.05,4.9,marble);
  for(const side of sides)for(const v of [-2.32,-.77,.77,2.32]) {
    const [x,,z]=at(side*3.75,0,v);
    ionic(m,x,z,1.3,4.05,.27,false);
  }
  block(0,5.35,0,8.2,1.05,5.4,pale);
  block(0,6.4,0,8.7,.3,5.9,worn);
}

export function hephaisteion(m) {
  const {box}=m, y=1.1, h=5.71, top=y+h, r=.51;
  flood(m);
  steps(m,13.71,31.78,y,.36,3,.35);
  for(const s of sides) {
    for(const x of [1.29,3.88,6.29])for(const t of sides)doric(m,t*x,s*15.33,y,h,r);
    for(let k=-5;k<=5;k++)doric(m,s*6.29,2.583*k,y,h,r);
    // Two columns between the side walls of each inner porch.
    for(const t of sides)doric(m,t*1.35,s*10.1,y,h,.48);
    panel(m,wall(0,s*7.6,0,s),0,y,2.3,4.3,.05,dark);
  }
  box(0,y,0,7.9,h+.9,15.2,marble);
  for(const s of sides)for(const t of sides)box(t*3.6,y,s*9.1,.7,h+.9,3,marble);
  for(const s of sides) {
    entablature(m,wall(0,s*15.88,0,s),-6.85,6.85,top,2.02,1.1,1.292);
    entablature(m,wall(s*6.85,0,s,0),-14.8,14.8,top,2.02,1.1,1.292);
  }
  const front=wall(0,16.25);
  gable(m,front,14.6,32.5,top+2.02,1.95,tiles);
  for(const s of sides) {
    const p=wall(0,s*15.75,0,s);
    m.face(marble,p(-6.9,top+2.02),p(6.9,top+2.02),p(0,top+3.86));
    if(m.detail)for(const t of sides)m.beam(p(t*7.2,top+2.12,.45),p(0,top+3.95,.45),.14,pale);
  }
}
