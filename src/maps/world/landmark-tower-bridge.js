// Tower Bridge with its closed bascules, suspended side spans and approaches.
// The road runs along Z, north is -Z, and height zero is the river.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const stone=0xc6beae, pale=0xded8c9, dim=0xa39a8a, wet=0x7d776a;
const slate=0x7b847f, gold=0xe2b03c, glass=0x3a434c, dark=0x25282b;
const blue=0x5aa9c9, navy=0x2f669f, white=0xe9eeee, asphalt=0x55585b, paving=0x9b9890;

// Measured centres of the two towers, the two shore towers and road levels.
const towers=[-37.9,44.6], shores=[-134.8,142.3], centre=3.35;
const roads=[[-181,4.7],[-139,8.5],[-49,9],[centre,9.6],[56,9],[146,8.5],[192.4,5.5]];

export function road(z) {
  let i=1;
  while(i<roads.length-1&&z>roads[i][0])i++;
  const [a,p]=roads[i-1],[b,q]=roads[i];
  return p+(q-p)*(z-a)/(b-a);
}

const lamp=(m,i)=>m.night?i%3?glow(0xffd596):dark:glass;

// Open round-headed carriageway through a block of masonry.
function gateway(m,z,d,half,side,spring,crown,top) {
  const {face,box}=m, w=side-half, n=m.detail?8:4;
  for(const s of sides)box(s*(half+w/2),-3,z,w,top+3,d,stone);
  const point=i=>{const a=Math.PI*i/n;return [half*Math.cos(a),spring+(crown-spring)*Math.sin(a)];};
  for(let i=0;i<n;i++) {
    const [x,y]=point(i),[u,v]=point(i+1);
    for(const s of sides) {
      const at=(x,y,k=0)=>[x*s,y,z+s*(d/2+k)];
      face(stone,at(x,y),at(x,top),at(u,top),at(u,v));
      if(m.detail) {
        const f=1+.8/half;
        face(pale,at(x,y,.18),at(x*f,spring+(y-spring)*f,.18),at(u*f,spring+(v-spring)*f,.18),at(u,v,.18));
      }
    }
    face(dim,[x,y,z+d/2],[u,v,z+d/2],[u,v,z-d/2],[x,y,z-d/2]);
  }
}

function windowGroup(m,p,y,h,columns,w=1.15) {
  columns.forEach((u,i)=>{
    if(m.detail)panel(m,p,u,y-.3,w+.6,h+.6,.1,pale);
    panel(m,p,u,y,w,h,.2,lamp(m,Math.round(y+u*3+p(0,0)[2])));
    if(m.detail)panel(m,p,u,y+h*.55,w,.22,.28,pale);
  });
}

