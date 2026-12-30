// Anıtkabir. X follows the Road of Lions towards the flag, Z runs from
// the Şeref Holü down the steps to the opposite side of the square.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';

const pale=0xede0c8, buff=0xd6b47b, stone=0xe0c797, shade=0x977b56;
const marble=0xf1eddd, bronze=0x5a4432, lead=0x848781, floor=0xbdb2a1;
const dark=0x332b26, trim=0xab895c, seam=0xb9a47f;
const courses=[0xdbba88,0xd7b27b,0xe4c999,0xdabb88,0xdcbc82,0xe1c493,0xd7b984];
const court=2.34, terrace=court+7.14, lintel=terrace+14.4, roof=terrace+17;
const light=m=>m.night?glow(0xffdf95):pale;

function colonnade(m) {
  const {box,face,detail,rect,night}=m;
  const pier=(x,z,w,d,index)=>{
    if(!detail) {
      m.skin(rect(x,terrace,z,w,d),rect(x,lintel,z,w,d),night?glow(0xb58951):buff,false);
      return;
    }
    const n=5;
    let a=rect(x,terrace,z,w,d);
    for(let j=1;j<=n;j++) {
      const b=rect(x,terrace+14.4*j/n,z,w,d);
      for(let k=0;k<4;k++) {
        const c=courses[(index+3*j+k)%courses.length];
        const lamp=night?glow([0xe9af59,0xc59152,0xac7a41,0x866334,0x5a4121][j-1]):c;
        const l=(k+1)%4;
        // The faces turned into the colonnade see considerably less sky.
        const outer=k===0?z>26:k===1?x>20:k===2?z<-26:x<-20;
        face(outer?lamp:[0x8d6a49,0x765638,0x644830,0x563d2c,0x483529][j-1],a[k],a[l],b[l],b[k]);
      }
      a=b;
    }
  };
  for(const s of sides) {
    for(let i=0;i<8;i++)pier((i-3.5)*4.884,28.88*s,1.67,4.24,i);
    for(let i=0;i<14;i++)pier(23.15*s,(i-6.5)*3.746,4.62,1.61,i);
    for(const t of sides)pier(23.15*s,28.74*t,4.62,4.52,2);
  }
  box(0,lintel,0,51.06,1.34,62.12,stone);
  face(shade,...rect(0,lintel,0,51.06,62.12).reverse());
  box(0,lintel+1.34,0,51.36,.77,62.45,buff);
  box(0,roof-.49,0,51.94,.49,62.92,pale);
  box(0,roof,0,51.29,.11,62.45,lead);
  if(!detail)return;
  for(const s of sides)for(const end of [true,false]) {
    const p=end?wall(0,31.225*s,0,s):wall(25.68*s,0,s,0);
    const w=end?51.36:62.45;
    panel(m,p,0,lintel+1.37,w,.056,.027,trim);
    panel(m,p,0,lintel+2.04,w,.07,.027,shade);
    const n=end?82:98;
    for(let j=0;j<n;j++) {
      const u=(j+.5)*w/n-w/2;
      const a=p(u-.236,lintel+2.03,.034),b=p(u+.236,lintel+2.03,.034);
      const c=p(u,lintel+1.5,.034),d=p(u,lintel+1.96,.14);
      face(trim,c,a,d);
      face(pale,b,c,d);
    }
  }
  // Seams in the shallow lead roof are visible on approach from above.
  for(let i=-13;i<=13;i++)face(0x6f726e,...rect(i*1.82,roof+.137,0,.078,62.44));
  for(const s of sides)box(s*25.58,roof,0,.24,.22,62.31,pale);
}

