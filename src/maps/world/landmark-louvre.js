// Cour Napoléon, in the rotated grid of the palace. Pei's three smaller
// roof lights sit on the diagonals of their own squares. The west side of
// the principal pyramid opens towards the Arc de Triomphe du Carrousel.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const steel=0x314552, silver=0xb4c6d0, coping=0xd3c7b7;
const sky=[0xb5d4df,0xa8c4d1,0xaccdda,0xc7d9d8];
const court=[0x7799a8,0x627a83,0x73899a,0x9ba9ab,0x8b9ea3];
const warm=[0x846748,0x936e44,0xae824b,0xbc8b52,0xd5a365,0xf1c380,0xffda95];

function entrance(m,p,r) {
  // Recessed doors, metal transoms and the glass porch. The porch returns
  // into the inclined glazing, rather than meeting it at a vertical crack.
  const {face,beam,night}=m;
  const door=night?glow(0xffdea1):0x283949;
  panel(m,p,0,.3,5.84,3.84,r+.91,door);
  for(let k=-2;k<=2;k++) {
    const x=k*1.46;
    beam(p(x,.31,r+1),p(x,4.25,r+1),.082,silver);
    beam(p(x,4.25,r+1),p(x,4.25,r-3.2),.09,steel);
  }
  for(const y of [.47,2.85,3.7])panel(m,p,0,y,5.9,.11,r+1.04,silver);
  for(const s of sides) {
    const x=s*2.92;
    face(steel,p(x,.33,r),p(x,.33,r+.91),p(x,4.25,r+.91),p(x,4.25,r-3.27));
    beam(p(x,4.26,r+.97),p(0,7.43,r-5.81),.105,silver);
    const pane=(u,d)=>p(s*u,4.25,r+d);
    face(0x83979f,pane(0,s>0?.91:-3.27),pane(2.92,s>0?.91:-3.27),
      pane(2.92,s>0?-3.27:.91),pane(0,s>0?-3.27:.91));
  }
  beam(p(-3,4.28,r+1),p(3,4.28,r+1),.16,steel);
}

function pyramid(m,x,z,r,height,small) {
  const {face,beam,night,detail}=m;
  const n=small?4:detail?18:6, base=.35, bevel=small?.2:.78, turn=small?tau/8:0;
  const frame=night?0xb0b4b4:steel;
  for(let side=0;side<4;side++) {
    const a=side*tau/4+turn;
    const p=wall(x,z,Math.sin(a),Math.cos(a));
    const pt=(i,j,d=0)=>p((i-j)*r/n,height-(height-base)*(i+j)/n,(i+j)*r/n+d);
    const edge=pt(.1,0);
    const u=r+bevel;
    face(0x9b9386,p(-u,-7,u),p(u,-7,u),p(u,base,u),p(-u,base,u));
    face(coping,p(-u,base,u),p(u,base,u),p(r,base,r),p(-r,base,r));
    if(!detail&&small) {
      face(night?glow(0xc69760):sky[side],pt(0,0),pt(0,n),pt(n,0));
      beam(edge,pt(n,0),.085,frame);
      continue;
    }
    // Discrete diamond panes and half panes at the base. At the entrance
    // nine diamonds and two lower triangles give way to the door assembly.
    for(let row=0;row<n;row++)for(let i=0;i<=row;i++) {
      const j=row-i, k=i-j, half=row===n-1;
      const door=!small&&side===3&&row>=13&&Math.abs(k)<=2&&!(row===14&&k===0);
      const tint=(i*7+j*11+side*3+i*j);
      const high=row<n*(.62+.09*Math.sin(.54*k+side));
      const glass=night?glow(warm[Math.floor(6*row/n)+tint%2]):high?sky[tint%4]:court[tint%5];
      const colour=door?steel:glass;
      if(half) face(colour,pt(i,j),pt(i,j+1),pt(i+1,j));
      else face(colour,pt(i,j),pt(i,j+1),pt(i+1,j+1),pt(i+1,j));
    }
    // Each whole diagonal is one member; the crossing points need no
    // additional scene objects. Both families meet a four-sided sill.
    for(let j=1;j<n;j++) {
      const radius=small?.05:detail?.065:.119;
      beam(pt(j,0,.04),pt(j,n-j,.04),radius,frame);
      beam(pt(0,j,.04),pt(n-j,j,.04),radius,frame);
    }
    beam(edge,pt(n,0),small?.075:.15,steel);
    beam(pt(0,n),pt(n,0),small?.075:.15,night?glow(0xffd07b):steel);
    if(!small&&side===3) {
      if(detail)entrance(m,p,r);
      else {
        panel(m,p,0,.3,5.84,3.9,r+.91,night?glow(0xffdea1):0x283949);
        face(steel,p(-2.92,4.2,r+.91),p(2.92,4.2,r+.91),p(2.92,4.2,r-3.22),p(-2.92,4.2,r-3.22));
      }
    }
  }
}

