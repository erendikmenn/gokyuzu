// Cour Napoléon, in the rotated grid of the palace. Pei's three smaller
// roof lights sit on the diagonals of their own squares. The west side of
// the principal pyramid opens towards the Arc de Triomphe du Carrousel.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';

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

export function louvrePyramid(m,site) {
  const r=17.5;
  m.drape(()=>pyramid(m,0,0,r,21.65,false),[[-r,-r],[r,-r],[r,r],[-r,r]],7);
  for(const [x,z] of site.parts)m.footing(()=>pyramid(m,x,z,4,5,true),x,z);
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
