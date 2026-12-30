// Catedral Metropolitana de São Paulo. +Z faces Praça da Sé. The granite
// towers change from square to octagonal below the tall copper spires.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lancet, rose } from './landmark-gothic.js';

const granite=0xcbbbaa, ash=0xa99b91, pale=0xe4d9c8, line=0x796c63;
const copper=0x93beb6, bright=0xb5d3c7, rib=0x456864, slate=0x536c70;
const window=0x2a303c, bronze=0x514943;
const crossing=-1.6;

function cross(m,x,y,z,h) {
  const width=h*.24, tone=m.night?glow(0xe0bb6e):bronze;
  m.tower(x,y,z,.19,h,.1,tone,5);
  m.beam([x-width,y+h*.62,z],[x+width,y+h*.62,z],.16,tone);
  if(m.detail) {
    m.tower(x,y+.16,z,.37,.62,.2,tone,6);
  }
}

// One pointed gable over each facet, with an oculus below the crockets.
// The spire ribs run all the way from the valleys to the cap.
function bellTower(m,x) {
  const {box,face,beam,tower,night,detail}=m,z=46.25;
  const pane=night?glow(0xe5a858):window;
  box(x,-12,z,12,43.3,12,granite);
  for(const y of [16,31.1])box(x,y,z,12.76,.82,12.76,y>30?pale:ash);
  for(let i=0;i<4;i++) {
    const angle=i*tau/4, nx=Math.sin(angle), nz=Math.cos(angle);
    const p=wall(x+6*nx,z+6*nz,nx,nz);
    if(!detail) {
      for(const [y,w,h] of [[5.45,3.13,9.05],[17,4.4,12.82]])
        lancet(m,p,0,y,w,h,pane,undefined,0,1);
      panel(m,p,0,17,.3,9.58,.14,granite);
      const [u,,v]=p(5.17,0,-.83);
      tower(u,31.8,v,1.39,9.55,.09,line,4);
      continue;
    }
    lancet(m,p,0,5.45,3.13,9.05,pane,pale,.34,3);
    lancet(m,p,0,17,4.4,12.82,pane,pale,.44,3);
    for(const k of [-1,0,1])panel(m,p,k,17,.17,k?9.1:10.8,.16,granite);
    panel(m,p,0,5.45,.24,6.6,.17,granite);
    for(const s of sides) {
      const a=p(s*5.24,-5,.12);
      box(...a,1.34,35.8,1.34,granite,1.01,1.01);
      beam(p(s*2.61,16.88,.32),p(s*2.61,27.4,.32),.21,ash);
      beam(p(s*2.61,27.4,.32),p(0,30.9,.32),.23,pale);
      lancet(m,p,s*4.28,18,1.19,10.5,ash,pale,.16,1);
      lancet(m,p,s*4.28,9,1.19,5.9,ash,pale,.16,1);
      const statue=p(s*4.28,9.4,.26);
      tower(...statue,.45,3.32,.28,pale,4);
      tower(...p(s*4.28,12.72,.26),.29,.66,.19,granite,4);
    }
    // Square corner pinnacles rise free of the octagonal bell chamber.
    const [u,,v]=p(5.17,0,-.83);
    tower(u,31.8,v,1.36,3.85,.97,line,6);
    tower(u,35.65,v,1.12,5.7,.09,granite,6);
    for(const d of sides) {
      beam(p(5.17+d*.68,31.8,-.32),p(5.17+d*.68,35.8,-.32),.21,pale);
      tower(...p(5.17+d*.68,35.8,-.32),.39,2.32,.055,pale,4);
    }
    for(let j=-3;j<=3;j++)lancet(m,p,j*1.07,32,.81,3.23,ash,pale,.15,1);
  }
  const ring=(r,y)=>Array.from({length:8},(_,i)=>[
    x+r*Math.sin((i-.5)*tau/8),y,z+r*Math.cos((i-.5)*tau/8)]);
  m.skin(ring(6.44,31.8),ring(5.74,36.9),ash,false);
  m.skin(ring(5.74,36.9),ring(5.74,58.85),granite);
  m.skin(ring(5.1,58.8),ring(.94,80.1),copper,false);
  m.skin(ring(.94,80.1),ring(.22,86.3),bright);
  cross(m,x,86.3,z,5.7);
  const radius=5.74*Math.cos(tau/16);
  const foot=ring(5.17,58.8), shoulder=ring(.96,80.1);
  for(let i=0;i<8;i++) {
    const nx=Math.sin(i*tau/8),nz=Math.cos(i*tau/8),p=wall(x+nx*radius,z+nz*radius,nx,nz);
    const peak=p(0,64.3),a=p(-2.197,58.83),b=p(2.197,58.83);
    face(granite,a,b,peak);
    if(!detail) {
      lancet(m,p,0,38.6,3.05,18.84,slate,undefined,0,1);
      panel(m,p,0,38.7,.22,17,.19,window);
      face(pane,p(-.84,59.45,.13),p(0,58.62,.13),p(.84,59.45,.13),p(0,60.28,.13));
      face(rib,foot[i],p(-1.78,58.81,-.5),shoulder[i]);
      continue;
    }
    lancet(m,p,0,38.6,3.05,18.84,slate,pale,.33,3);
    for(let j=0;j<8;j++)panel(m,p,0,40+j*1.87,2.95,.1,.16,window);
    panel(m,p,0,38.7,.16,17,.19,window);
    const oculus=(j,r)=>p(r*Math.sin(j*tau/10),59.45+r*Math.cos(j*tau/10),.15);
    for(let j=0;j<10;j++)face(pane,p(0,59.45,.15),oculus(j+1,1),oculus(j,1));
    for(const end of [a,b])beam(end,peak,.185,line);
    tower(...peak,.18,1.41,.09,bronze,4);
    beam(p(2.2,37,.09),b,.23,pale);
    beam(foot[i],shoulder[i],.085,rib);
    if(!(i%2)) {
      face(ash,p(-1.76,36.9,.2),p(1.76,36.9,.2),p(0,43.7,.3));
      for(const s of sides)beam(p(s*1.76,36.9,.29),p(0,43.7,.38),.18,pale);
    }
  }
}

