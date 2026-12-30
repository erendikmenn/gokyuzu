// Cathédrale Notre-Dame de Paris. The parvis is at +Z, the chevet at -Z.
// The crossing is just east of centre, as in the surveyed 96 m OSM part.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lancet, rose } from './landmark-gothic.js';

const stone=0xe0ceb1, trim=0xf7e8ca, weather=0xb7a38a, shade=0x887463;
const lead=0x697988, seam=0x9eacb3, glass=0x38404a, dark=0x221f21;
const crossing=-3.1, choir=-41.5;

function greatRose(m,p,y,r,segments) {
  rose(m,p,y,r,trim,m.detail?24:segments);
  if(m.detail)return;
  const pt=(i,f)=>p(r*f*Math.sin(tau*i/segments),y+r*f*Math.cos(tau*i/segments),.21);
  for(let i=0;i<segments;i++)
    m.face(stone,pt(i-.08,.96),pt(i+.08,.96),pt(i+.31,.16),pt(i-.31,.16));
}

function belfry(m,x,width) {
  const {box,detail,night}=m, z=55;
  box(x,44.6,z,width,23.6,13,stone);
  box(x,67.6,z,width+.9,detail?.66:1.32,13.9,trim);
  // Flat lead terrace, low octagonal belfry cover and parapet. The west
  // towers never received the tall pointed roofs proposed in the Middle Ages.
  if(detail) {
    box(x,68.1,z,width-.25,.22,12.75,lead);
    m.tower(x,68.31,z,5.2,.6,3.8,0x586776,8);
    for(const s of sides) {
      box(x+s*width/2,68.2,z,.46,.8,13.45,stone);
      box(x,68.2,z+s*6.5,width-.46,.8,.46,stone);
    }
  } else m.face(lead,...m.rect(x,69,z,width-1.02,12));
  for(let j=0;j<4;j++) {
    const nx=Math.sin(j*tau/4), nz=Math.cos(j*tau/4);
    const w=j%2?13:width, r=j%2?width/2:6.5;
    const p=wall(x+nx*r,z+nz*r,nx,nz);
    for(const s of sides) {
      const u=s*w*.182;
      if(!detail) {
        lancet(m,p,u,45.9,w*.275,19.6,dark,undefined,0,1);
        panel(m,p,u,46.7,w*.257,.7,.13,night?glow(0xcc8439):shade);
        continue;
      }
      lancet(m,p,u,45.9,w*.275,19.6,dark,weather,.48,4);
      for(let k=0;k<9;k++)panel(m,p,u,46.5+1.64*k,w*.25,.24,.16,night&&k===1?glow(0xcc8439):0x504b45);
      m.beam(p(u-s*w*.148,46,.26),p(u-s*w*.148,64,.26),.2,trim);
    }
    if(!detail) {
      panel(m,p,0,66.1,w,.67,.1,shade);
      panel(m,p,w*.44,45,w*.097,20.64,.1,trim);
      continue;
    }
    panel(m,p,0,66.1,w,.67,.1,shade);
    for(let k=-4;k<=4;k++)panel(m,p,k*w*.1,66.1,.55,.76,.15,trim);
    // Projecting piers and crocket-like caps produce a broken corner profile.
    const a=p(w/2-.24,44.8,.12);
    box(...a,1.8,20.7,1.8,trim,1.24,1.24);
    box(a[0],63.7,a[2],2.2,2,2.2,stone,1.2,1.2);
    m.beam(p(w/2-.84,45,.74),p(w/2-.84,63,.74),.26,weather);
    m.beam(p(-w/2,67.2,.6),p(w/2,67.2,.6),.28,trim);
  }
}

