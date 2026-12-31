// St Peter's Basilica and its square in Rome. +X faces east, towards the
// square. The basilica is drawn about the axis of the dome, the square about
// the obelisk. Sources of the sizes: docs/map/world-landmarks.md
import { gable, glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';

const travertine=0xddcfb4, pale=0xeee4cf, ash=0xbfb299, recess=0x453f39;
const lead=0xa6aca4, rib=0xced1c6, tile=0xb7a083, gold=0xe0b04a, granite=0xb48d78;
const pane=m=>m.night?glow(0xe6a75f):recess;

// Half of the plan, from the western apse along the outer wall to the porch.
const half=[[-81,2],[-78,9.5],[-73.5,14.5],[-66.5,18.5],[-66,21],[-57.5,31],[-54.5,34],[-54.5,54],[-42,54],
  [-41,52.5],[-33.5,53.5],[-32,57],[-23,62.5],[-18,63.5],[-15.5,70],[-9.5,75.6],[-3,78.2],[4,78],
  [10,75.4],[14.8,70.5],[18.4,63.5],[29,57.5],[33,53],[52,53],[52,49],[75,48.6],[75,37.7],[121,37.7]];

function saint(m,x,y,z,h=5.6) {
  const n=!m.detail?3:h>5?5:4;
  lathe(m,x,z,m.detail?[[y,h*.17],[y+h*.12,h*.12,pale],[y+h*.6,h*.15,ash],[y+h*.8,h*.09,pale],[y+h*.9,h*.075,pale],[y+h,.05,pale]]:
    [[y,h*.16],[y+h,h*.05,pale]],n,false);
}

function outside(m) {
  const {detail}=m;
  const plan=half.concat(half.slice().reverse().map(([x,z])=>[x,-z]));
  prism(m,plan,-14,45,travertine,ash);
  for(const s of sides)for(let i=1;i<half.length;i++) {
    const [ax,az]=half[i-1],[bx,bz]=half[i],dx=bx-ax,dz=bz-az,w=Math.hypot(dx,dz);
    if(w<4)continue;
    const p=wall((ax+bx)/2,s*(az+bz)/2,-dz/w,s*dx/w);
    // The giant order, its entablature and the attic run all the way round.
    for(const [y,h,d] of detail?[[29,1.2,.5],[33.4,1.2,.9],[44,1.1,.7]]:[[33.2,1.6,.6]])
      panel(m,p,0,y,w+d*.5,h,d,pale);
    const n=Math.max(1,Math.round(w/9.5)),bay=w/n;
    for(let k=0;k<n;k++) {
      const u=(k+.5-n/2)*bay, open=Math.min(3,bay*.42);
      panel(m,p,u,19.5,open,6.6,.12,pane(m));
      if(!detail)continue;
      panel(m,p,u,6,open,7,.12,recess);
      panel(m,p,u,37,open*.85,4.2,.12,recess);
      panel(m,p,u,26.4,open*1.5,.8,.35,pale);
      panel(m,p,u,13.3,open*1.4,.7,.3,pale);
      for(const e of sides)panel(m,p,u+e*bay*.42,1.2,bay*.11,27.8,.3,pale);
    }
  }
}

function roofs(m) {
  const {detail}=m;
  gable(m,wall(114,0,1,0),28.4,86,45,8,tile,travertine);
  gable(m,wall(-30,0,1,0),28,34,45,7,tile,travertine);
  for(const s of sides)gable(m,wall(0,s*62,0,s),28,32,45,7,tile,travertine);
  const n=detail?16:8;
  for(const [x,z] of [[-64,0],[0,-62],[0,62]])
    lathe(m,x,z,[[45,14.6],[49.6,9.4,lead],[51.6,.6,lead]],n,false);
  // Chapel skylights beside the nave.
  if(detail)for(const s of sides)for(const x of [58,73,88,103])
    lathe(m,x,s*(x<75?31:26),[[45,3.4],[48,3.3,pale],[50.6,1.2,lead],[52,.2,lead]],8,false);
}

function dome(m) {
  const {detail,face,beam,tower,night}=m, n=detail?32:16;
  prism(m,[[-32,-15.5],[-15.5,-32],[15.5,-32],[32,-15.5],[32,15.5],[15.5,32],[-15.5,32],[-32,15.5]],
    45,57.5,travertine,ash);
  lathe(m,0,0,detail?[[57.5,30.3],[61.5,30.3,travertine],[62.2,30.7,pale],[63,30.7,pale],[63,25.2,ash],
    [77.4,25.2,travertine],[77.6,26.4,pale],[78.8,26.6,pale],[79,25.6,ash],[83.2,25.6,travertine],
    [83.6,26.3,pale],[84.2,26.3,pale],[84.3,24.9,lead]]:
    [[57.5,30.3],[63,30.5,travertine],[63,25.2,ash],[78,25.2,travertine],[79,26.4,pale],[84.3,24.9,travertine]],n,false);
  for(let i=0;i<16;i++) {
    // Sixteen spurs with coupled columns, a window in every gap.
    const a=(i+.5)*tau/16,x=Math.sin(a),z=Math.cos(a),p=wall(25*x,25*z,x,z);
    const g=i*tau/16,X=Math.sin(g),Z=Math.cos(g),q=wall(25.2*X,25.2*Z,X,Z);
    const block=(w,y,h,d,col)=>m.skin([p(-w,y,d),p(w,y,d),p(w,y),p(-w,y)],
      [p(-w,y+h,d),p(w,y+h,d),p(w,y+h),p(-w,y+h)],col);
    block(1.15,63,12.4,3.1,travertine);
    block(2.2,75.4,2.8,4.6,pale);
    if(!detail) {
      panel(m,q,0,65.6,2.7,7.6,.15,pane(m));
      continue;
    }
    for(const s of sides) {
      const [cx,,cz]=p(s*1.25,0,3.6);
      lathe(m,cx,cz,[[63,.78],[74.2,.68,pale],[75.4,1,pale]],6,false);
    }
    panel(m,q,0,65.4,3.9,8.6,.08,pale);
    panel(m,q,0,65.9,2.6,7.2,.16,pane(m));
    if(i%2)m.arch(...q(0,72.6,.2),g,4,2.3,pale);
    else face(pale,q(-2.4,74,.3),q(2.4,74,.3),q(0,75.6,.3));
    panel(m,p,0,79.2,1.8,3.8,.75,pale);
    for(const s of sides)beam(q(s*1.7,82,.55),q(0,80.6,.55),.22,pale);
  }
  // Outer shell, 25 m in radius at the springing, up to the lantern terrace.
  const rows=detail?9:5, end=1.345, foot=84.3, rise=33.2;
  const shell=(i,j,out=0)=>{
    const a=(i+.5*(n/16))*tau/n, t=end*j/rows, r=24.9*Math.cos(t)+out;
    return [Math.sin(a)*r,foot+rise*Math.sin(t)/Math.sin(end)+out*.3,Math.cos(a)*r];
  };
  for(let i=0;i<n;i++)for(let j=0;j<rows;j++) {
    face(lead,shell(i,j),shell(i+1,j),shell(i+1,j+1),shell(i,j+1));
    if(i%(n/16)===0&&detail)beam(shell(i,j,.15),shell(i,j+1,.15),.46-.024*j,rib);
  }
  if(detail)for(let i=0;i<16;i++)for(const [j,w,h] of [[1.3,1.5,2.4],[3.9,1.2,1.8],[6,.9,1.3]]) {
    const a=i*tau/16,t=end*j/rows,r=24.9*Math.cos(t),x=Math.sin(a),z=Math.cos(a);
    const y=foot+rise*Math.sin(t)/Math.sin(end),p=wall(x*r,z*r,x,z);
    panel(m,p,0,y,w*1.5,h*1.15,.32,rib);
    panel(m,p,0,y+.2,w*.8,h*.72,.38,recess);
    face(lead,p(-w*.8,y+h*1.15,.4),p(w*.8,y+h*1.15,.4),p(0,y+h*1.6,-1.4*j/3-.6));
  }
  const shine=night?glow(0xffcf77):gold;
  lathe(m,0,0,[[117.2,6.1],[117.6,6.6,pale],[119,6.6,travertine],[119,3.4,ash],[126,3.4,night?glow(0xd99a52):recess],
    [126.2,5,pale],[127.2,5,pale],[127.6,3.2,ash],[128.6,2.6,lead],[131.6,.55,lead],[132,.5,shine]],detail?16:8,false);
  for(let i=0;i<(detail?16:8);i++) {
    const a=(i+.5)*tau/(detail?16:8);
    lathe(m,4.3*Math.sin(a),4.3*Math.cos(a),[[119,.36],[126.2,.34,pale]],detail?5:3,false);
    if(detail)lathe(m,4.6*Math.sin(a),4.6*Math.cos(a),[[127.2,.32],[129,.2,pale]],4,false);
  }
  lathe(m,0,0,[[131.9,.3],[132.5,1.05,shine],[133.2,1.25,shine],[133.9,1.05,shine],[134.5,.15,shine]],8);
  tower(0,134.4,0,.16,2.17,.14,shine,4);
  beam([0,135.7,-.85],[0,135.7,.85],.15,shine);
}

// Two smaller domes flank the crossing towards the square.
function chapels(m) {
  const {detail}=m, n=detail?16:8;
  for(const s of sides) {
    const x=37,z=s*37;
    lathe(m,x,z,[[45,10.2],[47.5,10.2,travertine],[47.5,7.9,ash],[54.6,7.9,travertine],[55,8.9,pale],
      [55.8,8.9,pale],[56,7.7,lead],[59.4,6.6,lead],[62,4.4,lead],[63.2,1.9,lead],
      [63.6,1.5,pale],[66.4,1.4,recess],[66.8,1.8,pale],[68.8,.2,lead]],n);
    lathe(m,-37,z,[[45,9.8],[48.4,9.6,travertine],[50.4,.5,tile]],8,false);
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,u=Math.sin(a),v=Math.cos(a),p=wall(x+7.75*u,z+7.75*v,u,v);
      if(detail)panel(m,p,0,49,2.6,4.6,.2,pane(m));
      if(detail)lathe(m,x+8.3*Math.sin(i*tau/8),z+8.3*Math.cos(i*tau/8),[[47.5,.5],[54.7,.45,pale]],5,false);
    }
  }
}

