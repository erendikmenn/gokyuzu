// Westminster Abbey. The origin lies under the crossing, +Z is the west
// front and +X the south side with the cloister and the chapter house.
import { gable, glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';

const stone=0xcfc7b4, pale=0xe2dccb, ash=0xaca48f, lead=0x868d93, slate=0x6c7278;
const glass=0x39414a, black=0x25231f, gold=0xd9a83a;
const lit=(m,i)=>m.night&&i%5<2?glow(0xffcf8c):glass;
const ray=(x,z,a,r)=>wall(x+r*Math.sin(a),z+r*Math.cos(a),Math.sin(a),Math.cos(a));

// Pointed window with a mullion, drawn on a wall frame.
function lancet(m,p,u,y,w,h,col,d=.12) {
  const spring=y+h-w*.95, q=w/2;
  m.face(col,p(u-q,y,d),p(u+q,y,d),p(u+q,spring,d),p(u-q,spring,d));
  if(!m.detail)return m.face(col,p(u-q,spring,d),p(u+q,spring,d),p(u,y+h,d));
  m.face(col,p(u-q,spring,d),p(u+q,spring,d),p(u+q*.72,spring+w*.55,d),p(u-q*.72,spring+w*.55,d));
  m.face(col,p(u-q*.72,spring+w*.55,d),p(u+q*.72,spring+w*.55,d),p(u,y+h,d));
  if(w>1.6)panel(m,p,u,y,.2,h-w*.5,d+.08,pale);
}

function rose(m,p,y,r) {
  const n=m.detail?16:8, at=(i,r,d)=>p(r*Math.cos(i*tau/n),y+r*Math.sin(i*tau/n),d);
  for(let i=0;i<n;i++) {
    m.face(glass,p(0,y,.16),at(i,r,.16),at(i+1,r,.16));
    if(!m.detail)continue;
    m.face(pale,at(i,r,.3),at(i,r*1.13,.3),at(i+1,r*1.13,.3),at(i+1,r,.3));
    m.face(pale,at(i-.12,r*.2,.26),at(i-.03,r,.26),at(i+.03,r,.26),at(i+.12,r*.2,.26));
  }
}

const pinnacle=(m,x,y,z,w,h)=>m.box(x,y,z,w,h,w,pale,.1,.1);

// One flank of a limb, n bays between length/2 on either side of the frame.
// The aisle wall lies in the frame, the clerestory `inner` metres behind it.
function flank(m,p,length,n,inner,top=22) {
  const k=m.detail?n:Math.ceil(n/2), step=length/k;
  for(let i=0;i<k;i++) {
    const u=(i+.5)*step-length/2, w=m.detail?2.7:3.8;
    lancet(m,p,u,3,w,9.4,lit(m,i*3+n));
    lancet(m,p,u,15,m.detail?2.5:3.4,5.4,glass);
    lancet(m,p,u,24.6,w,6.4,lit(m,i*2+n),-inner+.12);
  }
  if(!m.detail)return;
  for(let i=0;i<=n;i++) {
    const u=i*step-length/2, a=p(u,0,.55), b=p(u,30.2,-inner+.1);
    m.box(a[0],-5,a[2],1.5,top+7,1.5,stone,1.2,1.2);
    pinnacle(m,a[0],top+2,a[2],1.2,5);
    // Flying buttresses cross the aisle roof in two flights.
    m.beam(p(u,top+1.4,.3),b,.34,pale);
    m.beam(p(u,top-1,.3),p(u,25.4,-inner+.1),.3,pale);
  }
  panel(m,p,0,13.2,length,.45,.2,pale);
  panel(m,p,0,top-.7,length,.9,.26,pale);
  panel(m,p,0,31.6,length,1.3,-inner+.24,pale);
}

// Lean-to roof between the aisle wall and the clerestory.
function leanTo(m,p,length,inner,top=22) {
  const q=length/2;
  m.face(lead,p(-q,top,0),p(q,top,0),p(q,24.4,-inner),p(-q,24.4,-inner));
}

function body(m) {
  const {box}=m;
  // Nave, transepts and choir under one ridge, crossed by a low lantern.
  box(0,-5,38,13.4,37.6,63,stone);
  box(0,-5,0,60.2,37.6,13.4,stone);
  box(0,-5,-12,13.4,37.6,11,stone);
  gable(m,wall(0,69.5),14,63,32.4,10.6,lead,stone);
  gable(m,wall(0,-6),14,11.2,32.4,10.6,lead,stone);
  for(const s of sides)gable(m,wall(s*30.1,0,s,0),14,23.6,32.4,10.6,lead,stone);
  box(0,31,0,14,16.4,14,stone);
  box(0,47.4,0,14.4,.9,14.4,pale);
  box(0,48.3,0,13.4,3.2,13.4,lead,.4,.4);
  for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const p=wall(x*7,z*7,x,z);
    for(const u of m.detail?[-3.6,0,3.6]:[-2.6,2.6])lancet(m,p,u,44.2,1.6,2.8,glass);
  }
  if(m.detail)for(const s of sides)for(const t of sides)pinnacle(m,s*6.7,48.3,t*6.7,1.1,3.4);
  // Aisles of the nave and both sides of the transepts.
  for(const s of sides) {
    box(s*9.6,-5,41.2,6,27,55.6,stone);
    leanTo(m,wall(s*12.6,41.2,s,0),55.6,5.9);
    // The Deanery stands against the west end of the south aisle.
    const n=s>0?7:9;
    flank(m,wall(s*12.6,13.8+n*3.04,s,0),n*6.08,n,5.9);
    for(const t of sides) {
      box(s*21.4,-5,t*10,17,27,6.6,stone);
      const q=wall(s*21.5,t*13.3,0,t);
      leanTo(m,q,16.8,6.6);
      flank(m,q,14.6,2,6.6);
    }
  }
}

