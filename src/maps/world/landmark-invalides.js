// Dome church of Les Invalides, with the soldiers' church behind it. +Z is
// the entrance front. The origin lies under the gilded dome.
import { angle, gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const stone=0xd8ccb2, pale=0xe6dcc6, ash=0xb5a98f, shade=0x8d846f;
const slate=0x59616b, lead=0x8b9096, gold=0xd6a432, bright=0xeec35a, ochre=0xa67a24;
const glass=0x3a434a, black=0x25272a;

const ray=(a,r)=>wall(r*Math.sin(a),r*Math.cos(a),Math.sin(a),Math.cos(a));

// Pier standing on a radius of the drum.
function pier(m,a,r,R,w,y,Y,col,cap=true) {
  const p=ray(a,0), q=w/2;
  const ring=y=>[p(-q,y,R),p(q,y,R),p(q,y,r),p(-q,y,r)];
  m.skin(ring(y),ring(Y),col,cap);
}

function column(m,x,z,y,h,r,n=6) {
  m.tower(x,y,z,r,h-r*2,r*.86,pale,n);
  if(m.detail)m.box(x,y+h-r*2,z,r*1.8,r*2,r*1.8,stone,r*2.8,r*2.8);
}

// Tall light in a moulded frame, square or round at the head.
function light(m,p,u,y,w,h,round=false,pane=glass) {
  if(!m.detail)return panel(m,p,u,y,w,h,.14,pane);
  if(round) {
    m.arch(...p(u,y,.1),angle(p),w,h,pane,pale);
    return;
  }
  panel(m,p,u,y-.4,w+1,h+.8,.08,ash);
  panel(m,p,u,y,w,h,.14,pane);
  panel(m,p,u,y+h+.35,w+1.4,.45,.3,pale);
}

function balustrade(m,p,w,y,h) {
  panel(m,p,0,y,w,h,.02,shade);
  panel(m,p,0,y+h-.25,w,.25,.12,pale);
  if(!m.detail)return;
  panel(m,p,0,y,w,.28,.1,pale);
  const n=Math.max(2,Math.round(w/4.2));
  for(let i=0;i<=n;i++)panel(m,p,(i/n-.5)*(w-.7),y,.7,h,.14,pale);
}

function church(m,night) {
  const {box,detail}=m;
  box(0,-6,0,50.2,33,50,stone);
  box(0,26,0,52,.95,51.8,pale);
  box(0,13.8,0,52,.95,51.8,pale);
  if(detail) {
    box(0,12.5,0,50.7,.4,50.5,ash);
    box(0,-6,0,51.2,7.3,51,ash);
  }
  const faces=[wall(0,25),wall(25.1,0,1,0),wall(0,-25,0,-1),wall(-25.1,0,-1,0)];
  for(let i=0;i<4;i++) {
    const p=faces[i];
    for(const s of sides) {
      light(m,p,s*18.1,4.5,3.2,7.2,false,night&&i===0?glow(0x5a4630):glass);
      light(m,p,s*18.1,17.6,2.9,5.2);
      const u=s*(i===0?19.3:i===2?18:16.9), w=i===0?11.4:i===2?13.8:16;
      const q=(v,y,d=0)=>p(v+u,y,d);
      balustrade(m,q,w,26.95,1.5);
    }
  }
  // Pedimented centres of the two flanks.
  for(const s of sides) {
    box(s*25.6,-6,0,3.8,34.4,16.2,stone);
    box(s*25.7,27.4,0,4.9,1.1,17.2,pale);
    box(s*25.7,13.7,0,4.7,1.1,17,pale);
    gable(m,wall(s*28.1,0,s,0),17.2,5.4,28.5,3.3,lead,pale);
    const p=wall(s*27.5,0,s,0);
    light(m,p,0,4.6,3.5,7.7,true);
    light(m,p,0,16.6,4,8,true);
    for(const u of detail?[-7.1,-4.2,4.2,7.1]:[])for(const [y,h] of [[1.2,11.2],[15.2,10.8]]) {
      panel(m,p,u,y,1.25,h,.22,pale);
      panel(m,p,u,y+h,1.7,1.1,.3,ash);
    }
    // Small domed stairs beside the drum.
    if(!detail)continue;
    for(const z of [-9.4,9.3])lathe(m,s*22.4,z,[[26.9,2.1],[28.2,2.1,stone],[29.6,1.5,lead],[30.6,.2,lead]],10,false);
    lathe(m,s*9.5,23.7,[[27,2.1],[28.2,2.1,stone],[29.6,1.5,lead],[30.4,.2,lead]],10,false);
  }
}

function entrance(m,night) {
  const {box,detail}=m;
  // Two superimposed orders. Doric below, Corinthian above.
  box(0,-6,24.8,26.8,34.6,9.2,stone);
  for(const [y,h] of [[12.5,2.4],[26.4,2.2]]) {
    box(0,y,25.6,27.2,h,10,stone);
    box(0,y+h-.8,25.7,28.4,.85,11,pale);
    box(0,y,28,14.8,h,8.2,stone);
    box(0,y+h-.8,28,16,.86,9.4,pale);
  }
  box(0,-6,27.4,27.6,7.4,7.4,ash);
  box(0,-6,29.1,15.6,7.4,6.6,ash);
  box(0,14.9,27.6,27,1.5,6.6,ash);
  box(0,14.9,29,14.9,1.5,6.4,ash);
  gable(m,wall(0,32.7),16,8.4,28.6,3.3,lead,pale);
  const p=wall(0,29.4);
  if(detail) {
    const t=wall(0,32.7);
    m.face(ash,t(-5.8,29.1,.05),t(5.8,29.1,.05),t(0,31.35,.05));
    lathe(m,0,32.75,[[29.3,.9],[30.4,.8,pale],[30.9,.2,pale]],6,false);
  }
  for(const s of sides)for(const [y,h,r] of [[1.4,11.1,.72],[16.4,10,.62]]) {
    for(const x of [2.95,6.3])column(m,s*x,31.4,y,h,r,detail?8:5);
    for(const x of [7.9,12.3])column(m,s*x,30.1,y,h,r,detail?8:5);
    if(detail)for(const x of [2.95,6.3])panel(m,p,s*x,y,1.2,h,.2,ash);
    // Statues in the lower niches, carved trophies above them.
    if(detail) {
      const lower=y<10;
      if(lower)m.arch(...p(s*10.1,3.6,.06),0,2.2,6,shade,pale);
      else panel(m,p,s*10.1,18.4,2,6,.06,ash);
      const [x,,z]=p(s*10.1,0,.28);
      lathe(m,x,z,lower?[[3.7,.62],[6.6,.5,pale],[7.5,.55,pale],[8.3,.24,pale],[8.7,.2,pale]]:
        [[19,.35],[20.4,.72,pale],[22,.6,ash],[23.6,.2,pale]],6,false);
    }
    // Outer pairs flank the great windows below.
    if(y<10)for(const x of [14.2,21.5])column(m,s*x,25.8,y,h,r,detail?8:5);
  }
  // Bronze and gilded doors, then the open loggia above.
  panel(m,p,0,1.4,4.1,9.4,.1,shade);
  panel(m,p,0,1.4,3.2,7.2,.18,night?glow(0xb9803a):0x33414e);
  if(detail) {
    panel(m,p,0,8.9,3.2,1.3,.2,ash);
    for(const u of [-.8,.8])for(const y of [2,4.4])panel(m,p,u,y,1.1,1.9,.24,gold);
    m.arch(...p(0,16.5,.08),0,4.7,9.3,shade,pale);
    panel(m,p,0,16.5,3.6,5.4,.16,black);
  } else panel(m,p,0,16.5,4.4,8.4,.12,shade);
  // Saints at the ends of the lower storey.
  if(detail)for(const s of sides)for(const x of [14.9,21.6])
    lathe(m,s*x,25.7,[[14.7,.62],[17,.48,pale],[17.8,.52,ash],[18.6,.2,pale]],6,false);
  for(let i=0;i<(detail?5:2);i++) {
    const k=i/(detail?5:2);
    box(0,-6,33.4+k*3.4,32,7.2-k*1.2,1.4+k,ash);
  }
}

function drum(m) {
  const {detail,box}=m,n=detail?36:12;
  lathe(m,0,0,[[26.5,16],[32.6,16,stone],[33.2,14.4,pale],[33.3,13.65,pale],[43.7,13.65,stone],[45.1,14.2,pale],
    [45.8,15.7,ash],[46.3,15.8,pale],[46.32,15.2,lead],[47.7,15.2,shade],[48,15.1,pale],[48,13.3,lead],
    [54.2,13.2,stone],[54.8,14.1,ash],[55.4,14.1,pale],[55.8,13.7,lead]],n,false);
  for(let i=0;i<12;i++) {
    const a=i*tau/12, b=a+tau/24;
    const ax=Math.sin(a),az=Math.cos(a), out=i%3!==0;
    // Deep windows between twelve pairs of columns.
    const p=ray(b,13.75);
    if(detail) {
      panel(m,p,0,33.5,4.4,9.6,.32,pale);
      panel(m,p,0,33.9,2.9,7.8,.42,glass);
      const [u,v]=[p(-1.45,41.65,.42),p(1.45,41.65,.42)];
      m.face(glass,u,v,p(.75,42.2,.42),p(-.75,42.2,.42));
      panel(m,ray(b,14.05),0,43.7,3.6,.8,.12,ash);
      m.arch(...ray(b,13.4)(0,48.5,0),b,2.3,4.9,glass,pale);
    } else {
      panel(m,p,0,33.9,3.1,8.2,.4,glass);
      panel(m,ray(b,13),0,48.6,2.2,4.3,.45,glass);
    }
    if(out) {
      // Eight buttresses carry four columns each and a carved scroll.
      pier(m,a,12.5,16.1,3.5,26.6,46,stone,false);
      pier(m,a,13,17.7,4.8,26.6,33.2,stone,detail);
      if(detail) {
        pier(m,a,13,17.6,4.6,43.6,45.4,stone,false);
        pier(m,a,13,18.2,5.4,45.4,46.3,pale);
        pier(m,a,14.6,17.7,4.7,46.3,48.05,pale);
      } else pier(m,a,13,17.9,4.9,43.6,48.05,pale);
      const s=ray(a,0), w=.62;
      const line=[[16.7,48],[16.4,49.5],[14.9,50.6],[14.3,53],[14.2,54.4]];
      if(detail)for(let j=1;j<line.length;j++) {
        const [r,y]=line[j-1],[R,Y]=line[j];
        m.face(ash,s(-w,y,r),s(w,y,r),s(w,Y,R),s(-w,Y,R));
        for(const e of sides) {
          const q=[s(e*w,y,13),s(e*w,y,r),s(e*w,Y,R),s(e*w,Y,13)];
          m.face(stone,...(e<0?q:q.reverse()));
        }
      }
      for(const u of sides) {
        const [x,,z]=s(u*1.55,0,16.9);
        column(m,x,z,33.2,10.5,.56,detail?6:4);
        if(!detail)continue;
        const [X,,Z]=s(u*2.35,0,14.9);
        column(m,X,Z,33.2,10.5,.52,5);
      }
    } else {
      pier(m,a,12.5,15.9,4.2,26.6,33.2,stone);
      const s=ray(a,0);
      for(const u of sides) {
        const [x,,z]=s(u*1.15,0,14.9);
        column(m,x,z,33.2,10.5,.54,detail?6:4);
      }
      pier(m,a,12.8,13.8,1.5,48,54.4,pale,false);
    }
    // Stone candelabra along the foot of the dome.
    if(detail)lathe(m,ax*14,az*14,[[55.4,.4],[56.1,.3,pale],[56.8,.6,ash],[57.4,.22,ash],[58.9,.32,shade],[59.4,.08,shade]],6,false);
  }
}

// Measured curve of the outer shell, [height, radius].
const shell=[[55.7,13.6],[56.5,13.55],[57.3,13.45],[59.6,12.95],[62.2,12.1],[64.5,11.05],[66.6,9.7],[68.4,8],[69.8,6.2]];
const rough=[[55.7,13.6],[57.3,13.45],[62.2,12.1],[66.6,9.7],[69.8,6.2]];

function dome(m) {
  const {detail,face}=m, curve=detail?shell:rough;
  const at=(a,y,r)=>[Math.sin(a)*r,y,Math.cos(a)*r];
  const radius=y=>{
    let i=1;
    while(i<shell.length-1&&shell[i][0]<y)i++;
    const [a,r]=shell[i-1],[b,R]=shell[i];
    return r+(R-r)*(y-a)/(b-a);
  };
  for(let i=0;i<12;i++) {
    const a=i*tau/12, d=tau/360;
    // Paired gilded ribs with a garland between them, then a leaded panel.
    const strips=detail?[[-6.2,-1.7,gold],[-1.7,1.7,ochre],[1.7,6.2,gold],[6.2,15,lead],[15,23.8,lead]]:
      [[-6.2,6.2,gold],[6.2,23.8,lead]];
    for(let j=1;j<curve.length;j++)for(const [u,v,col] of strips) {
      const [y,r]=curve[j-1],[Y,R]=curve[j];
      const rim=detail?(j===1?lead:j===2||j===curve.length-1?gold:col):(j===1?gold:col);
      face(rim,at(a+u*d,y,r),at(a+v*d,y,r),at(a+v*d,Y,R),at(a+u*d,Y,R));
    }
    // Trophies of arms on each panel, with a small round dormer.
    const b=a+15*d;
    const patch=(y,h,w,col,o=.16)=>{
      const q=(u,e)=>{
        const Y=y+e*h, r=radius(Y)+o;
        return at(b+u*w/r,Y+o*.6,r);
      };
      face(col,q(-.45,-.5),q(.45,-.5),q(1,0),q(-1,0));
      face(col,q(-1,0),q(1,0),q(.5,.5),q(-.5,.5));
    };
    if(detail) {
      patch(59.4,1.5,.45,gold);
      patch(61.1,2.6,1.35,bright);
      patch(63.9,2.5,1.5,gold);
      patch(66.2,2,1.05,bright);
      patch(65,.85,.42,black,.32);
      patch(68,1.1,.6,gold);
      // Crossed standards and lances behind the shields.
      for(const y of [61.3,64.1])for(const s of sides)for(const e of [-1,1]) {
        const q=(u,v)=>{
          const Y=y+v, r=radius(Y)+.24;
          return at(b+u/r,Y+.1,r);
        };
        const flag=[q(s*.2,-.35*e),q(s*.75,e*.2),q(s*1.75,e*1.45)];
        face(gold,...(s*e>0?flag:flag.reverse()));
      }
    } else patch(63.4,6.4,1.3,gold,.3);
  }
}

function lantern(m) {
  const {detail,beam,box}=m, n=detail?20:8;
  lathe(m,0,0,detail?[[69.6,6.4],[70.3,6.3,gold],[70.9,5.2,bright],[71.1,4.9,ochre],[72.9,4.9,0x4d5a48],[73.3,5.5,ochre],
    [73.9,6,bright],[74.4,6,gold],[74.42,5.7,ochre],[75.4,5.7,ochre],[75.5,5.55,bright],[74.5,5.4,ochre],[74.5,1,gold]]:
    [[69.6,6.3],[70.9,5,gold],[73,5,ochre],[74.2,6,bright],[74.6,1,gold]],n,false);
  // Four open arches between canted corners, each with its own columns.
  if(detail) {
    for(let i=0;i<4;i++) {
      const a=i*tau/4, c=a+tau/8, p=ray(a,3.35), q=ray(c,0);
      pier(m,c,2.7,3.75,2.1,74.5,82.4,gold,false);
      const r=.95;
      for(let j=0;j<6;j++) {
        const b=j*Math.PI/6,e=(j+1)*Math.PI/6;
        m.face(gold,p(r*Math.cos(b),79.4+r*Math.sin(b)),p(r*Math.cos(b),82.4),p(r*Math.cos(e),82.4),p(r*Math.cos(e),79.4+r*Math.sin(e)));
      }
      for(const u of sides) {
        panel(m,p,u*1.35,74.5,.8,7.9,0,gold);
        const [x,,z]=q(u*.85,0,4.15);
        m.tower(x,74.5,z,.3,7.9,.26,bright,5);
      }
      pier(m,c,2.4,4.75,2.7,82.4,83.8,bright);
      // A virtue stands over each corner.
      const [x,,z]=q(0,0,4);
      lathe(m,x,z,[[83.8,.55],[85.4,.42,gold],[86,.5,bright],[86.4,.2,gold],[86.9,.22,bright]],6,false);
    }
    m.tower(0,74.5,0,.35,8,.35,ochre,4);
  } else {
    m.tower(0,74.5,0,4.2,8,4.2,gold,8);
    for(let i=0;i<4;i++)panel(m,ray(i*tau/4,4),0,75,1.7,5.6,.15,black);
  }
  lathe(m,0,0,detail?[[82.4,3.6],[83,4,gold],[83.8,4.1,bright],[84,3.2,ochre],[85.4,2.9,gold],[86.6,2.2,ochre],[87,2.3,bright],
    [87.4,1.55,gold],[98.1,.42,gold]]:[[82.4,4.2],[83.8,4.5,bright],[86.6,2.3,ochre],[98.1,.42,gold]],8,false);
  if(detail) {
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8;
      m.face(ochre,...[[-.2,88.6,1.4],[.2,88.6,1.4],[.07,97,.52],[-.07,97,.52]].map(([u,y,r])=>ray(a,0)(u,y,r*.95+.05)));
    }
    lathe(m,0,0,[[97.9,.4],[98.3,.75,gold],[98.8,.85,bright],[99.3,.7,gold],[99.7,.15,ochre]],8,false);
  }
  beam([0,98,0],[0,107,0],.17,gold);
  beam([-1.15,105.1,0],[1.15,105.1,0],.17,gold);
}