// The city water layer supplies the surrounding surface. Only draw coping
// and water within the seven individual surveyed triangles, never a plaza slab.
function basin(m,a,b,c) {
  const points=[a,b,c], x=(a[0]+b[0]+c[0])/3,z=(a[1]+b[1]+c[1])/3;
  if((b[0]-a[0])*(c[1]-a[1])>(c[0]-a[0])*(b[1]-a[1]))points.reverse();
  const rim=(i,k)=>[x+k*(points[i][0]-x),.46,z+k*(points[i][1]-z)];
  const fill=m.night?glow(0x294759):0x5292a5;
  m.face(fill,rim(0,.94),rim(1,.94),rim(2,.94));
  for(let i=0;i<3;i++) {
    const j=(i+1)%3;
    m.face(coping,rim(i,1),rim(j,1),rim(j,.94),rim(i,.94));
    if(m.detail) {
      const foot=i=>[points[i][0],-3,points[i][1]];
      m.face(0x898174,foot(i),foot(j),rim(j,1),rim(i,1));
    }
  }
}

// The palace. The city draws its walls, whose outline the map has as one
// block with flat leads. Here are the slate roofs and the pavilions above.
const slate=0x68737d, leads=0x7d8890, chantilly=0xcdb88f, course=0xd9c8a4, opening=0x3d444b, rose=0xc79a8c, bronze=0x5f7a68;
const eaves=21;
// [x,z,x,z,width,rise] along the middle of each wing. Where two meet, the
// lesser roof ends under the other.
const ranges=[
  [-346,-158.4,-227,-147.3,26.6,7.2],[-226,-151,-90,-137.6,17,6.6],[-86,-137.8,113,-118.8,17,6.8],[-85,-73,115,-73,16.6,7],
  [-76.7,-136,-76.7,-64.5,16,6.4],[.4,-128,.4,-66,19,6.2],[74.3,-120,74.3,-66,11,5.4],[107.8,-120,107.8,-66,11.6,5.6],
  [117,-69.4,289,-72,10.8,6.4],[137.7,-70,140.8,72,15.6,7],[280.9,-88,284.3,81,16.8,6.7],[131,73,294,69.8,21,7.1],
  [-87,75.3,116.5,75.3,18.6,6.9],[-77.7,65.5,-77.7,139,17,6.3],[0,66,0,138,22,6.1],[92.5,66,92.5,136.6,46,6],
  [-87,134.2,117,131.8,10.6,6.5],[-372,135.2,-258,133.7,16.5,6.7],[-262,134.5,-86,135,11,6.6],[-251,119.5,-187,119,16,6.3],
];
// [x,z,width,depth,wall,roof,turn]
const pavilions=[
  [-362.6,137.4,21,24,28,14,.09],[-338,-157.5,21,29,28,15,-.095],[0,75.4,24,20.8,28,14],[.4,-72.4,22.6,19,28,14],
  [137.9,.2,22.4,33,31,14],[107,-72.4,15,19,26,11],[109.6,74.8,14,20,26,11],[-76.8,-73.2,18,18.6,26,11],[-77.6,75.2,18.6,20,26,11],
  [-106,-139,11.4,20,25,10,-.095],[-114.3,135,9,16.4,25,10],[-161.3,135,8.4,17,25,10],[208,-72.8,20.4,18.8,25,9],[211.8,72,19.5,26,25,9],
];
// The corners of the outline on the highest ground, around the Cour Carrée.
// They decide how high the city seats the block.
const highWalls=[[125.4,-14.3],[125.6,-9.4],[126.2,-3.3],[128.7,-16.8],[128.4,-24.2],[126.4,2.9],[128.4,-30.9],[127,7.7],[108.9,-58.4],[104.1,-58.7],
  [128,-37.5],[127.1,14.8],[130.9,19.3],[100.3,-62.3],[127.8,-43.7],[130.8,24.7],[96.2,-62],[112.3,-62.6],[91.6,-62],[131.2,31.3],[127.8,-50.4],[86.4,-61.3],
  [131.4,37.5],[125.5,-55.4],[100.8,-82.2],[148.4,16.9],[121.1,-62.6],[81.2,-61.9]];