// Unlike the radial lights in Paris, each pair of stems ends in a
// separate, nearly touching circle. Smaller versions surround the portal.
function roundel(m,p,x,y,r,d,n,glass,stone) {
  const pt=(i,k,h)=>p(x+k*r*Math.sin(i*tau/n),y+k*r*Math.cos(i*tau/n),d+h);
  for(let i=0;i<n;i++) {
    if(glass)m.face(glass,p(x,y,d),pt(i+1,.77,0),pt(i,.77,0));
    m.face(stone,pt(i,.77,0),pt(i+1,.77,0),pt(i+1,1,.085),pt(i,1,.085));
  }
}

function wheel(m,p) {
  const {face,night,detail}=m;
  const base=night?glow(0x5e7ca8):0x252d39;
  const panes=night?[glow(0xc66b51),glow(0x96b7cd),glow(0xd49b52)]:[0x345262,0x435560,0x3e4b5e];
  const pt=(i,r,d)=>p(r*Math.sin(tau*i/12),24.7+r*Math.cos(tau*i/12),d);
  const step=detail?.5:1;
  for(let i=0;i<12;i+=step) {
    face(base,p(0,24.7,.08),pt(i+step,4.42,.08),pt(i,4.42,.08));
    face(ash,pt(i,4.42,.08),pt(i+step,4.42,.08),pt(i+step,4.68,.29),pt(i,4.68,.29));
    if(detail)face(pale,pt(i,4.68,.29),pt(i+step,4.68,.29),pt(i+step,4.96,.19),pt(i,4.96,.19));
  }
  for(let i=0;i<12;i++) {
    const a=tau*i/12;
    roundel(m,p,3.09*Math.sin(a),24.7+3.09*Math.cos(a),.78,.16,detail?8:6,
      detail?panes[i%3]:0,pale);
    if(detail)for(const s of sides) {
      const t=i+s*.23;
      face(pale,pt(t-.14,.83,.21),pt(t+.14,.83,.21),pt(t+.05,2.8,.22),pt(t-.05,2.8,.22));
    } else face(pale,pt(i-.26,.72,.22),pt(i+.26,.72,.22),pt(i+.1,2.49,.22),pt(i-.1,2.49,.22));
  }
  roundel(m,p,0,24.7,.98,.24,12,night?glow(0xf4c378):0x60433c,granite);
}