// The small side oculi have one recessed ring. Reserve the nested tracery
// and the twenty-four individual lights for the three large roses.
function oculus(m,p,y,r,n) {
  const pt=(i,f,d)=>p(r*f*Math.sin(i*tau/n),y+r*f*Math.cos(i*tau/n),d);
  for(let i=0;i<n;i++) {
    const pane=m.night?glow(i%2?0xc57648:0x748dbe):glass;
    m.face(pane,p(0,y,.1),pt(i+1,1,.1),pt(i,1,.1));
    m.face(weather,pt(i,1,.1),pt(i+1,1,.1),pt(i+1,1.14,.36),pt(i,1.14,.36));
    m.face(trim,pt(i,.22,.18),pt(i+1,.22,.18),pt(i+1,.33,.26),pt(i,.33,.26));
    m.face(stone,pt(i-.15,.3,.23),pt(i+.15,.3,.23),pt(i+.06,1,.21),pt(i-.06,1,.21));
  }
}

function portal(m,x,w) {
  const {detail,face}=m,p=wall(x,61.5);
  const centre=x===0,n=centre?6:4,h=centre?13.1:x<0?11.7:11.3;
  const radius=w/2,throat=w*(centre?.216:.247),spring=h-1.45*radius;
  const bands=detail?n:2,steps=detail?5:3;
  // Concentric pointed archivolts step out towards the square. The
  // narrowest arc frames the tympanum and the two lintels below.
  const depth=t=>.31+1.3*t;
  const u=t=>throat+(radius-throat)*t;
  lancet(m,p,0,0,w,h,shade,undefined,0,steps);
  for(const s of sides) {
    const pt=(i,j)=>{
      const angle=i*Math.PI/(3*steps),t=j/bands;
      const d=j>bands?.025:depth(t)+(j%2)*.115, r=j>bands?radius+.21:u(t);
      return p(s*r*(2*Math.cos(angle)-1),spring+1.45*r*Math.sin(angle)/Math.sin(Math.PI/3),d);
    };
    for(let j=0;j<=bands;j++) {
      const l=s===1?j:j+1,r=s===1?j+1:j;
      for(let i=0;i<steps;i++) {
        const paint=j===bands?stone:j%2?i%2?stone:trim:weather;
        face(paint,pt(i,l),pt(i,r),pt(i+1,r),pt(i+1,l));
      }
    }
    face(stone,p(s*radius,0,depth(1)),p(s*(radius+.21),0,.025),pt(0,bands+1),pt(0,bands));
    if(x<0)m.beam(p(s*4.53,7.47,1.69),p(0,14.16,1.69),.18,trim);
    const jamb=(t,y,d=0)=>p(s*u(t),y,depth(t)+d);
    const l=s===1?0:1,r=1-l;
    face(weather,jamb(l,0),jamb(r,0),jamb(r,spring),jamb(l,spring));
    const leaf=throat-.27;
    panel(m,p,s*(.26+leaf/2),0,leaf,spring-.06,.23,0x382d29);
    if(!detail)continue;
    for(const y of [.83,3.86])panel(m,p,s*(.26+leaf/2),y,leaf*.94,.12,.25,0x644c3a);
    for(const y of [1.82,spring-.36])
      face(stone,jamb(l,y,.066),jamb(r,y,.066),jamb(r,y+.24,.066),jamb(l,y+.24,.066));
    // Six apostles on each side of the Last Judgement. The flanking
    // portals have four figures on each splay, in addition to the trumeau.
    for(let j=0;j<n;j++) {
      const t=(j+.5)/n, v=(j%3)*.083;
      const q=(side,y,d)=>jamb(t+s*side/n,y,d);
      face(stone,q(-.39,2.06,.12),q(.39,2.06,.12),q(.33,4.21+v,.24),q(-.33,4.21+v,.24));
      face(trim,q(-.216,4.2+v,.25),q(.216,4.2+v,.25),q(.167,4.7+v,.2),q(-.167,4.7+v,.2));
      face(trim,q(-.47,spring-.33,.076),q(.47,spring-.33,.076),q(0,spring-.035,.14));
    }
  }
  if(!detail) {
    panel(m,p,0,0,.56,spring,.42,stone);
    panel(m,p,0,spring,throat*2,.38,.44,trim);
    return;
  }
  m.box(x,0,62.08,.52,spring,.52,stone);
  panel(m,p,0,1.97,.37,2.68,.88,trim);
  panel(m,p,0,4.65,.27,.49,.91,stone);
  for(let j=0;j<2;j++) {
    const y=spring+.04+j*.92,span=throat*(1.96-j*.3),count=j?7:9;
    panel(m,p,0,y,span,.17,.36,trim);
    for(let i=0;i<count;i++) {
      const x=span*((i+.5)/count-.5),w=.34*span/count;
      face(i%2?stone:weather,p(x-w,y+.18,.24),p(x+w,y+.18,.24),p(x+w*.63,y+.77,.28),p(x-w*.63,y+.77,.28));
    }
  }
  for(let j=-1;j<=1;j++) {
    const x=j*.64,y=spring+1.9,h=j===0?1.04:.67;
    face(stone,p(x-.29,y,.24),p(x+.29,y,.24),p(x+.15,y+h,.39),p(x-.15,y+h,.39));
    panel(m,p,x,y+h,.23,.24,.4,trim);
  }
}