function honourHall(m) {
  const {box,face,detail,night}=m;
  const pane=night?glow(0xffc76a):0x667786;
  const h=lintel-terrace+.03;
  for(const s of sides) {
    box(s*15.81,terrace,-2.13,3.58,h,36.84,shade);
    box(s*12.12,terrace,18.61,11.23,h,4.81,0x57412e);
    box(s*3.03,terrace,18.61,1.54,h,4.81,0x795837);
    box(s*11.12,terrace,-22.02,12.94,h,3.62,trim);
    if(!detail)continue;
    // The two monumental gilt inscriptions read as recessed rows at scale.
    const p=wall(s*12.15,21.015);
    panel(m,p,0,terrace+2.32,9.21,10.79,.04,0x674d33);
    for(let j=0;j<25;j++) {
      const w=8.3-.62*((7*j+(s+1)*3)%5);
      panel(m,p,0,terrace+2.97+j*.38,w,.106,.073,night?glow(0xc49b55):0xd0a862);
    }
    const q=wall(s*17.6,-2.13,s,0);
    for(let j=-3;j<=3;j++) {
      panel(m,q,j*4.74,terrace+2.81,2.11,8.92,.046,bronze);
      panel(m,q,j*4.74,terrace+3,1.76,8.53,.061,dark);
    }
  }
  const p=wall(0,-22);
  panel(m,p,0,terrace,9.46,h,0,pane);
  box(0,terrace+12.71,18.1,13.22,h-12.71,5.69,shade);
  if(!detail)return;
  for(const s of sides) {
    const q=wall(0,-22,0,s);
    for(let i=-6;i<=6;i++)panel(m,q,i*.7,terrace,.076,h,.04,bronze);
    for(let i=1;i<=17;i++)panel(m,q,0,terrace+i*.798,9.46,.076,.069,bronze);
  }
  for(const s of sides) {
    box(s*5.02,terrace,18.69,3.11,10.91,.63,bronze);
    box(s*2.28,terrace,17.81,.22,10.41,3.13,bronze);
    for(let i=0;i<6;i++) {
      const z=7.22-i*4.66;
      m.tower(s*13.54,terrace+2.29,z,.18,3.61,.28,bronze,6);
      m.tower(s*13.54,terrace+5.9,z,.14,.67,.59,light(m),6);
    }
  }
  box(0,terrace,-15.1,10.21,1.36,7.41,marble,8.32,5.81);
  box(0,terrace+1.36,-15.1,4.41,1.64,2.1,0x834c37);
  face(0x645543,...m.rect(0,terrace+.026,-1.16,27.9,37.86));
}

// Vertical risers and individual treads instead of coplanar overlapping boxes.
function steps(m,p,y,rise,run,w,n,baseWidth=w) {
  const half=t=>(w+(baseWidth-w)*Math.max(0,1-t*2))/2;
  for(let i=0;i<n;i++) {
    const a=i/n,b=(i+1)/n,h=y+rise*b,z=-a*run;
    const r=half(a),R=half(b);
    m.face(i%2?pale:floor,p(-r,y+rise*a,z),p(r,y+rise*a,z),p(r,h,z),p(-r,h,z));
    m.face(marble,p(-r,h,z),p(r,h,z),p(R,h,-run*b),p(-R,h,-run*b));
    if(m.detail)for(const s of sides)
      m.face(seam,p(s*r,h,z),p(s*R,h,-run*b),p(s*R,y-3,-run*b),p(s*r,y-3,z));
  }
}

function approach(m) {
  const {detail,box,tower,night,face}=m;
  box(0,-10,4.98,52,terrace+9.56,72,buff);
  box(0,terrace-.44,4.98,52.14,.44,72.06,pale);
  steps(m,wall(0,65.11),court,7.14,24.13,33.51,detail?42:7,55.78);
  box(0,terrace-1.94,46.21,7.21,1.77,2.61,marble);
  box(0,terrace-.17,46.21,7.54,.18,2.77,pale);
  if(detail) {
    const p=wall(0,47.515);
    for(let i=-8;i<=8;i++) {
      const x=i*.39,y=terrace-.61;
      for(let j=0;j<6;j++) {
        const v=(k,r)=>p(x+Math.cos(k*tau/6)*r,y+Math.sin(k*tau/6)*r,.038);
        face(seam,v(j,.136),v(j,.18),v(j+1,.18),v(j+1,.136));
      }
    }
  }
  for(const s of sides) {
    box(34*s,-10,37.46,16.1,terrace+10,13.02,buff);
    box(27.56*s,-10,48.67,21.16,terrace+10,9.42,stone);
    box(29.54*s,terrace,48.67,25.23,.19,9.57,pale);
    for(let j=0;j<3;j++) {
      const x=s*(21.11+j*7.32);
      if(!detail)continue;
      tower(x,terrace+.12,52.2,.29,.71,.23,bronze,5);
      tower(x,terrace+.83,52.2,.36,.53,.99,night?glow(0xffb32c):dark,8);
    }
    if(!detail)continue;
    // Low relief groups on the two blocks flanking the speaker's stair.
    const p=wall(s*30.15,53.38);
    for(let j=-5;j<=5;j++) {
      const u=j*1.91,y=court+1.29+(j+6)%3*.34;
      const head=y+2.6+.51*Math.cos(j);
      const col=j%2?buff:trim;
      face(col,p(u-.79,y,.05),p(u+.55,y,.05),p(u+.43,head,.189),p(u-.43,head,.189));
      face(pale,p(u-.43,head,.19),p(u+.43,head,.19),p(u+.25,head+.75,.21),p(u-.29,head+.83,.21));
      m.beam(p(u+.31,head-.17,.23),p(u+1.14,head-.3+.64*Math.sin(j),.22),.136,stone);
      m.beam(p(u-.31,y,.16),p(u-.59,y-.82,.13),.19,buff);
    }
  }
}