// Gable front of a transept with its rose window.
function transept(m,s) {
  const p=wall(s*30.15,0,s,0);
  rose(m,p,24.6,5);
  for(let i=0;i<(m.detail?6:3);i++)lancet(m,p,m.detail?(i-2.5)*1.9:(i-1)*3.6,12.4,m.detail?1.4:2.4,5.6,glass);
  if(s<0) {
    // The north entrance: three deep porches under gables.
    for(const [u,w,h] of [[0,8,10.8],[-9.8,6.4,8.6],[9.8,6.4,8.6]]) {
      const c=p(u,0,1.2);
      m.box(c[0],-5,c[2],3.2,h+2.4,w,pale);
      gable(m,p2(c,s,1.6),w,3.2,h-2.6,3.8,slate,pale);
      lancet(m,p2(c,s,1.6),0,0,w*.62,h-2.8,black);
    }
  }
  for(const u of [-6.9,6.9]) {
    const c=p(u,0,.2);
    lathe(m,c[0],c[2],[[-5,1.5],[35,1.5,stone],[35.6,1.75,pale],[36.2,1.2,pale],[42.4,.08,lead]],m.detail?8:4,false);
  }
  if(m.detail) {
    for(const u of [-13.2,13.2]) {
      const c=p(u,0,0);
      m.box(c[0],-5,c[2],1.7,31,1.7,stone);
      pinnacle(m,c[0],26,c[2],1.4,5);
    }
    panel(m,p,0,18.6,12.4,.5,.25,pale);
    panel(m,p,0,31,12.4,.7,.25,pale);
  }
}
const p2=(c,s,d)=>wall(c[0]+s*d,c[2],s,0);