// Small angular silhouettes on the projecting terrace. The middle group
// overlaps the bottom of the rose, with two freestanding figures at the sides.
function galleryFigure(m,p,x,h,winged) {
  const y=21.92,q=(u,v,d)=>p(x+u,y+v*h,d);
  for(const s of sides) {
    m.face(s>0?stone:weather,q(0,0,1.41),q(s*.46,0,.94),q(s*.34,.84,.87),q(0,.84,1.23));
    if(winged)m.face(trim,q(s*.12,.33,1),q(s*.71,.94,.88),q(s*.23,.79,.88));
  }
  m.face(trim,q(-.21,.84,1.29),q(.21,.84,1.29),q(.17,1,1.16),q(-.17,1,1.16));
}

function west(m) {
  const {box,night,detail}=m, p=wall(0,61.5);
  const light=night?glow(0xe5ac68):glass;
  // The two sides of the facade are slightly unequal. Leave a clear gap
  // above the gallery, with the nave roof visible from behind.
  box(0,-13,55,43.5,48,13,stone);
  for(const s of sides)box(s*14.25,35,55,15,10,13,stone);
  box(0,43.8,60.3,43.5,1.2,3.2,trim);
  belfry(m,-14.1,14.2);
  belfry(m,13.2,13.4);
  for(const x of [-20.7,-7.34,6.72,20.7]) {
    box(x,-5,61,2.1,40.5,5,stone,1.8,3.8);
    if(detail) {
      box(x,35.4,61,1.85,9.7,3.7,trim,1.64,2.84);
      for(const y of [13.9,20.5,29.5,35.5,43.3])box(x,y,61.2,2.33,.65,y<21?4.6:3.9,trim);
    }
  }
  for(const [x,w] of [[-14,8.3],[0,10.7],[13.7,8.3]])
    m.footing(()=>portal(m,x,w),x,62,0,14.6);
  greatRose(m,p,27.64,4.85,12);
  if(!detail) {
    // Preserve the two dark galleries and the pointed pairs flanking the
    // rose at approach distances, where the nave roof is already legible.
    panel(m,p,0,15,43.4,4.9,1.32,shade);
    for(let i=0;i<28;i++)panel(m,p,(i-13.5)*1.53,15.31,.88,4.02,1.48,stone);
    for(const y of [14.44,19.9,21.4,34.1,35.2,44.46])
      panel(m,p,0,y,43.5,.6,1.52,night&&y===21.4?glow(0xb68953):trim);
    for(const x of [-14,13.7]) {
      for(const s of sides)lancet(m,p,x+s*2.18,22.3,3.22,7.5,light,undefined,0,1);
      rose(m,wall(x,61.5),31.28,1.55,weather,8);
    }
    for(const s of sides) {
      const flank=wall(s*21.75,55,s,0);
      for(const u of [-3,0,3]) {
        panel(m,flank,u,22,1.9,10,.087,glass);
        panel(m,flank,u,35.6,1.8,8,.087,shade);
      }
    }
    for(let i=-9;i<=9;i++) {
      if(Math.abs(i)>=3)panel(m,p,2.19*i,35.6,1.59,7.8,.13,shade);
      else panel(m,p,2.19*i-1,35,.61,8.9,.38,trim);
    }
    return;
  }
  for(const y of [14.8,19.95,21.4,34,35.1,44.6])box(0,y,61.9,43.7,.52,1.65,night&&y===21.4?glow(0x95622a):trim);
  for(const s of sides) {
    const side=wall(s*21.75,55,s,0);
    for(const y of [14.8,21.4,34,44.6])box(s*21.48,y,55,1.62,.52,14,trim);
    for(const u of [-5.7,5.7])box(...side(u,0,.24),1.81,44.6,1.89,stone,1.05,1.24);
    for(const u of [-3.1,0,3.1]) {
      lancet(m,side,u,3,2.16,10,shade,weather,.23);
      lancet(m,side,u,22,2.17,10.8,glass,trim,.26);
    }
    for(let j=-2;j<=2;j++)lancet(m,side,j*1.94,35.6,1.49,7.8,shade,trim,.24,1);
    const rear=wall(s*13.9,48.5,0,-1);
    for(const u of [-4.3,0,4.3])lancet(m,rear,u,22.2,2.92,10,glass,trim,.33);
    for(let j=-3;j<=3;j++)lancet(m,rear,j*1.79,35.6,1.32,7.7,shade,trim,.2,1);
  }
  // Gallery of Kings. Twenty-eight distinct niches with shoulders and heads.
  panel(m,p,0,15.25,43.4,4.62,1.34,shade);
  for(let i=0;i<28;i++) {
    const u=(i-13.5)*1.53;
    const fig=wall(u,62.92);
    lancet(m,fig,0,15.28,1.26,4.35,0x635546,stone,.135,1);
    m.face(stone,fig(-.42,15.45,.22),fig(.42,15.45,.22),fig(.32,18,.32),fig(-.32,18,.32));
    panel(m,fig,0,18,.48,.61,.31,trim);
    m.face(stone,fig(-.33,18.56,.37),fig(.33,18.56,.37),fig(0,18.93,.31));
    panel(m,fig,(i%3-1)*.14,15.4,.16,2.36,.4,weather);
  }
  galleryFigure(m,p,0,3.52,false);
  for(const s of sides) {
    galleryFigure(m,p,1.58*s,2.84,true);
    galleryFigure(m,p,13.86*s,2.68,false);
  }
  for(const x of [-14,13.7]) {
    // Relieving arch over each group of paired lancets and oculus.
    const curve=(i,r)=>p(x+r*Math.cos(i*Math.PI/10),27.48+r*Math.sin(i*Math.PI/10),.23);
    for(let j=0;j<10;j++)
      m.face(trim,curve(j,5.56),curve(j,6.08),curve(j+1,6.08),curve(j+1,5.56));
    for(const t of sides)panel(m,p,x+t*5.82,22.3,.52,5.18,.23,trim);
    for(const s of sides)lancet(m,p,x+s*2.18,22.3,3.22,7.5,light,trim,.37,3);
    oculus(m,wall(x,61.5),31.28,1.55,10);
  }
  // Openwork gallery between towers, with slim recessed columns in front
  // of the blind side bays. The central arcade has real air behind it.
  for(let k=-9;k<=9;k++) {
    const x=k*2.19;
    if(Math.abs(k)>=3)lancet(m,p,x,35.6,1.65,7.8,shade,trim,.23,2);
    else for(const s of sides)m.beam(p(x+s,41.4,.39),p(x,43.9,.39),.23,trim);
    m.beam(p(x-1,35.5,.34),p(x-1,43.8,.34),.26,trim);
  }
  panel(m,p,0,20.5,42,.83,1.16,shade);
  for(let i=-23;i<=23;i++)panel(m,p,i*.9,20.4,.34,1,1.22,trim);
}