function mainTower(m,z) {
  const {box,face,detail}=m, hx=8.6, hz=4.3, H=50.8;
  gateway(m,z,hz*2,4.8,hx,12.6,17.2,18.4);
  box(0,18.4,z,hx*2,H-18.4,hz*2,stone);
  for(const y of detail?[18,28.4,38.4,48.2]:[18,38.4])box(0,y,z,hx*2+.7,.7,hz*2+.7,pale);
  // Steep slate roof, gilded cresting and crowned finial.
  box(0,H,z,hx*2-.8,15.5,hz*2-.8,slate,4.6,2.2);
  box(0,66.3,z,5,.7,2.6,gold);
  if(detail) {
    for(const s of sides)for(const t of sides)box(s*1.9,67,z+t*.8,.45,1.9,.45,gold,.08,.08);
    lathe(m,0,z,[[67,.9,gold],[68.2,1,gold],[69,.4,gold],[71.8,.06,gold]],6,false);
  } else box(0,67,z,1.6,4.8,1.6,gold,.1,.1);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2, nx=Math.round(Math.sin(a)), nz=Math.round(Math.cos(a));
    const wide=nz!==0, p=wall(nx*hx,z+nz*hz,nx,nz), span=wide?6.6:4.4;
    const columns=wide?[-3.9,-.85,.85,3.9]:[-.85,.85];
    for(const [y,h] of [[21,3.6],[31,4],[41.2,4.2]])windowGroup(m,p,y,h,detail?columns:wide?[-3.9,0,3.9]:[0],detail?1.2:1.7);
    if(!wide)windowGroup(m,p,11.6,3.4,[0],1.5);
    // Gabled dormer standing on the parapet.
    const q=(u,y,d=0)=>p(u,y,d+.25), r=span/2, back=-(wide?2.1:3.4);
    face(stone,q(-r,H-3),q(r,H-3),q(r,H+4.6),q(-r,H+4.6));
    face(stone,q(-r,H+4.6),q(r,H+4.6),q(0,H+10.2));
    for(const s of sides) {
      const turn=list=>s>0?list:list.reverse();
      face(stone,...turn([q(s*r,H),q(s*r,H,back),q(s*r,H+4.6,back),q(s*r,H+4.6)]));
      face(slate,...turn([q(s*r,H+4.6),q(s*r,H+4.6,back),q(0,H+10.2,back),q(0,H+10.2)]));
    }
    windowGroup(m,q,H-.2,4.2,detail?[-.85,.85]:[0],detail?1.1:2);
    if(!detail)continue;
    panel(m,q,0,H+5.8,1,1.7,.1,dark);
    for(const s of sides)m.beam(q(s*r,H+4.6,.05),q(0,H+10.2,.05),.2,pale);
    // Battlements between dormer and corner turret.
    for(const s of sides)for(let i=0;i<(wide?2:1);i++)panel(m,p,s*(r+.75+i*1.5),H,.8,1.2,.05,pale);
    // Carved balcony below the upper windows.
    if(wide) {
      box(...p(0,27.2,.7),7,1.2,1.5,pale);
      panel(m,p,0,19.2,9.2,1.1,.42,dim);
    }
  }
  for(const s of sides)for(const t of sides) {
    const x=s*8.45, v=z+t*3.75;
    if(!detail){lathe(m,x,v,[[6,1.75],[53.4,1.75,stone],[64,.1,pale]],5,false);continue;}
    const rings=[[7,2,dim],[9.4,1.75,pale]];
    for(const y of [18,28.4,38.4,48.2])rings.push([y,1.72,stone],[y+.1,2,pale],[y+.7,1.72,pale]);
    rings.push([52.4,1.75,stone],[52.6,2.1,pale],[53.4,1.8,pale],[56.5,1.23,stone],[56.6,1.36,pale],[56.9,1.17,pale],[59.6,.68,stone],[59.7,.8,pale],[60,.6,pale],[62.6,.2,stone],[62.9,.45,pale],[64.4,.06,pale]);
    lathe(m,x,v,rings,8,false);
  }
}

function pier(m,z) {
  const half=[[28.5,0],[26.3,4.2],[23.3,8],[18.6,10.4]];
  const plan=m.detail?[...half,...half.toReversed().map(([x,v])=>[-x,v]),...half.slice(1).map(([x,v])=>[-x,-v]),...half.slice(1).toReversed().map(([x,v])=>[x,-v])]
    :[[28.5,0],[19,10.4],[-19,10.4],[-28.5,0],[-19,-10.4],[19,-10.4]];
  const at=k=>plan.map(([x,v])=>[x*k,z+v*k]);
  prism(m,at(1.03),-4,1.6,wet);
  prism(m,at(1),1.6,8,stone,paving);
  if(!m.detail)return;
  prism(m,at(1.02),7.2,8.2,pale,paving);
  for(const s of sides) {
    // Control cabins and the old engine-house lodges.
    m.box(s*17,8,z,6.4,3.6,6.2,stone);
    m.box(s*17,11.6,z,7,1.7,6.8,slate,4.4,3);
    for(const t of sides)panel(m,wall(s*17,z+t*3.1,0,t),0,9,4.4,1.6,.1,lamp(m,s+4));
    for(const t of sides)m.beam([s*12,9.1,z+t*9.7],[s*21,9.1,z+t*8.4],.14,blue);
  }
}