// Apse, ambulatory and the chapels around it.
function eastEnd(m) {
  const n=m.detail?16:8;
  lathe(m,0,-17.2,[[-5,6.7],[32.4,6.7,stone],[43,.1,lead]],n,false);
  lathe(m,0,-17.4,[[-5,13],[22,13,stone],[24.4,6.6,lead]],n,false);
  for(const s of sides)for(const [a,r] of [[1.75,13.4],[2.62,15.2]]) {
    const x=s*r*Math.sin(a), z=-17.4+r*Math.cos(a), k=m.detail?8:6;
    lathe(m,x,z,[[-5,5.3],[14.6,5.3,stone],[15,5.5,pale],[18.4,.3,lead]],k,false);
    for(let i=0;i<k;i++) {
      const b=(i+.5)*tau/k;
      if(Math.cos(b-s*a)>.1)lancet(m,ray(x,z,b,5.3*Math.cos(Math.PI/k)),0,3,m.detail?2:2.6,9,lit(m,i+k));
    }
  }
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n;
    if(Math.cos(a)>.05)continue;
    lancet(m,ray(0,-17.2,a,6.7*Math.cos(Math.PI/n)),0,24.8,m.detail?1.7:3,6.2,lit(m,i));
    if(m.detail&&i%2) {
      const r=ray(0,-17.4,i*tau/n,0);
      m.beam(r(0,22.6,12.6),r(0,30,6.6),.34,pale);
      const b=r(0,0,12.9);
      m.box(b[0],16,b[2],1.3,8.4,1.3,stone);
      pinnacle(m,b[0],24.4,b[2],1.2,4.4);
    }
  }
}

// Henry VII's Lady Chapel: a cage of glass between domed octagonal piers.
function ladyChapel(m) {
  const {box}=m, k=m.detail?8:6;
  box(0,-5,-50.6,12.4,31,31,stone);
  box(0,-5,-34,13,20,10,stone);
  box(0,15,-34,12,3,9.6,lead,6,9.6);
  box(0,-5,-54,20.4,17.6,19.6,stone);
  lathe(m,0,-65.4,[[-5,6.1],[26,6.1,stone],[26.6,.2,lead]],k*2,false);
  lathe(m,0,-64.6,[[-5,9.7],[12.6,9.7,stone],[13,6,lead]],k*2,false);
  gable(m,wall(0,-36),11.4,29.6,26,1.6,lead,stone);
  const pier=(x,z,a)=>{
    lathe(m,x,z,[[-5,1.15],[25.6,1.05,stone],[26,1.3,pale],[27.4,1,pale],[29.4,.5,ash],[30.9,.06,gold]],m.detail?8:4,false);
    if(m.detail)m.beam([x,19.6,z],[x-4.2*Math.sin(a),25,z-4.2*Math.cos(a)],.3,pale);
  };
  for(const s of sides) {
    const p=wall(s*10.2,-54,s,0);
    for(let i=0;i<4;i++) {
      const z=-45.4-i*5.4;
      if(m.detail||i%2===0)pier(s*10.2,z,s*Math.PI/2);
      if(i<3) {
        const u=s*(-(z-2.7)-54);
        panel(m,p,u,1.6,3.3,9.2,.12,lit(m,i+3));
        if(m.detail)for(const k of [-.8,0,.8])panel(m,p,u+k,1.6,.18,9.2,.2,pale);
        if(m.detail)for(const y of [4.6,7.7])panel(m,p,u,y,3.3,.2,.2,pale);
        lancet(m,wall(s*6.2,z-2.7,s,0),0,14.6,3.4,9.6,lit(m,i+5));
      }
    }
  }
  for(let i=0;i<5;i++) {
    const a=Math.PI+(i-2)*.62;
    const bay=ray(0,-64.6,a,9.55);
    panel(m,bay,0,1.6,3,9.2,.12,lit(m,i+2));
    if(m.detail)for(const k of [-.75,0,.75])panel(m,bay,k,1.6,.18,9.2,.2,pale);
    if(m.detail)for(const y of [4.6,7.7])panel(m,bay,0,y,3,.2,.2,pale);
    lancet(m,ray(0,-65.4,a,6),0,14.6,2.4,9.6,lit(m,i+4));
    if(i<4) {
      const b=a+.31;
      pier(9.5*Math.sin(b),-64.6+9.5*Math.cos(b),b);
    }
  }
}