// A tapered arch with a drain on top and a curved intrados. One large
// opening flies over both side aisles, including around the curved chevet.
function buttress(m,p,apse) {
  const {face,detail,night}=m;
  const pier=apse?20.86:22.78;
  if(!detail) {
    m.beam(p(0,17,pier),p(0,30.4,7.4),.83,stone);
    m.beam(p(0,0,pier),p(0,21,pier),.89,stone);
    const apex=p(0,apse?27.7:24,pier);
    const base=[p(-.81,21,pier+.8),p(.81,21,pier+.8),p(.81,21,pier-.8),p(-.81,21,pier-.8)];
    for(let i=0;i<4;i++)face(apse?weather:lead,base[i],base[(i+1)%4],apex);
    return;
  }
  const arch=(i,a,b)=>{
    const t=i/5;
    return p(a*.52, b ? 30.9-10.25*t : 29.55-4.3*t-9.4*t**3,7.18+(pier-7.18)*t);
  };
  for(let i=0;i<5;i++) {
    const a=(s,b)=>arch(i,s,b), c=(s,b)=>arch(i+1,s,b);
    face(stone,a(1,0),a(1,1),c(1,1),c(1,0));
    face(stone,c(-1,0),c(-1,1),a(-1,1),a(-1,0));
    face(trim,a(-1,1),c(-1,1),c(1,1),a(1,1));
    face(shade,a(1,0),c(1,0),c(-1,0),a(-1,0));
  }
  const ring=(y,w,d)=>[p(-w,y,pier+d),p(w,y,pier+d),p(w,y,pier-d),p(-w,y,pier-d)];
  m.skin(ring(-4,.9,1.1),ring(20.9,.76,.93),stone);
  m.skin(ring(20.9,.92,1.03),ring(21.55,.85,1),trim);
  m.skin(ring(21.55,.66,.74),ring(apse?27.7:24,.06,.06),apse?weather:lead);
  m.beam(p(0,19.9,pier),p(0,19.7,pier+1.1),.17,night?glow(0xb9864c):shade);
}