function portal(m,p) {
  const {box,face,detail,night,beam}=m;
  const door=night?glow(0xd58639):0x261e20;
  lancet(m,p,0,1.65,11.42,13.36,line,pale,.64,4);
  const n=detail?8:4;
  for(let i=0;i<n;i++)box(0,-7,52-i*2.936/n,14.3,7.26+i*1.68/n,3.12/n,i%2?ash:line);
  for(const s of sides) {
    panel(m,p,s*1.75,1.7,3.49,6.55,.59,door);
    if(!detail)continue;
    for(let i=0;i<3;i++)for(let j=0;j<4;j++) {
      const u=s*(i===0?.71:2.136+(i-1)*.84),v=2.02+j*1.483;
      const w=i===0?1.22:.71;
      panel(m,p,u,v,w,1.35,.62,bronze);
      panel(m,p,u,v+.116,w-.175,1.11,.651,0x3d3430);
    }
    for(const v of [7.85,11.47]) {
      lancet(m,p,s*7.52,v,1.217,3.11,line,pale,.18);
      m.tower(...p(s*7.52,v+.15,.206),.389,1.96,.281,pale,5);
      m.tower(...p(s*7.52,v+2.11,.206),.24,.454,.128,granite,5);
    }
    for(let j=0;j<4;j++) {
      const x=s*(4.18+j*.46);
      beam(p(x,1.68,.8-j*.15),p(x,7.2,.8-j*.15),.21,pale);
    }
  }
  if(!detail) {
    for(const s of sides)panel(m,p,s*1.57,1.64,.44,6.67,.73,pale);
    return;
  }
  for(const [x,w,d] of [[0,9.7,.26],[0,8.2,.48]])lancet(m,wall(x,49.35+d),0,1.7,w,w+1.83,ash,granite,.31,3);
  for(const s of sides)box(1.57*s,1.64,50.18,.38,6.67,.6,pale);
  box(0,8.17,50.16,7.21,.27,.59,granite);
  const glass=night?glow(0x8fadd3):0x395167;
  for(const [x,y] of [[0,11.02],[-1.47,10.06],[1.47,10.06],[-2.47,8.95],[2.47,8.95]])
    roundel(m,p,x,y,.52,.82,6,glass,pale);
  lancet(m,wall(0,50.13),0,8.39,2.48,1.97,line,granite,.16);
  for(const j of [-1,0,1]) {
    const h=j===0?1.44:.96;
    face(pale,p(j*.58-.19,8.38,.93),p(j*.58+.19,8.38,.93),p(j*.58+.17,8.38+h,.98),p(j*.58-.17,8.38+h,.98));
    panel(m,p,j*.58,h+8.38,.21,.26,.99,pale);
  }
}

function front(m) {
  const {box,detail,beam}=m,p=wall(0,49.35);
  box(0,-12,44.6,18.2,43.75,9.5,granite);
  gable(m,p,18.2,17.1,31.75,11.5,copper,granite);
  m.footing(()=>portal(m,p),0,52,1.81,16.05);
  wheel(m,p);
  for(const s of sides)bellTower(m,s*14.95);
  box(0,16.05,49.66,18,.68,1.3,ash);
  if(detail) {
    for(const y of [16,16.69])panel(m,p,0,y,8.91,.16,1.08,pale);
    for(let i=-7;i<=7;i++) {
      const x=i*.56;
      m.face(line,p(x-.228,16.42,1),p(x,16.19,1),p(x+.228,16.42,1),p(x,16.65,1));
    }
  }
  for(const s of sides) {
    beam(p(s*9,31.74,.21),p(0,43.45,.21),.3,ash);
    for(let j=1;j<=5;j++)panel(m,p,s*j*1.19,31.8,.27,10.6-j*1.42,.13,ash);
    lancet(m,p,s*5.3,17,1.5,3.1,window,detail?ash:undefined);
  }
  if(detail)for(let k=-7;k<=7;k++)panel(m,p,k,16.71,.36,.93,.26,granite);
}