function chapterHouse(m) {
  const x=40.5, z=-21.5, r=9;
  lathe(m,x,z,[[-5,r],[19.4,r,stone],[20.4,r+.3,pale],[21,r-.4,pale],[36.6,.2,slate]],8,false);
  for(let i=0;i<8;i++) {
    lancet(m,ray(x,z,(i+.5)*tau/8,r*Math.cos(Math.PI/8)),0,6,4.4,11.6,lit(m,i+1));
    if(!m.detail)continue;
    const p=ray(x,z,i*tau/8,r)(0,0,.1);
    m.box(p[0],-5,p[2],1.3,26,1.3,stone);
    pinnacle(m,p[0],21,p[2],1.2,3.6);
  }
}

// Hawksmoor's towers of 1745 and the great window between them.
function westFront(m) {
  const {box,detail}=m, front=wall(0,78.6);
  box(0,-5,73.8,11.4,37.6,9.6,stone);
  gable(m,front,11,10,32.6,8.6,lead,stone);
  lancet(m,front,0,11.4,7.6,18.6,glass,.16);
  if(detail) {
    for(const u of [-2.4,2.4])panel(m,front,u,11.4,.24,14,.3,pale);
    for(const y of [15.6,20])panel(m,front,0,y,7.4,.3,.3,pale);
  }
  lancet(m,front,0,0,4.2,7.6,black,.2);
  panel(m,front,0,9.2,9,1,.3,pale);
  // The row of statues over the door.
  if(detail)for(let i=0;i<8;i++) {
    const u=(i-3.5)*1.1;
    panel(m,front,u,7.8,.8,1.5,.34,ash);
    box(u,7.8,79.1,.42,1.3,.4,pale,.2,.2);
  }
  for(const s of sides) {
    const x=s*10.1, z=75.8;
    box(x,-5,z,8.8,66,8.8,stone);
    for(const y of [10,22,32.6,44.6,60])box(x,y,z,9.5,.8,9.5,pale);
    for(const [nx,nz] of [[0,1],[s,0],[-s,0],[0,-1]]) {
      const p=wall(x+nx*4.4,z+nz*4.4,nx,nz), free=nz>0||nx===s;
      if(free) {
        lancet(m,p,0,3,2.6,6,glass);
        lancet(m,p,0,12.6,3,8.4,glass);
        lancet(m,p,0,24,2.6,7.4,glass);
      }
      // The clock is on the north tower and faces west.
      if(nz>0)dial(m,p,40,1.75,s<0?black:pale,s<0?gold:ash,s<0?gold:0);
      if(detail)panel(m,p,0,34.6,5.4,1.2,.2,ash);
      // Blind panelling beside the windows.
      if(detail&&free)for(const [y,h] of [[11.4,9.8],[23.4,8.4],[35.8,8],[45.9,13]])for(const u of sides)panel(m,p,u*2.6,y,.3,h,.16,pale);
      lancet(m,p,0,46.4,3.3,12,black);
      if(detail)for(const y of [49,52,55])panel(m,p,0,y,3.1,.35,.3,ash);
    }
    for(const a of sides)for(const b of sides) {
      const y=s>0&&a>0&&b<0?21:-5;
      box(x+a*4.3,y,z+b*4.3,1.8,61.6-y,1.8,stone,1.3,1.3);
      box(x+a*4.3,61.6,z+b*4.3,1.5,7,1.5,pale,.1,.1);
      if(detail)box(x+a*4.3,61.4,z+b*4.3,1.8,1.1,1.8,pale);
    }
    // Stepped buttresses on the front, a heavy cornice under the belfry.
    for(const a of sides) {
      box(x+a*4.1,-5,z+5,2.1,26,2.2,stone);
      box(x+a*4.1,21,z+5,2.1,2.2,2.2,pale,2.1,.4);
      if(detail)box(x+a*4.1,21,z+4.7,1.9,22.6,1.5,stone);
      if(detail)box(x+a*4.1,43.6,z+4.75,1.9,2,1.3,pale,1.9,.2);
    }
    box(x,43.6,z,10.6,1,10.6,stone);
    if(detail)for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0]]) {
      panel(m,wall(x+a*4.4,z+b*4.4,a,b),0,61,7,1.3,0,pale);
      pinnacle(m,x+a*4.3,61.4,z+b*4.3,1,3.4);
    }
  }
}