function palace(m) {
  const {detail,skin}=m;
  const ring=(x,z,w,d,a,y)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>{
    const u=i*w/2,v=j*d/2;
    return [x+Math.cos(a)*u+Math.sin(a)*v,y,z-Math.sin(a)*u+Math.cos(a)*v];
  });
  for(const [x,z,X,Z,w,rise] of ranges) {
    const a=Math.atan2(X-x,Z-z),L=Math.hypot(X-x,Z-z),at=(k,y)=>ring((x+X)/2,(z+Z)/2,w-k,L-k,a,y);
    // The city has no walls here until its tile arrives, nor beyond some
    // 3.5 km, as the skyline archive leaves the palace out. These stand
    // inside its own.
    skin(at(3,-20),at(3,eaves),chantilly,false);
    skin(at(0,eaves-1),at(rise*.95,eaves+rise),slate,false);
    skin(at(rise*.95,eaves+rise),at(rise*.95+2.5,eaves+rise+.7),leads);
  }
  for(const [x,z,w,d,h,rise,a=0] of pavilions) {
    skin(ring(x,z,w,d,a,eaves-.4),ring(x,z,w,d,a,h),chantilly,false);
    skin(ring(x,z,w+1.4,d+1.4,a,h),ring(x,z,w+1.4,d+1.4,a,h+.8),course);
    const k=.36*Math.min(w,d);
    skin(ring(x,z,w,d,a,h+.8),ring(x,z,w-k,d-k,a,h+rise),slate,false);
    skin(ring(x,z,w-k+.8,d-k+.8,a,h+rise),ring(x,z,w-k+.8,d-k+.8,a,h+rise+.7),leads);
    for(const [i,j] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      const s=i?w/2:d/2,l=i?d:w,nx=Math.cos(a)*i+Math.sin(a)*j,nz=Math.cos(a)*j-Math.sin(a)*i,p=wall(x+nx*s,z+nz*s,nx,nz);
      const n=l>16?3:2;
      for(let c=0;c<n;c++)panel(m,p,(c-(n-1)/2)*l/(n+.4),eaves+1.4,l/(n+.4)*.42,h-eaves-2.4,.12,opening);
      // One tall stone dormer on each slope.
      const e=wall(x+nx*(s-.2),z+nz*(s-.2),nx,nz),b=[-1.7,1.7];
      if(!detail)continue;
      panel(m,e,0,h+.8,3.4,4.4,0,course);
      panel(m,e,0,h+1.4,1.7,3,.1,opening);
      m.face(course,e(-2,h+5.2),e(2,h+5.2),e(0,h+6.6));
      for(const u of b) {
        const q=[e(u,h+.8),e(u,h+5.2),e(u,h+5.2,-3.4),e(u,h+.8,-3.4)];
        m.face(course,...(u<0?q:q.reverse()));
      }
      for(const u of sides) {
        const q=[e(2*u,h+5.2),e(0,h+6.6),e(0,h+6.6,-4),e(2*u,h+5.2,-4)];
        m.face(slate,...(u<0?q.reverse():q));
      }
      // Chimney stacks at the corners.
      if(j)for(const u of sides)skin(ring(...[0,2].map(t=>p(u*(l/2-1.6),0,-3)[t]),1.5,3,a,h+.8),ring(...[0,2].map(t=>p(u*(l/2-1.6),0,-3)[t]),1.4,2.8,a,h+rise*.72),course);
    }
  }
}