// Side spans and approaches as a continuous carriageway.
function deck(m) {
  const {face,beam,detail}=m;
  const cuts=detail?[-181,-168,-154,-139,-131,-109,-87,-65,-49]:[-181,-139,-49];
  const south=detail?[56,75,94,113,131,146,161,177,192.4]:[56,146,192.4];
  for(const list of [cuts,south,detail?[-49,-27,-12,centre,18,34,56]:[-49,centre,56]])for(let i=1;i<list.length;i++) {
    const a=list[i-1], b=list[i], shore=b<=-139||a>=146, w=shore?8.7:9.9;
    const at=(x,z,h=0)=>[x,road(z)+h,z];
    face(asphalt,at(-5.4,b),at(5.4,b),at(5.4,a),at(-5.4,a));
    for(const s of sides) {
      const strip=(u,v,h,col)=>s>0?face(col,at(u,b,h),at(v,b,h),at(v,a,h),at(u,a,h)):face(col,at(-v,b,h),at(-u,b,h),at(-u,a,h),at(-v,a,h));
      strip(5.4,w,.2,paving);
      // Fascia, with a parapet of pale panels in a blue frame.
      const p=(z,h)=>[s*w,road(z)+h,z], side=(lo,hi,col,k=0)=>{
        const q=[p(b,lo),p(a,lo),p(a,hi),p(b,hi)].map(([x,y,z])=>[x+s*k,y,z]);
        face(col,...(s>0?q:q.reverse()));
      };
      side(shore?-9:-1.7,shore?-.1:.1,shore?stone:navy);
      side(.1,1.35,shore?pale:navy);
      const inner=[p(b,.1),p(a,.1),p(a,1.35),p(b,1.35)];
      face(shore?pale:navy,...(s>0?inner.reverse():inner).map(([x,y,z])=>[x-s*.15,y,z]));
      if(!detail)continue;
      if(!shore)side(.35,1.05,white,.06);
      beam([s*w,road(a)+1.42,a],[s*w,road(b)+1.42,b],.13,shore?pale:blue);
      const post=s*(w-.25), y=road(a)+.2;
      beam([post,y,a],[post,y+5.4,a],.1,navy);
      m.box(post,y+5.3,a,.7,.85,.7,m.night?glow(0xffe0a6):white,.3,.3);
    }
    if(!shore)face(dark,at(-w,a,-1.7),at(w,a,-1.7),at(w,b,-1.7),at(-w,b,-1.7));
    if(detail)for(let z=a+2;z<b-3;z+=6)face(white,at(-.09,z+3,.04),at(.09,z+3,.04),at(.09,z,.04),at(-.09,z,.04));
  }
}

// Each bascule leaf is a shallow arch of steel girders.
function bascules(m) {
  const {beam,face,detail}=m, n=detail?6:2;
  for(const s of sides) {
    const root=s<0?-27.4:34, at=t=>root+(centre-root)*t;
    const low=t=>8.1-4.6*(1-t)**1.8;
    for(const x of detail?[-9.5,-3.2,3.2,9.5]:[-9.5,9.5])for(let i=0;i<n;i++) {
      const a=i/n, b=(i+1)/n, outer=Math.abs(x)>9, col=outer?blue:navy;
      const A=[x,low(a),at(a)], B=[x,low(b),at(b)], C=[x,8.4,at(a)], D=[x,8.4,at(b)];
      beam(A,B,.32,col);
      if(!outer||!detail){if(!outer)continue;face(blue,A,B,D,C);continue;}
      beam(A,C,.2,blue);
      beam(i%2?A:C,i%2?D:B,.17,white);
      beam(i%2?C:A,i%2?B:D,.17,white);
    }
  }
}

function walkways(m) {
  const {box,beam,detail}=m, a=-33.5, b=40.2, n=detail?14:4, step=(b-a)/n;
  for(const s of sides) {
    const x=s*7.1, w=4.1;
    box(x,42,(a+b)/2,w,.8,b-a,blue);
    m.face(dim,[x-w/2,41.95,a],[x+w/2,41.95,a],[x+w/2,41.95,b],[x-w/2,41.95,b]);
    box(x,46.1,(a+b)/2,w+.4,.75,b-a,white,w-1.2,b-a);
    for(const t of sides) {
      const u=x+t*w/2;
      const p=wall(u,(a+b)/2,t,0);
      panel(m,p,0,42.8,b-a,3.3,-.25,m.night?glow(0xbfd9e6):0x748994);
      if(!detail){panel(m,p,0,44.2,b-a,.5,.05,white);continue;}
      for(let i=0;i<n;i++) {
        const z=a+i*step;
        beam([u,42.8,z],[u,46.1,z+step],.13,white);
        beam([u,46.1,z],[u,42.8,z+step],.13,white);
        if(i)beam([u,42.8,z],[u,46.1,z],.17,blue);
      }
      // Arms of the City at midspan.
      if(t===s) {
        panel(m,p,0,42.6,3.2,4.6,.3,white);
        panel(m,p,0,43.2,2.2,3,.4,gold);
        panel(m,p,0,43.7,1.2,1.7,.5,0xb8453e);
        for(const k of sides)panel(m,p,k*18.4,42.6,1.6,4.2,.3,white);
      }
    }
    // Curved brackets where the walkways meet the masonry.
    if(detail)for(const [z,k] of [[a,1],[b,-1]])for(const t of sides)beam([x+t*1.7,37.5,z],[x+t*1.7,42,z+k*4],.3,blue);
  }
}