// Oval sanctuary linking the dome to the older church.
function sanctuary(m) {
  const {detail}=m,n=detail?24:12;
  const ring=(y,k)=>Array.from({length:n},(_,i)=>[12.1*k*Math.sin(i*tau/n),y,-28.1+8.7*k*Math.cos(i*tau/n)]);
  const course=(y,k,Y,K,col,cap=false)=>m.skin(ring(y,k),ring(Y,K),col,cap);
  course(-6,1,26.4,1,stone);
  course(26.4,1.05,27.4,1.05,pale,true);
  course(27.4,.96,29,.9,lead);
  course(29,.9,30.9,.68,lead);
  course(30.9,.68,32.2,.2,lead,true);
  for(const s of sides) {
    light(m,wall(s*12.05,-28.1,s,0),0,17.4,2.4,5.4,true);
    lathe(m,s*12,-37.2,[[-6,4.8],[10.6,4.8,stone],[11.2,5.1,pale],[13.2,3.6,lead],[14.7,1.2,lead],[15.3,.2,pale]],detail?14:7,false);
  }
}

function soldiers(m) {
  const {box,detail}=m, x=-.2;
  // Steep slate roof, hipped where it meets the sanctuary.
  box(x,-6,-71.5,15.2,30.6,63,stone);
  if(detail)box(x,24.1,-71.5,16,.6,63.2,pale);
  const e=8.1,y=24.7,h=35;
  m.face(slate,[x-e,y,-103],[x-e,y,-40],[x,h,-46.5],[x,h,-103]);
  m.face(slate,[x+e,y,-40],[x+e,y,-103],[x,h,-103],[x,h,-46.5]);
  m.face(slate,[x-e,y,-40],[x+e,y,-40],[x,h,-46.5]);
  m.face(stone,[x+e,y,-103],[x-e,y,-103],[x,h,-103]);
  if(detail)m.beam([x,h,-103],[x,h,-46.5],.22,lead);
  lathe(m,x,-46.6,[[34.8,.5],[36,.3,lead],[38.4,.06,lead]],5,false);
  for(const s of sides) {
    box(x+s*9.85,-6,-70.4,4.7,19.8,54.2,stone);
    const p=wall(x+s*12.2,-70.4,s,0), q=wall(x+s*7.6,-70.4,s,0);
    m.face(slate,p(-27.1,13.8,.1),p(27.1,13.8,.1),q(27.1,16.6),q(-27.1,16.6));
    if(detail)panel(m,p,0,13.1,54.2,.7,.1,pale);
    const n=9;
    for(let i=0;i<n;i++) {
      const u=(i-4)*5.85;
      if(detail) {
        light(m,p,u,1.6,2,3.4,true);
        light(m,p,u,7.4,2,4.2);
        light(m,q,u,17.4,2.5,5.8,true);
      } else {
        panel(m,p,u,2,1.9,9.4,.12,glass);
        panel(m,q,u,17.4,2.2,5.6,.12,glass);
      }
      // Buttress walls cross the aisle roofs between the lights.
      if(detail&&i<n-1) {
        const v=u+2.92,t=.35;
        for(const k of sides) {
          const web=[p(v+k*t,13.8),p(v+k*t,16.3),q(v+k*t,20.6),q(v+k*t,14)];
          m.face(stone,...(k<0?web:web.reverse()));
        }
        m.face(ash,p(v-t,16.3),p(v+t,16.3),q(v+t,20.6),q(v-t,20.6));
        panel(m,p,v,13.8,2*t,2.5,.02,ash);
      }
    }
  }
}

export function invalides(m) {
  // Warm projectors pick out the drum and lantern. The lower church stays dim.
  m.floodlight(0xffc46a,(code,x,y,z)=>{
    if(code===glass||code===black)return y>40?.3:.03;
    if(y>69)return 1.15;
    if(y>55.6)return code===lead?.2:.5;
    if(y>30&&Math.hypot(x,z)<19)return .72+.3*Math.min(1,(y-30)/16);
    return z>-26?.1:.05;
  });
  church(m,m.night);
  entrance(m,m.night);
  drum(m);
  dome(m);
  lantern(m);
  sanctuary(m);
  soldiers(m);
}