// The published diameter is 27 m. Eight shallowly bowed webs, each with
// a pointed seam, rather than a spherical cap on a cylindrical shaft.
function cupola(m) {
  const {face,beam,tower,detail,night}=m, z=crossing;
  const n=detail?4:2, rows=detail?7:4;
  const arc=(i,r,y)=>[r*Math.sin(tau*(i-.5)/8),y,z+r*Math.cos(tau*(i-.5)/8)];
  const oct=(r,y)=>Array.from({length:8},(_,i)=>arc(i,r,y));
  m.skin(oct(14.48,26),oct(14.48,42.6),granite);
  m.skin(oct(14.98,42.57),oct(14.76,44.1),ash);
  for(let i=0;i<8;i++) {
    const a=i*tau/8;
    const p=wall(0,z,Math.sin(a),Math.cos(a));
    function cloth(t,u) {
      const r=13.5*Math.cos(t*1.42), f=2*u-1;
      return p(r*f*Math.sin(tau/16),44+16.5*Math.sin(t*1.42),
        r*(Math.cos(tau/16)+.042*(1-f*f)));
    }
    for(let j=0;j<rows;j++) {
      const a=j/rows,b=(j+1)/rows;
      for(let k=0;k<n;k++) {
        const u=k/n, v=(k+1)/n;
        face(k===0?0x87b4ae:copper,cloth(a,u),cloth(a,v),cloth(b,v),cloth(b,u));
      }
      if(!detail)continue;
      beam(cloth(a,0),cloth(b,0),.165,bright);
      for(const s of sides) {
        const point=t=>cloth(.8*t,.5+s*.445*(1-t**3));
        beam(point(a),point(b),.091,rib);
      }
    }
    const drum=wall(13.39*Math.sin(a),z+13.39*Math.cos(a),Math.sin(a),Math.cos(a));
    if(!detail) {
      for(let j=-2;j<=2;j++)panel(m,drum,j*1.94,39.3,1.13,3.19,.083,line);
      for(let j=0;j<rows;j++)
        face(rib,cloth(j/rows,0),cloth(j/rows,.043),cloth((j+1)/rows,.043),cloth((j+1)/rows,0));
      continue;
    }
    for(let j=-2;j<=2;j++) {
      lancet(m,drum,j*1.94,39.3,1.1,3.19,night?glow(0xc98442):line,pale,.15,1);
      face(pale,drum(j*1.94-.99,44.1,.41),drum(j*1.94+.99,44.1,.41),drum(j*1.94,45.6,.41));
    }
    const [x,,v]=arc(i,14.58,0);
    tower(x,29,v,1.45,14.7,1.23,pale,6);
    tower(x,43.7,v,1.29,5.12,.09,slate,6);
    beam(arc(i,14.61,38.5),arc(i+1,14.61,38.5),.27,ash);
  }
  tower(0,60.17,z,2.32,2.99,1.92,night?glow(0xeeb155):window,8);
  tower(0,63.16,z,2.17,1.43,.42,copper,8);
  tower(0,64.59,z,.26,.41,.15,bronze,6);
  if(detail)for(let i=0;i<8;i++)beam(arc(i,2.35,60.17),arc(i,2,63.39),.22,bright);
}

