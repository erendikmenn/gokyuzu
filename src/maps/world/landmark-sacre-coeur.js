// Sacré-Cœur on Montmartre. +Z is the southern flight of steps. The origin
// lies under the main dome, with the bell tower beyond the northern apse.
// Heights start at the moat around the crypt. The forecourt is 6.4 m higher.
import { angle, gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const stone=0xddd8cb, pale=0xf0ece1, ash=0xb9b4a8, scale=0xcdc8bb, course=0xb3aea3;
const dark=0x36383b, copper=0x6fa58e, black=0x202226;
const glass=0x3b4046;

// Small round-headed lights carry no separate surround.
function opening(m,p,u,y,w,h,d,col,trim) {
  if(m.detail&&w>1.8)m.arch(...p(u,y,d),angle(p),w,h,col,trim);
  else {
    const r=w/2;
    panel(m,p,u,y,w,h-r,d,col);
    m.face(col,p(u-r,y+h-r,d),p(u+r,y+h-r,d),p(u+r*.5,y+h,d),p(u-r*.5,y+h,d));
  }
}

// An arch with its own shaded reveal, flanked by round shafts.
function recess(m,p,u,y,w,h,window=.46,shafts=sides) {
  opening(m,p,u,y,w,h,.06,ash,pale);
  opening(m,p,u,y+h*.1,w*window,h*.76,.11,glass);
  if(m.detail)for(const s of shafts) {
    const [x,,z]=p(u+s*(w/2+.28),0,.2);
    lathe(m,x,z,[[y,.24],[y+h-w/2-.5,.22,pale],[y+h-w/2,.4,ash]],5,false);
  }
}

// Scaled ovoid roofs, laid in alternating courses.
function ovoid(m,x,z,sections,n) {
  const rings=[];
  for(let i=0;i<sections.length;i++) {
    const [y,r]=sections[i];
    if(i&&n>20) {
      const [Y,R]=sections[i-1];
      rings.push([Y+(y-Y)*.8,R+(r-R)*.74,i%2?scale:stone]);
      rings.push([y,r,course]);
    } else rings.push([y,r,i%2?scale:stone]);
  }
  lathe(m,x,z,rings,n,false);
}

function lantern(m,x,z,y,r,h,cross,n) {
  const {detail,beam}=m;
  const shaft=h*.46;
  if(!detail)lathe(m,x,z,[[y-.1,r*1.15],[y+shaft,r*.88,ash],[y+h*.72,r,scale],[y+h,.12,pale]],n-2,false);
  else {
    lathe(m,x,z,[[y-.1,r*1.22],[y+h*.1,r*1.12,pale],[y+h*.12,r*.66,ash],
      [y+shaft,r*.66,dark],[y+shaft+.01,r*1.12,pale],[y+shaft+h*.07,r*1.12,stone],
      [y+h*.74,r*.93,scale],[y+h*.92,r*.36,stone],[y+h,.12,pale]],n,false);
    for(let i=0;i<n;i++) {
      const a=tau*(i+.5)/n, u=x+Math.sin(a)*r*.93,v=z+Math.cos(a)*r*.93;
      beam([u,y+h*.1,v],[u,y+shaft,v],r*.13,pale);
    }
  }
  const arm=(cross-y-h)*.27, mid=cross-(cross-y-h)*.38, t=r*.11;
  beam([x,y+h-.2,z],[x,cross,z],t,pale);
  beam([x-arm,mid,z],[x+arm,mid,z],t,pale);
}

function mainDome(m) {
  const {detail}=m, n=detail?27:16;
  lathe(m,0,0,detail?[[30,11.35],[34,11.35,stone],[34.5,11.7,pale],[35,11.1,ash],
    [44.4,11.1,stone],[45.2,11.9,ash],[46.1,12.3,pale],[46.7,12.3,stone],[47.5,11.4,course],
    [48.6,11.4,pale],[49,10.75,ash],[52.9,10.75,stone],[53.7,11.5,pale],[54.5,11.5,stone],
    [55.2,10.95,course],[57,10.8,stone]]:
    [[30,11.35],[44.4,11.2,stone],[46.1,12.3,ash],[47.5,11.4,course],[52.9,10.8,stone],
    [54.5,11.5,pale],[57,10.8,stone]],n,false);
  const bays=detail?20:10;
  for(let i=0;i<bays;i++) {
    const a=tau*(i+.5)/bays,s=Math.sin(a),c=Math.cos(a);
    const p=wall(11.02*s,11.02*c,s,c);
    if(detail)recess(m,p,0,35.6,2.35,8.1,.8,[1]);
    else opening(m,p,0,36,3.1,7.4,.2,dark);
    const q=wall(10.72*s,10.72*c,s,c);
    if(detail)for(const u of [-.86,0,.86])opening(m,q,u,49.7,.58,2.7,.14,black);
    else panel(m,q,0,49.8,3.2,2.4,.7,dark);
    if(detail) {
      const e=a+tau/40,q=wall(10.75*Math.sin(e),10.75*Math.cos(e),Math.sin(e),Math.cos(e));
      panel(m,q,0,48.7,.62,4.4,.32,pale);
      for(const k of sides) {
        const b=a+k*tau/80;
        panel(m,wall(11.95*Math.sin(b),11.95*Math.cos(b),Math.sin(b),Math.cos(b)),0,45.1,.75,.8,.12,black);
      }
    }
  }
  ovoid(m,0,0,detail?[[57,10.8],[58.7,10.62],[60.5,10.2],[62.2,9.55],[63.8,8.85],[65.3,8.15],
    [66.8,7.3],[68.1,6.35],[69.4,5.4],[70.6,4.4],[71.7,3.55],[72.7,2.9]]:
    [[57,10.8],[60.5,10.2],[64,8.8],[67,7.1],[70,4.95],[72.7,2.9]],n);
  lantern(m,0,0,72.6,2.35,10.2,89,detail?12:8);
}

function cornerDome(m,x,z) {
  const {box,detail}=m;
  box(x,-16,z,11.5,40,11.4,stone);
  // Octagonal belfry between broad angle piers.
  const n=detail?8:8, turn=tau/16;
  const ring=(y,r)=>Array.from({length:n},(_,i)=>{
    const a=i*tau/n+turn;
    return [x+Math.sin(a)*r,y,z+Math.cos(a)*r];
  });
  m.skin(ring(24,6),ring(detail?31.4:32.4,5.95),stone,!detail);
  if(detail)m.skin(ring(31.4,6.25),ring(32.4,6.25),pale);
  for(let i=0;i<n;i++) {
    const a=i*tau/n,s=Math.sin(a),c=Math.cos(a);
    // Faces turned towards the great dome are hidden in its shoulders.
    if(s*x+c*z<-1)continue;
    const p=wall(x+5.51*s,z+5.51*c,s,c);
    if(detail) {
      for(const u of [-.82,.82])opening(m,p,u,25.5,1.12,4.2,.08,black);
      panel(m,p,0,30.4,4.2,.55,.18,ash);
      panel(m,p,0,24.4,4.5,.55,.18,pale);
      const [u,,v]=p(2.28,0,-.05);
      m.tower(u,24,v,.42,9,.36,pale,5);
    } else panel(m,p,0,25.5,2.6,4.1,.12,dark);
  }
  ovoid(m,x,z,detail?[[32.4,5.95],[34.2,6.05],[36,5.88],[37.8,5.5],[39.5,5],[41.1,4.42],
    [42.6,3.75],[43.9,3.05],[45.1,2.35],[46.3,1.75]]:
    [[32.4,5.95],[36,5.88],[39.5,5],[43.4,3.3],[46.3,1.75]],detail?12:8);
  lantern(m,x,z,46.2,1.38,8.1,56.4,8);
}

function turret(m,x,z,y,h,r) {
  // Square buttress below, then an octagonal stage under a stone cone.
  const n=m.detail?8:5;
  if(!m.detail)return lathe(m,x,z,[[y,r],[y+h*.58,r,stone],[y+h*.78,r*.88,scale],[y+h,.1,scale]],n,false);
  lathe(m,x,z,[[y,r],[y+h*.52,r,stone],[y+h*.55,r*1.14,pale],[y+h*.6,r*1.05,ash],
    [y+h*.78,r*.88,scale],[y+h*.93,r*.38,course],[y+h,.1,pale]],n,false);
  for(const v of [.08,.3])panel(m,wall(x,z+r*.95,0,1),0,y+h*v,.42,h*.13,.03,black);
}

function rider(m,x,z,y,s) {
  const {box,beam,detail}=m;
  // Joan of Arc and Saint Louis, on a green bronze horse each.
  box(x,y,z,1.05,1.25,2.9,copper);
  if(detail)for(const u of [-.34,.34])for(const v of [-1.1,1.1])beam([x+u,y-1.35,z+v],[x+u,y+.1,z+v],.15,copper);
  beam([x,y+.9,z+1.25],[x,y+2.35,z+1.95],.38,copper);
  if(detail)beam([x,y+2.25,z+1.8],[x,y+1.8,z+2.65],.24,copper);
  m.tower(x,y+1.1,z-.1,.52,2,.3,copper,6);
  if(!detail)return;
  m.tower(x,y+3.05,z-.1,.29,.62,.2,copper,6);
  beam([x+s*.4,y+2.5,z],[x+s*1.05,y+4,z+.7],.12,copper);
}

function south(m) {
  const {box,face,beam,detail,night}=m;
  const f=wall(0,32.7), arch=night?glow(0xd0a468):dark;
  // Three deep arches carry the terrace in front of the nave.
  box(0,-16,34,21,22.4,10.6,ash);
  box(0,6.4,33.1,20.6,11.1,1,stone);
  const q=wall(0,39.2);
  for(const x of [-7.9,-2.65,2.65,7.9])box(x,6.4,36.3,1.25,8.3,5.8,stone);
  box(0,14.6,36.2,17.1,2.9,6,stone);
  for(const u of [-5.28,0,5.28]) {
    opening(m,f,u,6.45,3.4,6.8,1.02,arch);
    // Spandrels turn the square voids between the piers into arches.
    for(const s of sides) {
      const r=2.02, n=detail?4:2;
      for(let i=0;i<n;i++) {
        const a=i*tau/4/n,b=(i+1)*tau/4/n;
        const p=[q(u+s*r*Math.cos(a),12.6+r*Math.sin(a),-.05),q(u+s*r*Math.cos(b),12.6+r*Math.sin(b),-.05),
          q(u+s*r*Math.cos(b),14.65,-.05),q(u+s*r*Math.cos(a),14.65,-.05)];
        face(stone,...(s<0?p:p.reverse()));
      }
      if(detail)for(let i=0;i<4;i++) {
        const a=i*tau/16,b=(i+1)*tau/16,o=2.5;
        const p=[q(u+s*r*Math.cos(a),12.6+r*Math.sin(a),.09),q(u+s*o*Math.cos(a),12.6+o*Math.sin(a),.09),
          q(u+s*o*Math.cos(b),12.6+o*Math.sin(b),.09),q(u+s*r*Math.cos(b),12.6+r*Math.sin(b),.09)];
        face(pale,...(s>0?p:p.reverse()));
      }
    }
  }
  panel(m,q,0,15.8,17.1,.5,.16,ash);
  panel(m,q,0,16.9,17.3,.62,.24,pale);
  box(0,17.5,38.9,17,1,.4,stone);
  if(detail)for(let i=0;i<24;i++)panel(m,q,(i-11.5)*.7,16.3,.3,.5,.2,black);
  for(const s of sides) {
    // Copper-stained pedestals under the two riders.
    box(s*9.35,6.4,36.6,2.35,11.9,5.8,stone);
    box(s*9.35,18.3,37.2,2.6,.65,4.8,0xa9c0b1);
    rider(m,s*9.35,36.9,20.4,s);
  }
  // West front of the nave, turned south.
  box(0,-8,26.2,20.4,36.4,13,stone);
  for(const u of [-5.7,0,5.7]) {
    const tall=u===0;
    if(detail)recess(m,f,u,18.6,tall?3.6:3.2,tall?8.7:8,tall?.5:.4);
    else opening(m,f,u,19.3,1.9,6.6,.15,dark);
  }
  panel(m,f,0,27.3,16.6,.65,.22,ash);
  panel(m,f,0,28,16.8,.55,.36,pale);
  gable(m,wall(0,32.8),20.4,22,28.4,8.6,scale,stone);
  if(detail)for(const s of sides)beam([s*8.5,29.95,32.9],[s*2.8,34.75,32.9],.3,pale);
  // Aedicule with the figure of Christ.
  box(0,27.8,32.7,5.2,8.6,1.7,stone);
  const c=wall(0,33.55);
  face(pale,c(-2.9,36.3,.12),c(2.9,36.3,.12),c(0,39.6,.12));
  gable(m,wall(0,33.6),5.8,3,36.3,3.3,scale,stone);
  opening(m,c,0,29.6,2.7,6.1,.06,dark);
  const [x,,z]=c(0,0,.32);
  lathe(m,x,z,[[29.6,.72],[33.4,.55,pale],[34.1,.62,pale],[34.6,.25,stone],[35.25,.18,pale]],6);
  if(detail)for(const s of sides)for(const u of [1.75,2.25]) {
    const [a,,b]=c(s*u,0,.2);
    lathe(m,a,b,[[29.7,.18],[33.7,.17,pale],[34.1,.3,ash]],5,false);
  }
  for(const s of sides) {
    box(s*9.35,-8,31.6,2.5,37,3.2,stone);
    turret(m,s*9.35,31.6,28.6,9.6,1.45);
  }
}

function sideAisle(m,s) {
  const {box,detail}=m;
  // Transept block with its low battlemented end, and the lower side ranges.
  box(s*17.3,-16,-.4,14.4,47.8,19.4,stone);
  gable(m,wall(s*24.5,-.4,s,0),18.6,14.6,31.8,5,scale,stone);
  box(s*12.3,-16,-.2,24.2,37.7,40.9,stone,23.4,40);
  box(s*14.4,-16,22.7,18,38.2,5.4,stone,17.6,5);
  const p=wall(s*24.52,-.4,s,0);
  for(const u of [-5.4,0,5.4]) {
    if(detail)recess(m,p,u,22,3.1,7.4,.5);
    else panel(m,p,u,22.6,1.9,6,.12,dark);
  }
  if(detail) {
    panel(m,p,0,30.9,18.8,.75,.22,pale);
    for(let i=-4;i<=4;i++)box(s*24.3,31.7,-.4+i*2.1,.55,.95,1.2,stone);
  }
  const low=wall(s*24.54,-.2,s,0);
  for(const u of detail?[-17.5,-13.2,-8.9,-4.5,0,4.5,8.9,13.2,17.5]:[-15.3,-7.6,0,7.6,15.3])
    opening(m,low,u,8.4,detail?2:3,8.4,.06,glass);
  if(detail)panel(m,low,0,19,40.4,.6,.1,pale);
  // Great round windows below the corner towers, facing the steps.
  const front=wall(s*14.2,25.45,0,1);
  if(detail) {
    opening(m,front,s*.8,12,8.2,9.4,.12,ash,pale);
    for(let i=0;i<12;i++) {
      const at=(k,r)=>front(s*.8+r*Math.cos(k*tau/12),16.7+r*Math.sin(k*tau/12),.2);
      m.face(black,front(s*.8,16.7,.2),at(i-.5,1.9),at(i,2.3),at(i+.5,1.9));
    }
  } else m.face(dark,...[0,1,2,3].map(i=>front(s*.8+2.2*Math.cos(i*tau/4),16.7+2.2*Math.sin(i*tau/4),.12)));
  for(const u of [-3,.3,3.4])opening(m,wall(s*14.2,25.45),s*u-s*1.5,7,1.1,3.8,.08,glass);
  for(const [z,x] of detail?[[20.2,21.8],[-26,20.6]]:[[20.2,21.8]]) {
    box(s*x,-10,z,3,31.8,1.6,stone);
    turret(m,s*x,z,21.7,8.4,1.3);
  }
}

// Ring of low chapels under stone half-domes, below the raised choir.
function apse(m) {
  const {box,detail}=m, n=detail?20:10;
  m.tower(0,-16,-30.2,17.4,38,17.2,stone,n);
  m.tower(0,22,-30.2,17.7,.9,17.7,pale,n);
  m.tower(0,22.9,-30.2,17.3,3,9.9,scale,n);
  m.tower(0,20,-30.4,9.6,8,9.6,stone,n);
  lathe(m,0,-30.4,detail?[[28,9.9],[28.7,9.9,pale],[29.9,7.4,scale],[31,4,course],[31.5,.4,scale]]:
    [[28,9.9],[29.9,7.4,scale],[31.5,.4,scale]],n,false);
  box(0,-6,-19,20.6,36.4,16,stone);
  gable(m,wall(0,-27,0,-1),20.6,17,30.4,4.8,scale);
  box(0,35,-26.5,1,3.6,1,pale,.3,.3);
  for(let i=0;i<(detail?13:7);i++) {
    const a=Math.PI+((i+.5)/(detail?13:7)-.5)*3.5,s=Math.sin(a),c=Math.cos(a);
    const p=wall(17.1*s,-30.2+17.1*c,s,c);
    if(detail) {
      for(const u of [-1.1,0,1.1])opening(m,p,u,19,.72,2.4,.1,black);
      if(i>1&&i<11)opening(m,wall(9.52*s,-30.4+9.52*c,s,c),0,24.9,1.35,2.8,.12,glass);
    } else panel(m,p,0,19,4.5,2.1,.16,dark);
  }
  for(const s of sides)for(const [x,z,r,turn] of [[19.1,-33.4,4.7,1.62],[15.5,-41.7,4.8,2.28],[9.7,-46.9,4.2,2.72]]) {
    const k=detail?12:7;
    if(!detail)lathe(m,s*x,z,[[-16,r],[19.9,r,stone],[23,.2,scale]],k,false);
    else lathe(m,s*x,z,[[-16,r],[18.8,r,stone],[19.7,r+.3,pale],[21.5,r*.72,scale],
      [22.6,r*.36,course],[23,.2,scale]],k,false);
    for(const o of detail?[-.72,0,.72]:[0]) {
      const a=s*(turn+o),u=Math.sin(a),v=Math.cos(a),p=wall(s*x+r*.968*u,z+r*.968*v,u,v);
      if(detail)recess(m,p,0,7,1.9,8.2,.62,[1]);
      else opening(m,p,0,7,1.7,7.8,.15,dark);
      if(detail)for(const e of [-.6,.6])opening(m,p,e,16.6,.6,1.7,.1,black);
    }
  }
}

function campanile(m) {
  const {box,detail,beam}=m, z=-54.9;
  box(0,-18,z,14.1,40.6,12.7,stone);
  box(0,22.6,z,14.4,1.6,13.2,pale);
  box(0,24.2,z,14.4,2.4,13.2,scale,12.9,12.7);
  box(0,26.6,z,12.7,37,12.5,stone,12.1,12);
  box(0,63.6,z,13,1.2,12.9,pale);
  box(0,64.8,z,12.9,1.5,12.8,scale,11.6,11.5);
  for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0]]) {
    // The shaft narrows by some thirty centimetres. Trace it in the windows.
    const p=wall(a*6.28,z+b*6.18,a,b);
    if(detail) {
      for(const u of [-1.75,0,1.75]) {
        opening(m,p,u,29.6,1.1,23.6,.06,black);
        for(let j=1;j<6;j++)panel(m,p,u,29.6+j*3.7,1.1,.55,.14,pale);
      }
      opening(m,p,0,55,4.3,7,.02,black,pale);
      for(const u of [-4.65,4.65])panel(m,p,u,27,2.1,36.4,.07,pale);
      for(let i=-6;i<=6;i++)panel(m,wall(a*6.52,z+b*6.46,a,b),i*.9,62.7,.45,.9,.05,black);
    } else {
      for(const u of [-1.75,1.75])panel(m,p,u,29.6,1.5,23,.12,dark);
      opening(m,p,0,55,4.3,7,.12,black);
    }
    const q=wall(a*7.08,z+b*6.38,a,b);
    if(a||b<0)for(const u of detail?[-3.1,0,3.1]:[-2.6,2.6])opening(m,q,u,5,1.7,12.4,.05,glass);
  }
  const n=detail?16:10;
  lathe(m,0,z,!detail?[[66.2,5.6],[70,5.6,ash],[70.9,5.8,pale],[75.6,3.75,scale],[79.7,1.85,stone]]:[[66.2,5.7],[67,5.7,pale],[67.05,5,ash],[70,5,detail?dark:ash],[70.05,5.85,pale],
    [70.9,5.8,stone],[73.2,4.85,scale],[75.6,3.75,course],[77.8,2.65,scale],[79.7,1.85,stone]],n,false);
  if(detail)for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16;
    m.tower(Math.sin(a)*5.35,67,z+Math.cos(a)*5.35,.36,3.1,.36,pale,5);
  }
  lantern(m,0,z,79.6,1.55,8.4,90.2,detail?10:8);
  if(!detail)return;
  // Winged figures on the four corners below the round gallery.
  for(const s of sides)for(const t of sides) {
    m.tower(s*5.1,66.2,z+t*5.1,.62,2.3,.34,ash,6);
    beam([s*4.7,67.9,z+t*4.7],[s*5.8,68.7,z+t*5.8],.3,ash);
  }
}

export function sacreCoeur(m) {
  // White projectors on the steps leave the northern choir in half shade.
  m.floodlight(0xfff0d8,(code,x,y,z)=>{
    if(code===dark||code===black)return 0;
    const front=Math.min(1,Math.max(0,(z+34)/52));
    const high=Math.min(1,Math.max(.25,(y-2)/30));
    return (code===course||code===ash?.6:.86)*(.2+.62*front*high+(y>44?.16:0));
  });
  const {box,detail}=m;
  box(0,-12,0,20.8,46,20.8,stone);
  for(const s of sides) {
    sideAisle(m,s);
    for(const z of [-13.9,13.7])cornerDome(m,s*14.2,z);
  }
  mainDome(m);
  apse(m);
  campanile(m);
  south(m);
  // The hill falls away to the south. A broad flight follows it down.
  const n=detail?7:2;
  for(let i=0;i<n;i++)box(0,-10,39.2+(i+.5)*7/n,18.4,16.4-(i+.6)*4.4/n,7/n,ash);
}