function facade(m) {
  const {box,detail,face}=m, p=wall(135.4,0,1,0);
  box(127.9,-14,0,15,58.6,115,0xcbbb9c);
  for(let i=0,n=detail?6:2;i<n;i++)box(140-i*4.4/n,-13,0,7,13+3*(i+1)/n,64,ash);
  const columns=[4.9,12.2,20.4,28.6];
  for(const s of sides) {
    for(const u of columns) {
      const [x,,z]=p(s*u,0,.45);
      lathe(m,x,z,detail?[[1.6,1.75],[2.6,1.5,pale],[25.7,1.28,travertine],[28.6,1.95,pale]]:
        [[2,1.5],[28.6,1.45,pale]],detail?10:4,false);
    }
    for(const u of [35.6,42.6,54.4])panel(m,p,s*u,2,2.7,26.6,.4,pale);
    // Portals below, the blessing loggia above, attic windows behind the order.
    for(const [u,w] of [[8.5,3.6],[16.3,3.1],[24.5,4.2],[32.2,2.6],[39.1,2.7]]) {
      panel(m,p,s*u,2.4,w,w>3.2?11:7,.08,w>3.2?recess:ash);
      panel(m,p,s*u,17.6,w*.8,6.8,.1,pane(m));
      if(!detail)continue;
      face(pale,p(s*u-w*.62,24.6,.35),p(s*u+w*.62,24.6,.35),p(s*u,26.1,.35));
      panel(m,p,s*u,16.6,w*1.15,.9,.7,pale);
      panel(m,p,s*u,37,w*.7,3.6,.1,recess);
      panel(m,p,s*u,40.7,w*.95,.5,.3,pale);
    }
    // Carriage arches close both ends. Valadier's clocks stand above them,
    // on the balustrade with the statues.
    m.arch(...p(s*48.6,1,.1),Math.PI/2,6.4,13,recess,detail&&pale);
    panel(m,p,s*48.6,18.6,3,6.4,.1,pane(m));
    if(detail)panel(m,p,s*48.6,37,2.6,3.6,.1,recess);
    box(134.3,45.7,s*48.6,2.2,5.8,6.4,travertine,2.2,4.2);
    dial(m,(u,y,d)=>p(s*48.6+u,y,d+.05),48.6,2,ash,pale,detail&&recess);
  }
  panel(m,p,0,2.4,4.8,12.4,.08,recess);
  panel(m,p,0,17.4,3.4,8.2,.1,pane(m));
  if(detail)panel(m,p,0,16.2,6.2,1.1,1.6,pale);
  box(128,28.6,0,16.6,4.8,116,pale);
  if(detail)for(const [y,o] of [[29.8,.9],[33.2,1.7]])box(128,y,0,16.6+o,.6,116+o,y>31?pale:ash);
  // The pediment covers just the middle four columns.
  face(travertine,p(-14.6,33.8,1.5),p(14.6,33.8,1.5),p(0,39.8,1.5));
  gable(m,wall(137.2,0,1,0),30,2.2,33.8,6.4,pale);
  box(128,44.6,0,15.8,1.1,115.8,pale);
  for(let i=-6;i<=6;i++)saint(m,134.2,45.7,i*6.2,i?5.7:6.2);
}