function body(m) {
  const {face,box,detail,night,beam}=m;
  // Successive galleries narrow to the high nave and half-octagonal choir.
  function level(r,z,y,top,col,cap) {
    const ring=(w,h)=>[[-w,h,40.5],[w,h,40.5],[w,h,z],[w*.78,h,z-.55*w],
      [w*.3,h,z-.83*w],[-w*.3,h,z-.83*w],[-w*.78,h,z-.55*w],[-w,h,z]];
    m.skin(ring(r,y),ring(r,top),col,false);
    m.skin(ring(r+.03,top),ring(r*.91,top+1.28),cap);
    const rim=ring(r,top);
    for(let i=2;i<7;i++) {
      const [x,,a]=rim[i],[X,,b]=rim[i+1],w=Math.hypot(x-X,a-b);
      const p=wall((x+X)/2,(a+b)/2,(a-b)/w,(X-x)/w);
      const sill=Math.max(3,y+.43),h=top-sill-.88;
      if(!detail) {
        for(const s of sides)lancet(m,p,s*w*.22,sill,w*.29,h,pane,undefined,0,1);
        continue;
      }
      for(const s of sides)lancet(m,p,s*w*.22,sill,w*.29,h,pane,pale,.24);
      beam(p(-w/2,top,.12),p(w/2,top,.12),.21,pale);
      beam(p(-w/2,sill,.07),p(-w/2,top,.07),.37,granite);
    }
  }
  const pane=night?glow(0xe1a052):window;
  level(22.5,-40.08,-12,14.77,ash,slate);
  level(18,-39,15.8,23.92,granite,copper);
  level(13.25,-38,24.95,31.7,granite,copper);
  gable(m,wall(0,40.4),25.9,78.4,31.7,9.15,copper,ash);
  // The transept ends are in line with the street-facing buttresses.
  box(0,14.3,crossing,44.98,18.9,13.4,granite);
  gable(m,wall(22.49,crossing,1,0),13.4,44.98,33.2,8.3,copper,granite);
  for(const s of sides) {
    const p=wall(22.49*s,crossing,s,0);
    for(const a of sides) {
      m.tower(...p(a*6.25,7,-.69),1.18,26.5,.95,pale,6);
      m.tower(...p(a*6.25,33.5,-.69),1.08,9.79,.06,slate,6);
    }
    lancet(m,p,0,17,7.66,15.8,pane,pale,.39,3);
    const gate=wall(s*22.5,crossing,s,0);
    lancet(m,gate,0,1,6.28,12.75,line,pale,.31,detail?3:1);
    for(const a of sides)panel(m,gate,a*1.22,1,2.21,6.21,.25,bronze);
    if(detail)rose(m,gate,10.4,1.51,pale,10);
    for(let k=-2;k<=2;k++)panel(m,p,k*1.34,17,.25,11.6,.17,pale);
    for(const a of sides)beam(p(a*6.5,33.28,.14),p(0,41.8,.14),.25,ash);
    for(let j=0;j<10;j++) {
      const z=j<5?-36.85+6.32*j:8.47+(j-5)*6.97;
      const lower=wall(22.5*s,z,s,0),gallery=wall(18*s,z,s,0),upper=wall(13.25*s,z,s,0);
      if(!detail) {
        lancet(m,lower,0,3,3.45,10.67,pane,undefined,0,1);
        lancet(m,gallery,0,16.65,4.31,6.56,pane,undefined,0,1);
        for(const d of sides)panel(m,upper,d*1.07,25.4,1.57,5.8,.096,pane);
        panel(m,lower,3*s,0,1.46,15.31,.39,granite);
        beam([s*22.24,14.68,z-3],[s*13.4,30,z-3],.62,granite);
        continue;
      }
      lancet(m,lower,0,3,3.45,10.67,pane,pale,.36,3);
      panel(m,lower,0,3,.21,8,.18,pale);
      lancet(m,gallery,0,16.65,4.31,6.56,pane,ash,.29);
      for(const d of sides)lancet(m,upper,d*1.07,25.4,1.57,5.8,pane,pale,.2);
      // Repeated stepped granite supports, terminating in green caps.
      box(s*21.92,-6,z-3,2.1,21.23,1.4,granite,1.9,1.15);
      box(s*21.9,15.2,z-3,1.95,3,1.34,copper,.13,.12);
      beam([s*17.84,21,z-3],[s*13.4,30,z-3],.52,ash);
      beam([s*22.2,14.7,z-3],[s*17.73,22.6,z-3],.45,granite);
      beam([s*12.91,31.81,z],[0,40.9,z],.09,bright);
    }
  }
  const lip=[[12.95,-38],[9.41,-44.63],[3.62,-48.01],[-3.62,-48.01],[-9.41,-44.63],[-12.95,-38]];
  for(let i=1;i<lip.length;i++) {
    const [x,z]=lip[i-1],[X,Z]=lip[i];
    face(copper,[x,32.98,z],[X,32.98,Z],[0,40.85,-38]);
    if(detail)beam([x,32.98,z],[0,40.85,-38],.094,bright);
  }
}

export function catedralDaSe(m) {
  // The warm projectors in Praça da Sé pick out the granite piers and
  // octagonal bell chambers. The copper cap falls away into shadow.
  m.floodlight(0xffdeb0,(code,x,y,z)=>{
    const front=Math.min(1,Math.max(0,(z-24)/18));
    if(code===copper||code===bright||code===rib) {
      const spire=Math.max(0,1-Math.abs(y-57)/25);
      return .11+front*spire*.43;
    }
    if(code!==granite&&code!==pale&&code!==ash&&code!==line)return 0;
    const focus=Math.min(1,Math.max(0,(y+8)/25));
    const pier=Math.min(1,Math.abs(Math.abs(x)-14.95)/4.8);
    const light=.25+front*(.26+.45*focus+.18*pier);
    return code===line?light*.47:code===ash?light*.81:light;
  });
  front(m);
  body(m);
  cupola(m);
}