function pavilion(m,x,z,w,d,dir) {
  const {detail,box,face,tower}=m;
  const y=court+.51;
  box(x,-7,z,w,y+7,d,shade);
  box(x,y,z,w,8.85,d,buff);
  box(x,y+8.85,z,w+.23,.4,d+.23,pale);
  box(x,y+9.25,z,w+.19,1.33,d+.19,lead,.52,.51);
  if(!detail)return;
  tower(x,y+10.58,z,.14,1.1,.06,bronze,5);
  const p=wall(x+w*.5*dir,z,dir,0);
  panel(m,p,0,y,3.53,6.44,.043,pale);
  panel(m,p,0,y,2.62,6.18,.075,dark);
  panel(m,p,0,y+.08,2.14,5.71,.116,bronze);
  face(pale,p(-2.1,y+6.43,.08),p(2.1,y+6.43,.08),p(0,y+6.91,.08));
  for(const s of sides) {
    box(x+s*w*.43,y+7.58,z,.54,.32,d+1.32,pale);
    const q=wall(x,z+s*d/2,0,s);
    panel(m,q,0,y+1,3.21,5.51,.035,pale);
    panel(m,q,0,y+1,2.61,5.38,.064,shade);
    panel(m,q,0,y+1,1.97,5.04,.09,dark);
  }
}

function plaza(m) {
  const {box,detail,face,rect,night}=m;
  const carpet=0xa6886e, w=84.25;
  // OSM's open steps cut the front edge of this 129 m envelope. No urban
  // street crosses the paving. The paths enter on both sides at Z ~115 m.
  box(0,-9,110.9,w,court+9,129,floor);
  if(detail) {
    // 15 x 25 cells. Omit two at the flag entrance. Etch the borders
    // independently, so a continuous frame costs only one quad per line.
    for(let i=0;i<25;i++)for(let j=-7;j<=7;j++) {
      if(j===7&&(i===12||i===13))continue;
      const x=j*5.11,z=55.93+i*4.72;
      const c=(i+j)%2?0xc6bdae:0xcac0b2;
      face(c,[x-2.1,court+.047,z],[x,court+.047,z+1.94],[x+2.1,court+.047,z],[x,court+.047,z-1.94]);
    }
    for(let i=-7.5;i<=7.5;i++)face(carpet,...rect(i*5.11,court+.027,112.57,.138,118));
    for(let i=0;i<=25;i++)face(carpet,...rect(0,court+.028,53.57+i*4.72,76.65,.14));
  }
  const deck=court+.51;
  const col=night?glow(0xc9924e):buff;
  for(const s of sides) {
    for(let j=0;j<3;j++)box(s*(40.06+j*.49),court,114.55,.49,.17*(j+1),121.77,pale);
    for(const z of [71.95,158.05]) {
      box(s*48,-8,z,13.34,deck+8,46.31,shade);
      box(s*48,deck,z,13.34,6.28,30.83,stone);
      box(s*48,deck+6.28,z,13.66,1.14,31.09,lead,6.81,31.09);
      box(s*41.53,deck+5.98,z,3.56,1.31,31.73,buff);
      for(let j=-4;j<=4;j++) {
        const u=z+3.11*j;
        box(s*40.61,deck,u,1.29,6.21,.95,col);
        if(detail)panel(m,wall(s*41.33,u,-s,0),0,deck+.89,1.61,3.95,.074,dark);
      }
    }
    for(const z of [49.87,94,135.35,181.33])pavilion(m,48.19*s,z,13.43,12.63,-s);
  }
  const z=181.46;
  box(0,-9,z,82.96,deck+9,12.17,shade);
  box(0,deck+6.67,z,83.06,1,12.24,pale);
  for(let i=-12;i<=12;i++) {
    const x=i*3.24;
    box(x,deck,z,1.13,6.67,detail?3.86:7.22,col);
    if(detail)box(x,deck,176.21,1.13,6.67,1.43,stone);
  }
  for(let j=0;j<3;j++)box(0,court,174.03+j*.55,82.95,.17*(j+1),.55,pale);
  box(0,deck,171.23,13.39,1.29,6.84,pale,11.42,5.36);
  box(0,deck+1.29,171.23,4.25,1.22,2.23,0x885850);
}