// St Margaret's, the parish church on the north side. Its axis is turned by
// five degrees. u runs along the west front, w to the east.
function parishChurch(m) {
  const n=[.097,.995], at=(u,w)=>[-55.15+n[1]*u-n[0]*w,-16.7-n[0]*u-n[1]*w];
  const face=(u,w,a,b)=>wall(...at(u,w),a*n[1]+b*n[0],b*n[1]-a*n[0]);
  const block=(u,w,W,L,h,col,roof)=>prism(m,[[-1,0],[1,0],[1,1],[-1,1]].map(([i,j])=>at(u+i*W/2,w+j*L)),-5,h,col,roof);
  block(0,0,20.6,41,9.6,pale,lead);
  block(0,.2,8.6,42.6,14.6,pale,lead);
  gable(m,face(0,.2,0,1),8.8,42.6,14.6,1.6,lead,pale);
  const k=m.detail?8:4;
  for(const s of sides) {
    const p=face(s*10.3,20.5,s,0), high=face(s*4.3,20.5,s,0);
    for(let i=0;i<k;i++) {
      const u=(i+.5)*40/k-20;
      lancet(m,p,u,2.4,m.detail?2.7:3.4,5.6,lit(m,i*3));
      panel(m,high,u,11,m.detail?2.6:3.4,2.5,.12,lit(m,i*3+1));
      if(m.detail)panel(m,p,u-20/k,-2,.7,12,.35,stone);
    }
    if(m.detail)panel(m,p,0,9.4,40.6,.9,.2,stone);
  }
  lancet(m,face(0,42.8,0,-1),0,3,5,10,lit(m,0));
  if(m.detail)for(const u of [-7.2,7.2])lancet(m,face(u,41,0,-1),0,2.6,3.2,5.6,lit(m,3));
  lancet(m,face(0,0,0,1),0,5,4.2,8,glass,.35);
  // The vestry and the low western porch.
  block(13,29.6,5.6,9.6,4.6,pale,lead);
  block(0,-3.7,8,3.8,3.8,pale,lead);
  lancet(m,face(0,-3.7,0,1),0,0,2.2,3.2,black);
  // The tower stands at the north-west corner.
  const u=-14.2, w=-3.6;
  block(u,w,8,8,28.6,pale,lead);
  for(const [a,b] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const p=face(u+a*4,w+4-b*4,a,b);
    lancet(m,p,0,20.4,3,6.2,black);
    if(m.detail) {
      lancet(m,p,0,11.6,1.8,4.6,glass);
      for(const y of [9.6,18.8,27.6])panel(m,p,0,y,8.2,.6,.16,stone);
    }
  }
  if(m.detail)lancet(m,face(u,w,0,1),0,0,2.4,5,black);
  for(const i of sides)for(const j of sides) {
    const c=at(u+i*3.6,w+4+j*3.6);
    lathe(m,c[0],c[1],[[-5,.95],[28.6,.85,stone],[29.4,.7,pale],[33,.05,pale]],m.detail?6:4,false);
  }
}

export function westminsterAbbey(m) {
  // Light rises along the west front and the north side.
  m.floodlight(0xffe3bd,(code,x,y,z)=>{
    if(code===glass||code===black||code===lead||code===slate)return .03;
    if(z>70)return .66-.002*y;
    return x<-12||Math.abs(z)>40?.5-.006*y:.24;
  });
  body(m);
  for(const s of sides)transept(m,s);
  eastEnd(m);
  ladyChapel(m);
  chapterHouse(m);
  westFront(m);
  parishChurch(m);
}