function nave(m) {
  const {detail,face,night}=m;
  const pane=night?glow(0xd09a58):glass;
  // Draw one continuous U-shaped course so there is no end cap through
  // the curved ambulatory. Its roof follows the same radial divisions.
  const arcs=8;
  function at(i,r,y) {
    const a=i*Math.PI/arcs;
    return [r*Math.cos(a),y,choir-r*Math.sin(a)];
  }
  function course(r,y,R,Y,col) {
    for(let i=0;i<arcs;i++)face(col,at(i,r,y),at(i+1,r,y),at(i+1,R,Y),at(i,R,Y));
    for(const s of sides) {
      const i=s>0?0:arcs;
      const a=[s*r,y,49], b=[s*R,Y,49], c=at(i,r,y), d=at(i,R,Y);
      if(s>0)face(col,a,c,d,b);else face(col,c,a,b,d);
    }
  }
  course(22,-13,22,11.5,stone);
  course(22,11.5,14.4,13.3,lead);
  course(14.4,13.3,14.4,19.1,weather);
  course(14.4,19.1,7.45,21.22,lead);
  course(7.45,21.22,7.45,33,stone);
  course(7.45,33,7.66,33.42,trim);
  for(let i=0;i<arcs;i++) {
    face(lead,at(i,7.66,33.42),at(i+1,7.66,33.42),[0,45,choir]);
    if(detail)m.beam(at(i,7.66,33.42),[0,45,choir],.11,seam);
  }
  gable(m,wall(0,50),15.32,50-choir,33.42,11.58,lead);
  if(detail) {
    m.beam([0,45,choir],[0,45,50],.26,seam);
    for(let j=0;j<36;j++)for(const s of sides) {
      const z=choir+2.5*j;
      if(Math.abs(z-crossing)>7.7)face(seam,[s*7.66,33.5,z-s*.07],
        [s*7.66,33.5,z+s*.07],[0,45.08,z+s*.07],[0,45.08,z-s*.07]);
    }
  }
  function bay(p,w,round=false) {
    const upper=(x,y,d)=>p(x,y,(round?Math.cos(Math.PI/(2*arcs)):1)*7.45+d);
    const lower=(x,y,d)=>p(x,y,(round?Math.cos(Math.PI/(2*arcs)):1)*22+d);
    const gallery=(x,y,d)=>p(x,y,(round?Math.cos(Math.PI/(2*arcs)):1)*14.4+d);
    const width=round?2.39:w*.74;
    if(!detail) {
      lancet(m,upper,0,21.8,width,9.5,pane,undefined,0,1);
      panel(m,gallery,0,13.5,w*.61,4.85,.08,glass);
      for(const s of sides)lancet(m,lower,s*w*.19,2.1,w*.31,8.3,pane,undefined,0,1);
      return;
    }
    lancet(m,upper,0,21.8,width,9.5,pane,trim,round?.19:.27);
    panel(m,upper,0,21.8,.28,6.6,.15,stone);
    lancet(m,gallery,0,13.5,w*.61,4.85,glass);
    for(const s of sides)lancet(m,lower,s*w*.19,2.1,w*.31,8.3,pane,trim,.16,1);
    panel(m,upper,0,32.13,round?2.9:w,.32,.17,weather);
  }
  for(const s of sides) {
    for(const [start,end,n] of [[crossing+8,48,7],[choir,crossing-8,5]]) {
      const step=(end-start)/n;
      for(let i=0;i<n;i++) {
        const z=start+i*step;
        buttress(m,wall(0,z,s,0),i===0 && start===choir);
        bay(wall(0,z+step*.5,s,0),step);
      }
    }
  }
  for(let i=0;i<arcs;i++) {
    const p=j=>wall(0,choir,Math.cos(j*Math.PI/arcs),-Math.sin(j*Math.PI/arcs));
    if(i)buttress(m,p(i),true);
    bay(p(i+.5),8,true);
  }
}