export function stPeters(m) {
  m.floodlight(0xffd9a0,(code,x,y)=>code===recess?.03:code===lead||code===rib?.34:x>118?.55:.36);
  outside(m);
  roofs(m);
  chapels(m);
  dome(m);
  facade(m);
}

// Bernini's two arms are circular arcs, struck from the discs in the paving.
const centre=32.8, reach=75.5*Math.PI/180;

function colonnade(m,s) {
  const {detail}=m, n=detail?36:18;
  const at=(i,r,y)=>{
    const a=reach*(2*i/n-1);
    return [r*Math.sin(a),y,s*(centre+r*Math.cos(a))];
  };
  const band=(r,y,R,Y,col)=>{
    for(let i=0;i<n;i++) {
      const [a,b]=s>0?[i,i+1]:[i+1,i];
      m.face(col,at(a,r,y),at(b,r,y),at(b,R,Y),at(a,R,Y));
    }
  };
  for(const [r,out] of [[65,1],[85.4,-1]]) {
    // Reversed courses turn the inner elevation towards the obelisk.
    const course=(q,y,Q,Y,col)=>out>0?band(Q,Y,q,y,col):band(q,y,Q,Y,col);
    course(r,-7,r,.7,ash);
    course(r+out*.7,13.4,r+out*.7,15.6,travertine);
    course(r+out*.7,15.6,r,16,pale);
    course(r,16,r,17.6,travertine);
  }
  band(85.4,.7,65,.7,ash);
  band(65.7,13.4,84.7,13.4,recess);
  band(85.4,17.6,75.2,20.6,tile);
  band(75.2,20.6,65,17.6,tile);
  for(const e of [0,n]) {
    const [near,back]=(e>0)===(s>0)?[85.4,65]:[65,85.4];
    for(const [y,Y,col] of [[-7,.7,ash],[13.4,17.6,travertine]])
      m.face(col,at(e,near,y),at(e,back,y),at(e,back,Y),at(e,near,Y));
    m.face(travertine,at(e,near,17.6),at(e,back,17.6),at(e,75.2,20.6));
  }
  // 36 files of four Doric columns. The ends and the middle carry a temple front.
  for(let i=0;i<36;i++)for(const [j,r] of [66.9,72.4,78,83.6].entries()) {
    if(!detail&&(j===1||j===2))continue;
    const a=reach*(2*(i+.5)/36-1),x=r*Math.sin(a),z=s*(centre+r*Math.cos(a));
    lathe(m,x,z,detail&&(j===0||j===3)?[[.7,.86],[12.5,.7,pale],[13.4,1,pale]]:[[.7,.84],[13.4,.76,pale]],
      detail?(j===0?7:5):3,false);
  }
  if(detail)for(let i=0;i<=34;i++) {
    const a=(reach-.03)*(2*i/34-1);
    // Those over a porch stand on its attic.
    saint(m,65.7*Math.sin(a),[0,1,16,17,18,33,34].includes(i)?20.8:17.6,s*(centre+65.7*Math.cos(a)),3.2);
  }
  // Porches at both ends and on the axis stand proud of the ring.
  for(const e of [-1,0,1])for(const [r,out] of [[64.9,-1],[85.5,1]]) {
    const w=e?5.4:7.2,a=e*(reach-w/r),u=out*Math.sin(a),v=out*Math.cos(a);
    const q=wall(out*r*u,s*(centre+out*r*v),u,s*v);
    const course=y=>[q(-w,y,.2),q(w,y,.2),q(w,y,-2.4),q(-w,y,-2.4)];
    m.skin(course(17.4),course(20.8),pale);
    if(detail)panel(m,q,0,18.3,3.4,1.5,.3,ash);
  }
}

