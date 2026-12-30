// The tower's three buttresses retract at different storeys. Dimensions are
// relative to the summit survey point, +Z along the south wing. Only the
// curved end exposed above the next setback receives windows.
import { glow, prism, sides, tau } from './landmark-architecture.js';

const glass=[0x6b91a9,0x82a5b9,0x527899,0x95b4c7,0x456e8d,0x61869c,0x54758f];
const alloy=0xd6e2e3, dark=0x2d485b, shade=0x9daeb5, bronze=0xc7b89d;
const levels=[[520,360,235,130,35],[460,315,200,105,35],[405,270,160,70,35]];
// Tangent, half-width and measured tip, from the core out to the base.
const leaves=[[13.72,13.92,24.55],[22.12,12.81,33.72],[31.25,11.92,41.96],
  [40.1,10.48,51.14],[49.12,9.03,61.37]];
function rotate(i) {
  const a=i*tau/3, c=Math.cos(a),s=Math.sin(a);
  return (x,z)=>[x*c+z*s,-x*s+z*c];
}
const point=([x,z],y)=>[x,y,z];

function cladding(m,a,b,y,Y,k) {
  const {face,detail,beam,night}=m;
  const w=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const nx=(a[1]-b[1])/w,nz=(b[0]-a[0])/w;
  const p=(u,v,d=0)=>[a[0]+u*(b[0]-a[0])+nx*d,v,a[1]+u*(b[1]-a[1])+nz*d];
  // Continuous silver spandrels behind separate blue-grey panes.
  const tint=glass[(k*3+1)%7];
  face(detail?alloy:tint,p(0,y),p(1,y),p(1,Y),p(0,Y));
  face(shade,[0,Y,0],p(0,Y),p(1,Y));
  if(!detail) {
    if(k%3===1)face(night?glow(0xc3a674):shade,p(0,y,.12),p(.11,y,.12),p(.11,Y,.12),p(0,Y,.12));
    return;
  }
  const steps=Math.max(1,Math.round((Y-y)/3.96));
  for(let j=0;j<steps;j++) {
    const lo=y+j*(Y-y)/steps,hi=y+(j+1)*(Y-y)/steps;
    const mech=[78,155,312,420].some(h=>lo>=h&&lo<h+8);
    const code=(j*13+k*31+j*k)%29;
    const col=mech?bronze:night&&code<8?glow(code%3?0xd6a665:0xbdd3df):code<7?glass[(k+code)%7]:tint;
    face(col,p(.01,lo+.1,.11),p(.99,lo+.1,.11),p(.99,hi-.64,.11),p(.01,hi-.64,.11));
  }
  beam(p(0,y,.12),p(0,Y,.12),.137,night&&k%5===0?glow(0xb8c8d0):alloy);
  const u=.062/w;
  face(shade,p(.5-u,y,.18),p(.5+u,y,.18),p(.5+u,Y,.18),p(.5-u,Y,.18));
  face(night?glow(0xffdfab):alloy,p(0,Y-.47,.22),p(1,Y-.47,.22),p(1,Y,.22),p(0,Y,.22));
}

function wing(m,i) {
  const plan=rotate(i), heights=levels[i];
  let root=8.42,width=root*Math.sqrt(3);
  for(let j=0;j<leaves.length;j++) {
    const [d,r,tip]=leaves[j],top=heights[j],start=heights[j+1]||15;
    const side=plan(-r,d);
    cladding(m,plan(-width,root),side,15,top,37*i+9*j);
    cladding(m,plan(r,d),plan(width,root),15,top,37*i+9*j+1);
    // Paired rounded noses, projected beyond the face of the lower course.
    const arc=m.detail?[[-1,0],[-.83,.45],[-.46,.77],[0,1],[.46,.77],[.83,.45],[1,0]]:
      [[-1,0],[-.74,.59],[0,1],[.74,.59],[1,0]];
    let a=side;
    for(let k=1;k<arc.length;k++) {
      const [u,v]=arc[k], b=plan(r*u,d+v*(tip-d));
      cladding(m,a,b,start,top,37*i+9*j+1+k);
      a=b;
    }
    if(m.detail) {
      // A projecting parapet and small mechanical deck on each terrace.
      const v=plan(0,tip-2.73);
      m.face(dark,...m.rect(v[0],top+.038,v[1],1.62,1.46));
      for(const s of sides) {
        const q=plan(s*r*.56,d+(tip-d)*.59);
        m.face(dark,...m.rect(q[0],top+.04,q[1],.95,.95));
      }
    }
    root=d;width=r;
  }
}