function flag(m) {
  const {tower,box,face,detail}=m;
  const x=45.1,z=115,y=court+.51;
  steps(m,wall(55.42,z,1,0),y-4.38,4.38,14.17,28.12,detail?28:4);
  box(x,-7,z,3.28,y+8.54,4.47,stone,3.09,4.19);
  tower(x,y+1.54,z,.34,31.99,.089,bronze,detail?8:5);
  const p=(u,v,offset=0)=>[x+u,y+30.52+v,z+offset];
  const mark=m.night?glow(0xfffded):0xfffded;
  face(m.night?glow(0xdf1c30):0xe30a17,p(0,-2.84),p(8.52,-2.84),p(8.52,2.84),p(0,2.84));
  // Two intersecting circular arcs leave a genuine crescent, visible from
  // either side without transparency or a second material.
  const n=detail?22:9;
  const outer=1.42,inner=1.136,gap=.71;
  const cut=(outer*outer-inner*inner+gap*gap)/(2*gap);
  const a=Math.acos(cut/outer),b=Math.acos((cut-gap)/inner);
  for(const s of sides) {
    const pt=(u,v)=>p(u,v,s*.026);
    const arc=(i,r,angle,cx)=>{
      const t=angle+i*(tau-2*angle)/n;
      return pt(cx+r*Math.cos(t),r*Math.sin(t));
    };
    const A=i=>arc(i,outer,a,2.84),B=i=>arc(i,inner,b,2.84+gap);
    for(let i=0;i<n;i++) {
      if(i===0)face(mark,A(0),A(1),B(1));
      else if(i===n-1)face(mark,A(i),A(n),B(i));
      else face(mark,A(i),A(i+1),B(i+1),B(i));
    }
    const star=i=>{
      const r=i%2?.271:.71;
      return pt(4.94-r*Math.cos(i*tau/10),r*Math.sin(i*tau/10));
    };
    for(let i=0;i<10;i++)face(mark,pt(4.94,0),star(i),star(i+1));
  }
}

function lion(m,x,z,s) {
  const {box,face}=m, y=court+1.08;
  const at=(u,h,d)=>[x+s*u,y+h,z+d];
  box(x,y-.57,z,3.14,.57,1.53,buff);
  const profile=[[-1.36,.58,.36],[-.88,.96,.59],[.21,1.05,.56],[.66,1.36,.52],[1.02,1.41,.47],[1.36,1.19,.39]];
  const section=([u,h,r])=>{
    const b=u>1?.64:0;
    const row=[at(u,b,-r*.71),at(u,b,r*.71),at(u,h-.21,r),at(u,h,r*.54),at(u,h,-r*.54),at(u,h-.21,-r)];
    return s<0?row:row.reverse();
  };
  let prev=section(profile[0]);
  face(stone,prev[0],prev[1],prev[2],prev[3]);
  face(stone,prev[0],prev[3],prev[4],prev[5]);
  for(let j=1;j<profile.length;j++) {
    const row=section(profile[j]);
    m.skin(prev,row,j>=3?pale:stone,j===profile.length-1);
    prev=row;
  }
  for(const t of sides) {
    box(x+.99*s,y,z+.26*t,1.12,.36,.41,pale,.87,.36);
    m.tower(x+.87*s,y+1.31,z+.296*t,.113,.187,.062,pale,4);
    for(let i=0;i<3;i++) {
      const h=.6+.139*i;
      face(shade,at(.51,h,t*.552),at(.92,h,t*.491),at(.71,h-.09,t*.536));
    }
    const u=1.37;
    face(shade,at(u,.98,t*.18),at(u,1.06,t*.31),at(u,1.03,t*.107));
  }
  box(x+1.39*s,y+.73,z,.18,.21,.33,stone,.13,.26);
}

function road(m) {
  const {box,detail}=m;
  const base=court+.51;
  box(-183.41,-7,117.25,262.2,base+7,12.8,floor);
  box(-47,-6,117.25,11.4,base+6,13.05,pale);
  box(-307.71,-7,117.24,14.06,base+7,27.41,buff);
  steps(m,wall(-330.17,117.24,-1,0),base-4.74,4.74,15.47,50.93,detail?26:5);
  for(const s of sides) {
    pavilion(m,-307.73,117.24+s*19.95,14,12.72,-1);
    box(-177.93,-5,117.25+6.53*s,245.54,base+5.25,.33,pale);
    box(-177.93,-6,117.25+7.55*s,245.54,base+6,1.8,shade);
    m.face(0x526342,...m.rect(-177.93,base+.024,117.25+7.55*s,245.54,1.72));
    if(!detail)continue;
    for(let i=0;i<6;i++)for(const t of sides)
      lion(m,-81.4-37.97*i+1.64*t,117.25+s*7.54,t);
  }
}

export function anitkabir(m) {
  plaza(m);
  approach(m);
  honourHall(m);
  colonnade(m);
  flag(m);
  road(m);
}