function corridor(m,s) {
  const {detail}=m;
  const plan=s<0?[[-184,-60.2],[-84,-57.7],[-84,-48.6],[-184,-50.4]]:
    [[-184,64.6],[-84.6,50],[-84.6,60.6],[-184,75.8]];
  prism(m,plan,-9,16,travertine,tile);
  const [a,b]=s<0?[plan[3],plan[2]]:[plan[0],plan[1]];
  const dx=b[0]-a[0],dz=b[1]-a[1],w=Math.hypot(dx,dz);
  const p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,s*dz/w,-s*dx/w);
  panel(m,p,0,15.2,w,1.1,.5,pale);
  const n=detail?21:11;
  for(let i=0;i<n;i++) {
    const u=(i+.5-n/2)*w/n;
    panel(m,p,u,6.6,1.7,4.6,.1,pane(m));
    if(!detail)continue;
    panel(m,p,u-w/n/2,0,1.1,15.2,.25,pale);
    panel(m,p,u,11.6,2.3,.5,.3,pale);
    if(i%2)saint(m,...p(u,16,-.6),3.2);
  }
}

function fountain(m,z) {
  const {detail,night}=m, n=detail?16:8, water=night?glow(0x566f78):0xdfeaec;
  m.footing(()=>{
    lathe(m,0,z,[[-3,5],[.8,5,ash],[.8,4.5,pale],[.5,4.4,water]],n);
    lathe(m,0,z,[[.5,.9],[4,.7,granite],[4.8,2.55,pale],[5,2.4,water],[5.1,.6,water],[7,1,granite],[7.6,.8,pale]],n);
    if(detail)lathe(m,0,z,[[7.6,.5],[11.5,.32,water],[13.6,.05,water]],6,false);
  },0,z);
}