function transept(m) {
  const {box,beam,night,detail}=m;
  box(0,-7,crossing,46.98,40.2,15.5,stone);
  gable(m,wall(23.49,crossing,1,0),15.5,46.98,33.2,11.8,lead,stone);
  for(const s of sides) {
    const p=wall(s*23.49,crossing,s,0);
    greatRose(m,p,25.25,6.55,10);
    for(const a of sides) {
      const u=a*7.15;
      m.tower(...p(u,1,-.84),1.27,32.7,.86,trim,detail?8:4);
      m.tower(...p(u,33.7,-.84),.91,9.1,.08,lead,detail?8:4);
      if(detail) {
        beam(p(u,34,.17),p(0,45.2,.17),.24,trim);
        beam(p(u,34,.16),p(u,40.6,.16),.14,stone);
      }
    }
    const light=night?glow(0xe9ab5c):glass;
    if(!detail) {
      for(let j=-5;j<=5;j++)panel(m,p,j*1.13,12.45,.78,5.32,.08,light);
      lancet(m,p,0,0,8.8,10.72,shade,trim,.43,1);
      for(const a of sides) {
        const q=wall(s*15.5,crossing+a*7.75,0,a);
        for(const u of [-3.4,0,3.4])lancet(m,q,u,21.6,2.63,9.9,light,undefined,0,1);
      }
      continue;
    }
    oculus(m,p,37.38,2.36,12);
    for(let j=-5;j<=5;j++)lancet(m,p,j*1.13,12.45,.78,5.32,light,trim,.14,1);
    for(const y of [11.6,18,32.66])beam(p(-7.5,y,.15),p(7.5,y,.15),.25,trim);
    lancet(m,p,0,0,8.8,10.72,shade,trim,.43,3);
    for(const a of sides) {
      panel(m,p,a*1.35,0,2.3,5,.24,dark);
      beam(p(a*5.1,6,.18),p(0,12.1,.18),.24,trim);
      const side=wall(s*15.5,crossing+a*7.75,0,a);
      for(const u of [-3.4,0,3.4])lancet(m,side,u,21.6,2.63,9.9,light,trim,.24);
      beam(side(-7,32.72,.1),side(7,32.72,.1),.27,trim);
    }
    for(let j=0;j<7;j++) {
      const x=s*(8.2+j*2.23);
      beam([x,33.2,crossing-7.75],[x,45,crossing],.084,seam);
      beam([x,33.2,crossing+7.75],[x,45,crossing],.084,seam);
    }
  }
}