function crown(m) {
  const {tower,night,detail,beam}=m;
  // As the wings disappear, each tier clips a different face of the core.
  // The three tiny summit sections and the beacon survive here even though
  // those polygons are smaller than the city's generic building cutoff.
  const courses=[
    [545,[[-14.58,8.42],[14.58,8.42],[13.3,-9.35],[-.72,-19.82],[-14.26,-9.11]]],
    [560,[[-14.4,8.28],[-.81,13.7],[14.32,8.22],[12.67,-9.69],[-.7,-13],[-13.84,-8.74]]],
    [580,[[-16.03,8.44],[-.81,13.7],[9.96,3.64],[12.69,-9.69],[-.7,-13],[-13.84,-8.74]]],
    [605,[[-9.95,5],[-.81,13.7],[9.55,4.32],[12.69,-9.69],[-.7,-13],[-13.84,-8.74]]],
    [625,[[-9.95,5],[-.76,13.67],[9.55,4.32],[7.18,-5.76],[-.7,-13],[-13.84,-8.74]]],
    [645,[[-9.95,5],[-.42,7.71],[9.55,4.32],[7.18,-5.76],[-.7,-13],[-13.84,-8.74]]],
    [660,[[-9.95,5],[-.42,7.71],[9.55,4.32],[7.18,-5.76],[-.7,-13],[-8.45,-5.45]]],
    [680,[[-9.95,5],[-.42,7.71],[9.55,4.32],[7.18,-5.76],[-.6,-7.55],[-8.45,-5.45]]],
    [700,[[-9.95,5],[-.42,7.71],[4.81,1.62],[7.18,-5.76],[-.6,-7.55],[-8.45,-5.45]]],
    [710,[[-5.41,2.31],[-.42,7.71],[4.81,1.62],[7.18,-5.76],[-.6,-7.55],[-8.45,-5.45]]],
    [720,[[-5,1.65],[3.65,1.25],[2.33,-1.41],[-1,-5.92],[-4.15,-1.13]]],
    [740,[[-5,1.65],[3.65,1.25],[2.33,-1.41],[-2.08,-1.91],[-4.15,-1.13]]],
    [760,[[-5,1.65],[-2.76,2.02],[-.89,-.42],[-2.08,-1.91],[-4.15,-1.13]]],
  ];
  let y=15;
  for(const [top,outline] of courses) {
    prism(m,outline,y,top,glass[(top/5)%7],alloy);
    for(let k=0;k<outline.length;k++) {
      const a=outline[k],b=outline[(k+1)%outline.length];
      if(detail) {
        const lo=top===545?[520,460,460,405,405][k]:y;
        beam(point(a,lo),point(a,top),.24,night&&k%2===0?glow(0xacc6ce):alloy);
        const step=(top-lo)/Math.ceil((top-lo)/4.2);
        for(let j=1;j<Math.ceil((top-lo)/4.2);j++) {
          const h=lo+j*step;
          const out=(p,H)=>[p[0]*1.023,H,p[1]*1.023];
          m.face(night&&(j+k)%5===0?glow(0xdfb269):shade,out(a,h),out(b,h),out(b,h+.59),out(a,h+.59));
        }
      }
      if(detail||k%2===0)beam(point(a,top-.29),point(b,top-.29),.24,night?glow(0xf7d48e):alloy);
    }
    y=top;
  }
  const x=-.76,z=-1.15;
  tower(x,710,z,2.17,51.9,1.47,alloy,10);
  tower(x,761.9,z,1.41,45.3,.87,shade,8);
  tower(x,807.2,z,.87,19.78,.48,alloy,8);
  tower(x,826.98,z,.56,1.02,.51,night?glow(0xff3826):0xba463c,6);
  if(detail)for(const h of [712,724,739,748,761,774,790,807]) {
    const r=2.55-(h-712)*.013;
    tower(x,h,z,r,.62,r,night?glow(0xfbd897):alloy,8);
  }
}

function plinth(m) {
  // Each of the three entrance wings follows a long point separated by
  // convex glazed lobbies. End before the service building on the south arm.
  m.tower(0,-16,0,18.36,31,18.36,dark,12);
  for(let i=0;i<3;i++) {
    const p=rotate(i), tip=i?91.63:86.7;
    const plan=[p(-15.55,11.1),p(-13.17,69.84),p(0,tip),p(13.1,69.84),p(15.24,11.1)];
    prism(m,plan,-16,15,glass[2],shade);
    const rotateLobby=rotate(i+.5), [x,z]=rotateLobby(0,23.4);
    m.tower(x,-14,z,11.48,29,11.48,glass[1],m.detail?16:8);
    if(!m.detail)continue;
    const lip=y=>Array.from({length:12},(_,j)=>[x+11.93*Math.sin(tau*j/12),y,z+11.93*Math.cos(tau*j/12)]);
    for(const y of [3.52,8.7,13.96])m.skin(lip(y),lip(y+.49),alloy,false);
    for(let j=0;j<8;j++) {
      const a=tau*j/8,cx=x+11.58*Math.sin(a),cz=z+11.58*Math.cos(a);
      m.beam([cx,0,cz],[cx,14.8,cz],.2,alloy);
    }
    for(let k=0;k<4;k++) {
      const a=plan[k],b=plan[k+1];
      for(const y of [4.2,9.15,14.63])m.beam(point(a,y),point(b,y),.32,alloy);
    }
    for(const s of sides) {
      const a=p(s*12.68,68.4),b=p(s*2.6,tip-6);
      m.beam(point(a,15.17),point(b,15.17),.3,shade);
      for(let j=0;j<12;j++) {
        const u=s*(14.89-j*.158),d=17.3+4.6*j;
        const tick=(x,z)=>point(p(x,z),15.06);
        m.face(alloy,tick(u,d-s*.14),tick(u*.84,d-s*.14),tick(u*.84,d+s*.14),tick(u,d+s*.14));
      }
    }
  }
}

export function burjKhalifa(m) {
  plinth(m);
  for(let i=0;i<3;i++)wing(m,i);
  crown(m);
}