export function stPetersSquare(m) {
  const {box,beam,tower,detail,night}=m, shine=night?glow(0xffcf77):gold;
  m.floodlight(0xffd49a,(code)=>code===recess?.04:.45);
  // The Vatican obelisk: 25.3 m of red granite, 41 m with base and cross.
  for(const [y,w,h] of detail?[[-3,11.4,3.5],[.5,9.4,.6],[1.1,6.4,1.3]]:[[-3,11.4,4.1]])box(0,y,0,w,h,w,pale);
  box(0,2.4,0,4.4,4.8,4.4,granite);
  box(0,7.2,0,5.2,1,5.2,pale);
  box(0,8.2,0,3,.8,3,shine,2.7,2.7);
  box(0,9,0,2.7,23.6,2.7,granite,1.8,1.8);
  tower(0,32.6,0,1.27,1.7,.2,granite,4);
  tower(0,34.2,0,.75,3.6,.2,shine,6);
  tower(0,37.6,0,.17,3.4,.14,shine,4);
  beam([0,39.8,-.8],[0,39.8,.8],.15,shine);
  fountain(m,-59.6);
  fountain(m,60);
  for(const s of sides) {
    // Seated on the level of the open paving. The hill rises behind the arms.
    m.footing(()=>colonnade(m,s),0,s*60);
    m.footing(()=>corridor(m,s),-134,s*60);
  }
}