// The Arc de Triomphe du Carrousel between the two long wings.
function carrousel(m,x,z) {
  const {detail}=m,t=Math.PI/2+.087,c=Math.cos(t),s=Math.sin(t);
  // u along the front, v towards the Tuileries.
  const at=(u,y,v)=>[x+c*u-s*v,y,z-s*u-c*v];
  const block=(u,v,w,d,y,h,col,W=w,D=d)=>{
    const ring=(a,b,y)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>at(u+i*a/2,y,v+j*b/2));
    m.skin(ring(w,d,y),ring(W,D,y+h),col);
  };
  const quick=!detail;
  const D=6.6,arches=[[-6.1,2.8,5.6],[0,4.6,8.6],[6.1,2.8,5.6]];
  for(const [u,w] of [[-8.6,2.2],[-3.5,2.4],[3.5,2.4],[8.6,2.2]])block(u,0,w,D,-4,14.2,chantilly);
  for(const [u,w,h] of arches) {
    block(u,0,w,D,h,10.2-h,chantilly);
    if(quick)continue;
    // The haunches of the arch on both fronts.
    const k=5;
    for(const f of sides)for(const e of sides)for(let i=0;i<k;i++) {
      const p=j=>{const a=j*Math.PI/2/k;return at(u+e*w/2*Math.cos(a),h-w/2+w/2*Math.sin(a),f*(D/2+.02));},q=[at(u+e*w/2,h,f*(D/2+.02)),p(i),p(i+1)];
      m.face(chantilly,...(f*e>0?q:q.reverse()));
    }
  }
  block(0,0,20.4,D+.9,10.2,1.1,course);
  block(0,0,18.6,D-.6,11.3,3,chantilly);
  block(0,0,19.4,D,14.3,.6,course);
  for(const f of sides)for(const u of [-8.7,-3.5,3.5,8.7]) {
    if(quick)continue;
    const p=at(u,0,f*(D/2+.75));
    block(u,f*(D/2+.75),1.3,1.3,-4,5.4,chantilly);
    m.tower(p[0],1.4,p[2],.42,7.9,.36,rose,8);
    block(u,f*(D/2+.6),1.3,1.5,9.3,2,course);
    // A soldier of the Grande Armée above each column.
    lathe(m,p[0],p[2],[[11.3,.45],[12.6,.32,course],[13.1,.4,course],[13.4,.14,course],[13.7,.2,course],[14,.03,course]],6,false);
  }
  if(quick)return block(0,0,5,3.4,14.9,3.6,bronze,2,1.4);
  for(const f of sides)for(const u of [-6.1,0,6.1]) {
    const q=[[-1.5,12],[1.5,12],[1.5,13.7],[-1.5,13.7]].map(([a,y])=>at(u+a,y,f*(D/2-.24)));
    m.face(rose,...(f<0?q:q.reverse()));
  }
  // The chariot of Peace, with its four horses.
  block(0,-.6,3.4,3.6,14.9,1,course);
  for(const u of [-2.3,-.8,.8,2.3]) {
    block(u,1.4,.6,2.1,16.1,.9,bronze);
    block(u,2.4,.45,.6,16.6,1.5,bronze,.35,.9);
    for(const v of [.7,2.1])block(u,v,.4,.3,14.9,1.3,bronze);
  }
  block(0,-1.2,1.7,1.5,15.9,1.2,bronze);
  const p=at(0,0,-1.2);
  lathe(m,p[0],p[2],[[17,.55],[18.3,.36,bronze],[18.7,.42,bronze],[19,.14,bronze],[19.3,.2,bronze],[19.6,.03,bronze]],6,false);
}

export function louvrePyramid(m,site) {
  const r=17.5;
  m.drape(()=>pyramid(m,0,0,r,21.65,false),[[-r,-r],[r,-r],[r,r],[-r,r]],7);
  for(const [x,z] of site.parts.slice(0,3))m.footing(()=>pyramid(m,x,z,4,5,true),x,z);
  m.seat(()=>palace(m),-65.2,-30.7,highWalls,-19.35);
  const [u,v]=site.parts[3];
  m.footing(()=>carrousel(m,u,v),u,v);
  m.drape(()=>{
    basin(m,[18.3,18.3],[36,0],[18.3,-18.3]);
    for(const s of sides) {
      const q=(x,z)=>[x,s*z];
      basin(m,q(-18.3,18.3),q(0,36),q(18.3,18.3));
      basin(m,q(2,37.8),q(37.5,38),q(37.5,2.7));
      basin(m,q(-1.8,37.8),q(-20,20.1),q(-37.7,37.8));
    }
  });
}