function fleche(m) {
  const {tower,beam,night,detail}=m;
  const z=crossing, patina=0x66a795;
  const edge=night?glow(0xe5b16c):seam;
  tower(0,39,z,4.32,7,3.75,lead,8);
  tower(0,46,z,3.04,11.3,2.6,night&&!detail?glow(0x86694a):glass,8);
  tower(0,57.3,z,2.8,6,2.4,lead,8);
  tower(0,63.3,z,2.44,29.4,.14,lead,8);
  tower(0,92.7,z,.19,3.3,.11,night?glow(0xffcb62):0xc79e4c,6);
  if(!detail) {
    for(const [y,r] of [[46,4],[57.25,3.54],[63,2.9]])tower(0,y,z,r,.49,r*.93,seam,8);
    return;
  }
  beam([-.81,94.4,z],[.81,94.4,z],.088,edge);
  for(const [y,r] of [[46,4],[52,3.92],[57.25,3.54],[63,2.9],[72,1.99],[84,1.03]])tower(0,y,z,r,.46,r*.93,seam,8);
  for(let i=0;i<8;i++) {
    const pt=(r,y)=>[r*Math.sin(tau*i/8),y,z+r*Math.cos(tau*i/8)];
    beam(pt(3.74,45),pt(2.95,57),.35,edge);
    tower(...pt(3,56),.54,9,.08,lead,5);
    beam(pt(2.43,63.3),pt(.14,92.7),.13,seam);
    if(i%2) {
      beam(pt(3.6,47.7),pt(11,38.8),.45,lead);
      for(let k=0;k<3;k++) {
        const r=5+k*2.12, y=46-k*2.5;
        tower(...pt(r,y),.62,2.55,.4,patina,5);
        tower(...pt(r,y+2.55),.38,.65,.23,patina,5);
      }
    }
  }
}

export function notreDame(m) {
  // Pools of warm white light above the portals and at the bell gallery.
  // The louvres and lead terraces stay dark against the illuminated stone.
  m.floodlight(0xffead9,(code,x,y,z)=>{
    if(code===lead||code===seam)return .06+.33*Math.min(1,Math.max(0,(y-44)/12));
    if(code!==stone&&code!==trim&&code!==weather&&code!==shade)return 0;
    const west=Math.min(1,Math.max(0,(z-33)/18));
    const band=Math.max(0,1-Math.abs(y-36)/31);
    const pier=Math.abs(Math.abs(x)-14)<4?.92:1.08;
    return (code===trim?1:code===shade?.38:.85)*(.21+west*(.19+.77*band)*pier);
  });
  west(m);
  nave(m);
  transept(m);
  fleche(m);
}