// Stiffened suspension chains: a long crescent from the tower to the low pin,
// and a short one which rises to the shore tower.
function chains(m) {
  const {beam,detail}=m;
  for(const s of sides) {
    const top=s<0?-42.4:49.1, shore=s<0?-131.2:138.7, L=shore-top, pin=top+L*.659;
    const lerp=(a,b,t)=>a+(b-a)*t;
    for(const x of [-9.3,9.3]) {
      const truss=(za,ya,zb,yb,upper,lower,n)=>{
        const at=(t,sag)=>[x,lerp(ya,yb,t)-4*sag*t*(1-t),lerp(za,zb,t)];
        for(let i=0;i<n;i++) {
          const a=i/n, b=(i+1)/n, A=at(a,upper), B=at(b,upper), C=at(a,lower), D=at(b,lower);
          beam(A,B,.36,blue);
          beam(C,D,.36,blue);
          if(i) {
            if(detail)beam(A,C,.16,white);
            beam(C,[x,road(C[2])+.6,C[2]],.12,white);
          }
          if(!detail)continue;
          beam(A,D,.14,white);
          beam(C,B,.14,white);
        }
      };
      truss(top,41,pin,12.2,3.2,8.2,detail?10:4);
      truss(pin,12.2,shore,21,.5,3.4,detail?5:2);
      // Land ties descend to their anchorage beneath the approach.
      const outer=shore+s*6.8;
      for(const h of detail?[0,-1.6]:[0])beam([x,21+h,outer],[x*.87,road(outer+s*26)+.4,outer+s*(26+h)],.36,blue);
      if(!detail)continue;
      const p=wall(x,pin,Math.sign(x),0);
      for(const [r,d,col] of [[1.35,.45,white],[.8,.55,0xc0392f]]) {
        const rim=i=>p(r*Math.cos(tau*i/8),12.2+r*Math.sin(tau*i/8),d);
        for(let i=0;i<8;i++)m.face(col,p(0,12.2,d),rim(i),rim(i+1));
      }
      m.box(x,road(pin)-.4,pin,1.1,2.6,2.8,white);
    }
  }
}

function shoreTower(m,z) {
  const {box,detail}=m, hx=10.6, hz=3.4;
  gateway(m,z,hz*2,5.8,hx,12.4,17.8,22.2);
  box(0,22.2,z,hx*2+.7,.8,hz*2+.7,pale);
  box(0,23,z,hx*2-3,6.6,hz*2-1,slate,10,.7);
  for(const s of sides) {
    for(const t of sides) {
      box(s*(hx-1.3),17.6,z+t*(hz-1),3.4,7.2,2.9,stone);
      if(detail)for(const u of sides)box(s*(hx-1.3)+u*1.15,24.8,z+t*(hz-1),.8,.9,2.9,pale);
    }
    // Central carved panel with its small gable, facing the road.
    const p=wall(0,z+s*hz,0,s);
    panel(m,p,0,22,3.6,4.4,.3,pale);
    m.face(pale,p(-1.8,26.4,.3),p(1.8,26.4,.3),p(0,28.4,.3));
    if(!detail)continue;
    panel(m,p,0,22.8,1.8,2.4,.42,dim);
    for(let i=0;i<4;i++)for(const u of sides)panel(m,p,u*(3+i*1.35),23,.75,.95,.3,pale);
    const q=wall(s*hx,z,s,0);
    windowGroup(m,q,12.6,2.4,[-1,1],.9);
    windowGroup(m,q,18.4,2.2,[-1,1],.9);
    lathe(m,s*4.9,z,[[29.4,.3,dark],[31.4,.14,dark],[31.6,.4,dark],[33.4,.04,dark]],5,false);
  }
}

export function towerBridge(m) {
  // The masonry is washed from the piers, the steel from the deck.
  m.floodlight(0xfff0d6,(code,x,y,z)=>{
    if(code===glass||code===dark||code===asphalt||code===wet)return .02;
    if(code===slate)return .16;
    if(code===blue||code===white||code===navy)return .6;
    if(code===gold)return .8;
    return Math.abs(z)<60?.72-.004*Math.max(0,y):.42;
  });
  for(const z of towers){pier(m,z);mainTower(m,z);}
  for(const z of shores)shoreTower(m,z);
  deck(m);
  bascules(m);
  walkways(m);
  chains(m);
}
