// Brussels: Atomium, Town Hall, Cinquantenaire, basilica of Koekelberg,
// Palace of Justice. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, lathe, lot, pane, panel, pipe, prism, quadriga, saddle, shell, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const euville=0xd3c7ae, light=0xe4dbc6, grey=0xb3aa9a, slate=0x5a636c, dark=0x34363a, blue=0x7c8287, verdigris=0x82ad97, patina=0xa1c6b2, bronze=0x5c7a6b;

/** Centres of the nine spheres: a cube of 47 m on its corner. */
export function atoms() {
  const R=47*Math.SQRT2/Math.sqrt(3),step=47/Math.sqrt(3),low=93-3*step;
  const ring=(y,turn)=>[0,1,2].map(i=>{const a=(turn+120*i)*Math.PI/180;return [R*Math.sin(a),y,R*Math.cos(a)];});
  return [[0,low,0],...ring(low+step,75),...ring(low+2*step,15),[0,93,0],[0,93-1.5*step,0]];
}

export function atomium(m) {
  const {face,beam,box,detail,night}=m, steel=0xaeb7bd, frame=0x7f8a92;
  if(night)m.floodlight(0xdfe8ff,(code,x,y)=>.3);
  const c=atoms(),n=detail?24:12,rows=detail?12:6,r=9;
  // Polished plates mirror the sky above and the park below.
  const mirror=[0x59655f,0x6f7a76,0x93a0a5,0xc3d0d6,0xdbe6ea,0xb4c9d6,0x9dbad0];
  c.forEach(([x,y,z],k)=>{
    const at=(i,j,o=0)=>{const t=Math.PI*(j/rows-.5),a=i*tau/n;return [x+(r+o)*Math.cos(t)*Math.sin(a),y+(r+o)*Math.sin(t),z+(r+o)*Math.cos(t)*Math.cos(a)];};
    for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
      // Far away the lamps are spots of the shell itself.
      const col=night&&!detail&&(i+2*j)%4===0?glow(0x9ba4b4):mirror[Math.min(6,Math.floor(j/rows*7+((i*5+j*3+k)%4===0?.6:0)))];
      if(j===0)face(col,at(i,0),at(i+1,1),at(i,1));
      else if(j===rows-1)face(col,at(i,j),at(i+1,j),at(0,rows));
      else face(col,at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
    }
    if(!detail)return;
    for(let i=0;i<n;i+=2) {
      const q=(u,v)=>at(i+u,rows/2+v,.06);
      face(night&&i%4?glow(0xffd9a0):0x3a474f,q(.25,-.3),q(.75,-.3),q(.75,.3),q(.25,.3));
    }
    // Lamps along three great circles, flat on the shell.
    for(let g=0;g<3;g++)for(let i=0;i<24;i++) {
      const t=i*tau/24,b=g*Math.PI/3,out=[Math.cos(t)*Math.sin(b),Math.sin(t),Math.cos(t)*Math.cos(b)];
      const up=[-Math.sin(t)*Math.sin(b),Math.cos(t),-Math.sin(t)*Math.cos(b)],side=[Math.cos(b),0,-Math.sin(b)];
      const q=(u,v)=>[x,y,z].map((o,k)=>o+(r+.12)*out[k]+.3*(u*side[k]+v*up[k]));
      face(night?glow(0xf3f7ff):0xe6ebee,q(-1,-1),q(1,-1),q(1,1),q(-1,1));
    }
  });
  // Twelve edges of the cube, and eight tubes from the middle sphere.
  const mid=c[8],join=(a,b,w)=>{
    const d=Math.hypot(...a.map((v,i)=>b[i]-v)),k=(r-.4)/d,p=a.map((v,i)=>v+(b[i]-v)*k),q=a.map((v,i)=>b[i]+(v-b[i])*k);
    pipe(m,p,q,w,steel,detail?10:6);
  };
  for(let i=0;i<8;i++) {
    join(c[i],mid,1.65);
    for(let j=i+1;j<8;j++)if(Math.abs(Math.hypot(...c[i].map((v,k)=>c[j][k]-v))-47)<.1)join(c[i],c[j],1.45);
  }
  // Pairs of legs under the three lower spheres, stairs on one of them.
  for(let i=1;i<4;i++) {
    const [x,y,z]=c[i],a=Math.atan2(x,z),out=[Math.sin(a),Math.cos(a)];
    for(const s of sides) {
      const foot=[x+out[0]*3+s*out[1]*9,-3,z+out[1]*3-s*out[0]*9];
      pipe(m,foot,[x+s*out[1]*2,y-r+.4,z-s*out[0]*2],.75,frame,detail?8:5,.6);
    }
    box(x+out[0]*3,-3,z+out[1]*3,4,3.4,4,0x9b9a95);
  }
  // Round pavilion at the foot.
  lathe(m,0,0,[[-4,12.9],[.6,12.9,0x9b9a95],[.6,11.6,0x9b9a95],[4,11.6,night?glow(0xffe3b0):0x4b5a63],[4,13,steel],[4.7,13,steel],[5.2,4,0x8c969c]],detail?32:14);
  beam([0,101.6,0],[0,104,0],.12,frame);
}

const hall={
  front:[[-32.2,-1.9],[-29.4,-15.6],[28.8,-15.6],[31.2,-15.6],[29.2,8],[28.4,18.8],[9,18.6],[11,-1.9]],
  rear:[[-37.4,25],[-32.4,-1.2],[-22.6,-1.4],[-25,14.6],[-20,17.4],[8.7,21.6],[9,19.2],[28,19.4],[26.8,34.6]],
};
// The front on the Grand-Place is -Z. Seen from there
// ten bays stand left of the tower and six wider ones on the right.
export function brusselsTownHall(m) {
  const {box,beam,detail}=m, stone=0xc9c0ae, pale=0xe2dac8, roof=0x565f69, gold=gilt(m);
  wash(m,[dark,roof],.7,0xffe4bb,.002);
  // Rear building of the eighteenth century around a court.
  lot(m,hall.rear,-4,13.6,0xc7b9a0,roof,{rows:[[1.4,3.4],[7,4]],trim:pale,lip:.25,size:.4,bay:4});
  // Gothic front: arcade, two rows of windows, parapet and steep roof.
  box(1,-4,-8.8,59.6,23.6,13.4,stone);
  box(20,-4,6,19,23.6,25.6,stone);
  const p=wall(0,-15.5,0,-1);
  for(let i=0;i<16;i++) {
    const left=i<10,pitch=left?2.46:3.76,u=left?-29.2+(i+.5)*pitch:5.4+(i-9.5)*pitch;
    if(!detail){if(i%2)for(const [y,h] of [[.4,5],[8,3.6],[13.6,4.2]])panel(m,p,u,y,pitch*1.12,h,.12,y<1?dark:pane(m,p,u,y));continue;}
    m.arch(...p(u,.1,.08),angle(p),pitch*.76,5.4,dark,pale);
    panel(m,p,u,6.6,pitch,1.1,.3,pale);
    for(const [y,h] of [[8.2,3.8],[13.6,4.6]]) {
      panel(m,p,u,y,pitch*.6,h,.1,pane(m,p,u,y));
      panel(m,p,u,y,.2,h,.2,pale);
      panel(m,p,u,y+h*.55,pitch*.6,.2,.2,pale);
    }
    panel(m,p,u+pitch/2,6.8,.5,12.6,.35,pale);
    if(i%2)figure(m,...p(u+pitch/2,11.8,.7),1.8,pale);
  }
  for(const [q,w,x] of [[wall(29.8,6,1,0),24,0],[wall(20,19,0,1),17,0],[wall(-28.9,-8.8,-1,0),12,0]])
    windows(m,q,{x,w,n:Math.round(w/3.6),rows:[[1.4,3.8],[8,3.8],[13.6,4.4]],size:.5,trim:pale});
  if(detail)for(let i=0;i<30;i++) {
    const x=-28+i*1.98;
    if(Math.abs(x+.4)>5)box(x,19.6,-15.3,1.05,1.4,.5,pale);
  }
  hip(m,1,-8.8,58.4,12.4,19.6,12.6,roof,5.8);
  hip(m,20,7,18,24,19.6,12.6,roof,8.4);
  if(detail)for(let r=0;r<3;r++)for(let i=0;i<14-r;i++) {
    // Small dormers in three rows on the slope towards the square.
    const x=-26.5+r*1.6+i*3.9,y=21.4+r*3.4,z=-15+(y-19.6)*.46;
    if(Math.abs(x+.4)<5.6)continue;
    box(x,y,z+.7,1.1,1.5,1.6,pale);
    hip(m,x,z+.7,1.4,1.9,y+1.5,1.3,roof,.66);
    panel(m,wall(x,z-.1,0,-1),0,y+.3,.6,.9,.04,dark);
  }
  for(const [x,z] of [[-28.8,-15.2],[30.6,-15.2]]) {
    lathe(m,x,z,[[5,.4],[7,1.7,pale],[20.6,1.7,stone],[21,2.1,pale],[24.4,1.8,pale]],8);
    spire(m,x,z,24.4,1.8,8,pale,8,gold);
  }
  // Tower: square to the ridge of the roof, then an open octagon.
  const x=-.4,z=-12.4;
  box(x,-4,z,9.4,41,9.4,stone);
  for(const [q] of walls(x,z,9.4,9.4)) {
    const front=q(0,0)[2]<z-4;
    if(front) {
      if(detail)m.arch(...q(0,.1,.1),angle(q),3.6,6.6,dark,pale);
      else panel(m,q,0,.1,3.4,6,.12,dark);
      for(const [y,h] of [[8.2,3.8],[13.8,4.4]])panel(m,q,0,y,3.4,h,.15,pane(m,q,0,y));
    }
    for(const y of [20.6,28.6])for(const s of sides)if(detail)m.arch(...q(s*1.9,y,.1),angle(q),1.7,6.4,dark,pale);
      else if(s>0)panel(m,q,0,y,4,6,.12,dark);
    if(detail)for(const s of sides)beam(q(s*4.5,0,.2),q(s*4.5,37,.2),.45,pale);
  }
  box(x,36.6,z,10.6,1,10.6,pale);
  for(const a of sides)for(const b of sides) {
    lathe(m,x+a*4.4,z+b*4.4,[[37.6,1.2],[45,1,pale],[45.5,1.3,pale]],6);
    spire(m,x+a*4.4,z+b*4.4,45.5,1.1,7,pale,6,gold);
  }
  const stage=(y,h,r,next)=>{
    lathe(m,x,z,[[y,r*.72],[y+h,r*.7,dark]],8,false);
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a);
      pipe(m,[x+r*s,y,z+r*c],[x+r*.94*s,y+h,z+r*.94*c],r*.13,stone,detail?6:4);
      const t=i*tau/8,q=wall(x+r*.86*Math.sin(t),z+r*.86*Math.cos(t),Math.sin(t),Math.cos(t));
      if(detail) {
        const w=r*.36;
        for(const k of sides)beam(q(k*w,y+h*.72,0),q(0,y+h*.96,0),.17,pale);
        beam(q(0,y,0),q(0,y+h*.9,0),.13,pale);
        beam(q(-w*1.05,y+h*.4,0),q(w*1.05,y+h*.4,0),.13,pale);
        spire(m,x+r*s,z+r*c,y+h,r*.13,3.4,pale,4,pale);
      }
    }
    lathe(m,x,z,[[y+h-.3,r*.98],[y+h,r*1.08,pale],[y+h+.8,r*1.08,pale],[y+h+.8,next,pale]],8,false);
  };
  stage(37.6,12.4,4.3,3.6);
  stage(50.8,11.6,3.7,3.1);
  stage(63.2,8.6,3.1,2.4);
  // Pierced spire below Saint Michael.
  lathe(m,x,z,[[72.6,2.3],[90,.4,0xa69d8d],[90.4,.8,gold],[90.8,.5,gold]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8;
    beam([x+2.4*Math.sin(a),72.6,z+2.4*Math.cos(a)],[x+.4*Math.sin(a),90,z+.4*Math.cos(a)],.16,pale);
    for(let j=1;j<6;j++){const k=2.4-j*.34;beam([x+k*Math.sin(a),72.6+j*2.95,z+k*Math.cos(a)],[x+k*Math.sin(a+tau/8),72.6+j*2.95,z+k*Math.cos(a+tau/8)],.12,pale);}
  }
  figure(m,x,90.6,z,3.8,gold);
  beam([x+.7,92.4,z],[x+1.1,96,z],.12,gold);
  for(const s of sides)m.face(gold,...(s>0?[[x,93.6,z+.3],[x+1.5,94.4,z+.5],[x+.5,92.2,z+.4]]:[[x,93.6,z+.3],[x-.5,92.2,z+.4],[x-1.5,94.4,z+.5]]));
}

// The north hall half a metre inside the surveyed walls: the hall behind
// shares them. The south hall, Autoworld, ends the other quarter circle.
const museum=[[57.7,32.4],[78.3,14.2],[85.6,14.3],[85.6,-9.1],[66.7,-7.5],[58.3,-15.9],[42.8,-26],[42.4,-35.2],[6.6,-35.5],[6.9,-44.5],[-16.5,-46.7],[-17.8,-43.3],[-69.5,-43.3],[-69.5,-46.5],[-84.2,-46.5],
  [-86,-36.4],[-81.1,-35.2],[-80.8,-5.4],[-85.5,-3.9],[-85.6,4.4],[-70.3,6.1],[-69,2.8],[-16.7,2.5],[-5.5,9.9],[-2.2,9.7],[-0.4,-9],[20.9,-5.3],[39.3,5.2],[50,17.1],[57.4,31.2]];
const autoworld=[[-52,62],[-69,61],[-69,64],[-120,65],[-120,62],[-136,62],[-136,75],[-140,76],[-139,101],[-136,102],[-136,116],[-121,115],[-120,112],[-68,113],[-68,115],[-54,115]];
// Three passages between the city, -X, and the Avenue de Tervueren, +X.
export function cinquantenaire(m) {
  const {box,beam,face,detail}=m;
  wash(m,[dark,slate,bronze],.62,0xffe2b4,.003);
  const half=20.2,open=4.3,centres=[-12.6,0,12.6];
  for(const z of [-18.6,-6.3,6.3,18.6]) {
    const w=Math.abs(z)>9?3.4:4;
    box(0,-4,z,14,29,w,euville);
    for(const s of sides)for(const k of sides) {
      const u=z+k*(w/2-.85)*(Math.abs(z)>9?1:1.02);
      box(s*7.8,-4,u,2.2,6.4,1.7,light);
      column(m,s*7.9,2.4,u,.72,16.6,euville,light,detail?8:4);
      box(s*7.7,19,u,2.1,1.6,1.8,light);
    }
    for(const s of sides)figure(m,s*7.6,25.8,z,4,light);
  }
  // Round heads of the passages.
  const n=detail?10:6,spring=12.4;
  for(const z of centres)for(let i=0;i<n;i++) {
    const at=(j,s,x=7)=>[s*x,spring+open*1.02*Math.sin(j*Math.PI/n),z+open*1.02*Math.cos(j*Math.PI/n)];
    for(const s of sides) {
      // The beam above hides the upper edge.
      const a=at(i,s),b=at(i+1,s),q=[a,b,[b[0],21,b[2]],[a[0],21,a[2]]];
      face(euville,...(s>0?q:q.reverse()));
      if(detail)beam(at(i,s,7.15),at(i+1,s,7.15),.42,light);
    }
    face(grey,at(i,-1),at(i+1,-1),at(i+1,1),at(i,1));
  }
  for(const z of centres)for(const s of sides)box(0,-4,z+s*(open+.35),13.8,spring+4,.6,euville);
  box(0,20.6,0,15.4,1.6,half*2+.8,light);
  box(0,22.2,0,14,2.4,half*2,euville);
  box(0,24.6,0,16.6,1.2,half*2+1.6,light);
  // Attic with the inscription, then the plinth of the quadriga.
  box(0,25.8,0,12.4,7.4,half*2-2.4,euville);
  box(0,33.2,0,13.4,1,half*2-1.4,light);
  if(detail)for(const s of sides) {
    const p=wall(s*6.2,0,s,0);
    panel(m,p,0,27.2,22,4.6,.12,light);
    for(let i=0;i<3;i++)for(let k=0;k<18;k++)if((k*7+i*5)%6)panel(m,p,(k-8.5)*1.12,28+i*1.15,.62,.7,.2,0x7a6a4c);
    for(const k of sides)panel(m,p,k*15.4,27,5,5,.25,grey);
  }
  box(0,34.2,0,10,2.6,12,euville);
  box(0,36.8,0,10.8,.6,12.8,light);
  quadriga(m,[-.5,37.4,0],-Math.PI/2,1.4,bronze);
  // Museum halls behind the colonnades.
  for(const hall of [museum.map(([x,z])=>[x-52.2,z-67.5]),autoworld])lot(m,hall,-4,15,euville,slate,{rows:[[2,8]],trim:light,lip:.4,size:.4,bay:5.4,shape:'round'});
  // Quarter circles of columns towards the city, closed by the halls.
  for(const s of sides) {
    const cz=s*15.4,r0=48.6,r1=59.8,k=detail?16:6,x0=-52.2;
    const at=(i,r,y)=>{const a=Math.PI/2-(i/k)*1.27-.29;return [x0+r*Math.sin(a),y,cz+s*r*Math.cos(a)];};
    const put=(col,...q)=>face(col,...(s>0?q:q.reverse())),turn=(col,...q)=>put(col,...q.reverse());
    for(let i=0;i<k;i++) {
      const j=i+1;
      put(slate,at(i,r0,15),at(j,r0,15),at(j,r1,15),at(i,r1,15));
      turn(euville,at(j,r0,11.4),at(i,r0,11.4),at(i,r0,15),at(j,r0,15));
      turn(euville,at(i,r1,11.4),at(j,r1,11.4),at(j,r1,15),at(i,r1,15));
      turn(grey,at(i,r1,11.4),at(i,r0,11.4),at(j,r0,11.4),at(j,r1,11.4));
      // Wall in the middle of the double colonnade.
      turn(grey,at(j,54,-3),at(i,54,-3),at(i,54,11.4),at(j,54,11.4));
      turn(grey,at(i,54.6,-3),at(j,54.6,-3),at(j,54.6,11.4),at(i,54.6,11.4));
      turn(light,at(j,r0-.3,-3),at(i,r0-.3,-3),at(i,r0-.3,1.2),at(j,r0-.3,1.2));
      turn(light,at(j,r0-.3,1.2),at(i,r0-.3,1.2),at(i,54,1.2),at(j,54,1.2));
      if(detail)for(const [r,v] of [[r0,14.6],[r0,11.3],[r1,14.6]])beam(at(i,r,v),at(j,r,v),.3,light);
    }
    put(euville,at(0,r1,11.4),at(0,r0,11.4),at(0,r0,15),at(0,r1,15));
    turn(euville,at(k,r1,11.4),at(k,r0,11.4),at(k,r0,15),at(k,r1,15));
    for(let i=0;i<=k;i+=detail?.5:1) {
      const [x,,z]=at(i,r0+1.2,0);
      column(m,x,1.2,z,.62,10.2,euville,light,detail?6:4);
    }
    box(-3.2,-4,s*24.6,14,17,8.4,euville);
    box(-3.2,13,s*24.6,14.8,1.2,9,light);
  }
}

// The entrance is at +X, towards the Parc Elisabeth.
export function koekelberg(m) {
  const {box,beam,face,detail}=m, brick=0x8a6a50, buff=0xc9b48e, stone=0xd8cdb4, copper=0x7fb39b, trim=0xa7cdb9;
  wash(m,[dark],.6,0xffdcae,.002);
  const cx=-9.6;
  const style={trim:buff,lip:.4,size:.42,bay:6,rows:[[4,7],[15,8]]};
  // Nave and choir with lower aisles.
  block(m,27,0,70,24,-6,30,brick,{...style,rows:[[19,8.4]],cornice:buff,only:[0,2]});
  saddle(m,27,0,70,24,30,7.4,'x',copper,stone);
  block(m,-38,0,56,24,-6,30,brick,{...style,rows:[[19,8.4]],cornice:buff,only:[0,2]});
  saddle(m,-38,0,56,24,30,7.4,'x',copper,brick);
  for(const s of sides) {
    block(m,31,s*15.4,42,7.6,-6,16,brick,{...style,rows:[[4,8]],cornice:buff,only:[s>0?0:2]});
    block(m,-45,s*15.4,30,7.6,-6,16,brick,{...style,rows:[[4,8]],cornice:buff,only:[s>0?0:2]});
    for(const x of [31,-45]) {
      const w=x>0?42:30,q=[[x-w/2,16.4,s*19.4],[x+w/2,16.4,s*19.4],[x+w/2,19,s*12],[x-w/2,19,s*12]];
      face(copper,...(s>0?q:q.reverse()));
    }
  }
  // Round apse, transept ends and the ring of chapels.
  const apse=(x,z,r,top,h)=>{
    const n=detail?20:8;
    lathe(m,x,z,detail?[[-6,r],[top-1.4,r,brick],[top-1.4,r+.5,buff],[top,r+.5,buff]]:[[-6,r],[top,r,brick]],n);
    shell(m,x,z,top,r,h,copper,{n,rows:detail?5:2,rib:trim});
    for(let i=0;i<n;i++) {
      const a=(i+.5)*tau/n,s=Math.sin(a),c=Math.cos(a),q=wall(x+r*Math.cos(Math.PI/n)*s,z+r*Math.cos(Math.PI/n)*c,s,c);
      panel(m,q,0,top*.42,r*.13,top*.42,.12,pane(m,q,0,4));
    }
  };
  apse(-62,0,16,17,4);
  apse(-61,0,11.6,29,6.6);
  for(const s of sides) {
    block(m,cx,s*26,36,28,-6,30,brick,{...style,rows:[[6,8],[18,8.4]],cornice:buff,only:[1,3]});
    saddle(m,cx,s*26,24,30,30,7.4,'z',copper,brick);
    apse(cx,s*40,13.6,22,5);
    for(const k of sides)apse(cx+k*13.4,s*42,5.4,15,2.6);
    // Slim towers beside the entrance.
    const x=56.2,z=s*14.6;
    block(m,x,z,10.4,10.4,-6,40,brick,{rows:[[6,7],[18,8],[31,9]],size:.34,trim:buff,bay:8.4});
    for(const a of sides)for(const b of sides)box(x+a*4.9,-6,z+b*4.9,1.6,47,1.6,buff,1.2,1.2);
    // White lantern in three steps below a small copper cap.
    box(x,40,z,11.4,1,11.4,stone);
    block(m,x,z,8.6,8.6,41,48.6,stone,{rows:[[42,5.4]],size:.6,bay:2.6,day:dark});
    box(x,48.6,z,9.2,.6,9.2,buff);
    block(m,x,z,7,7,49.2,55.4,stone,{rows:[[50,4.4]],size:.6,bay:2.2,day:dark});
    box(x,55.4,z,7.6,.6,7.6,buff);
    box(x,56,z,5.4,4,5.4,stone);
    shell(m,x,z,60,3,3.4,copper,{n:8,rows:3,rib:trim});
    lathe(m,x,z,[[63.2,.5],[65,.1,gilt(m)]],6);
  }
  // Entrance front: a stone gable with one great window, and before it a
  // low porch on half an octagon with three wide arches.
  const p=wall(62,0,1,0);
  box(61.4,-6,0,2,36,18.8,stone);
  if(detail)m.arch(...wall(62.4,0,1,0)(0,17,.1),angle(p),9,12.4,pane(m,p,0,18),buff);
  else panel(m,wall(62.4,0,1,0),0,17,8.4,11.6,.12,pane(m,p,0,18));
  prism(m,[[62,-10.5],[71,-10.5],[77.4,-4.6],[77.4,4.6],[71,10.5],[62,10.5]],-6,15,stone);
  prism(m,[[62,-11],[71.2,-11],[78,-4.8],[78,4.8],[71.2,11],[62,11]],15,16.2,buff,copper);
  for(const [x,z,nx,nz] of [[77.4,0,1,0],[74.2,7.55,.678,.735],[74.2,-7.55,.678,-.735]]) {
    const q=wall(x,z,nx,nz);
    if(detail)m.arch(...q(0,.2,.1),angle(q),6,12,dark,buff);else panel(m,q,0,.2,5.6,11,.12,dark);
  }
  if(detail)for(const s of sides)for(const [x,z] of [[76.4,4.4],[70.6,9.8]])figure(m,x,16.2,s*z,4,bronze);
  for(let i=0;i<4;i++)box(77.9+i*.9,-6,0,.9,7.4-i*.4,18,stone);
  // Crossing: square base, drum and copper dome.
  block(m,cx,0,40,40,-6,38,brick,{rows:[[32,4]],size:.5,bay:4,trim:buff,cornice:stone});
  const n=detail?32:16;
  lathe(m,cx,0,[[38,18.4],[43,18.4,brick],[43.8,19,stone],[43.8,16.8,stone],[57,16.6,brick],[57.8,17.8,stone],[59,17.8,buff],[59,16.4,stone]],n,false);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,s=Math.sin(a),c=Math.cos(a),q=wall(cx+16.6*s,16.6*c,s,c);
    if(detail) {
      m.arch(...q(0,45.6,.12),a,3.6,9.6,pane(m,q,0,46),buff);
      const [bx,,bz]=q(3.2,0,.7);
      box(bx,43.8,bz,1.3,14.4,1.3,buff);
    } else if(i%2)panel(m,q,0,45.6,5,9.4,.2,pane(m,q,0,46));
  }
  const top=shell(m,cx,0,59,16.4,19.4,copper,{n,rib:trim,ribs:2,top:.86});
  lathe(m,cx,0,[[78.4,top],[79,4.4,stone],[79.8,4.4,stone],[79.8,2.9,buff],[84.4,2.8,buff],[85,3.6,stone],[85.6,3,copper],[87,.6,copper],[87.4,.2,gilt(m)]],detail?12:8);
  beam([cx,87,0],[cx,92,0],.22,gilt(m));
  beam([cx,90.2,-1.3],[cx,90.2,1.3],.22,gilt(m));
}

const court=[[-65.6,-47.6],[-65.6,-92.9],[-36.7,-92.9],[-36.4,-67.1],[44.8,-67.1],[44.8,-92.3],[73.8,-92.3],[73.8,-46.5],[75.9,-46.5],[75.9,-25],[83,-24.6],[83,14.8],[76.3,15],[76.3,36.7],[74.6,36.8],[74.6,76.8],[50.6,76.8],[50.6,91.6],[-33.1,91.4],[-41.9,86],[-41,76.1],[-50.6,76.1],[-65,59.8],[-65,36],[-69.8,36],[-69.8,15],[-82.8,14],[-82.8,-25.4],[-70,-26.9],[-70,-47.6]];
// The portico on the Place Poelaert looks along -Z.
export function justicePalace(m) {
  const {box,beam,detail}=m, stone=0xb9ae9b, pale=0xd2c8b4, gold=m.night?glow(0xf2c060):0xd8a83c, roof=0x6b7278, tin=0x98a3aa;
  wash(m,[dark,roof,tin],.6,0xffe0b2,.002);
  const rows=[[1.4,5],[9.4,6.4]];
  lot(m,court,-16,19,stone,roof,{rows,trim:pale,lip:.35,size:.34,bay:6,shortest:7});
  // Upper storeys, set back all round.
  block(m,4.3,6,132,60,19,27,stone,{rows:[[20.6,4.4]],trim:pale,size:.36,bay:5.4,cornice:pale});
  block(m,4.3,2,72,120,19,29,stone,{rows:[[21,5]],trim:pale,size:.36,bay:5.4,cornice:pale});
  // Low metal roofs round the tower, and the shafts of the inner courts.
  for(const s of sides) {
    hip(m,4.3+s*51,6,29,58,27,3.6,tin,13.6);
    hip(m,4.3+s*29.6,-7.5,11.6,45,29,2.6,tin,5.4);
    hip(m,4.3+s*20.4,39,30,44,29,3.6,tin,14);
    box(4.3+s*20.4,29,-34.6,18,.12,6,dark);
  }
  hip(m,4.3,-47.6,70,19,29,3,tin,9);
  box(4.3,29,39,7,.12,34,dark);
  for(const s of sides)for(const z of [-79.8,64]) {
    const x=4.3+s*(z<0?55:46);
    block(m,x,z,z<0?26:20,z<0?24:20,19,28,stone,{rows:[[20.8,4.8]],trim:pale,size:.4,bay:5,cornice:pale});
    saddle(m,x,z,z<0?26:20,z<0?24:20,28,4.6,'z',roof,pale);
    if(detail)for(const k of sides)figure(m,x+k*10,28.4,z+(z<0?-11:9),4,bronze);
  }
  // Open porch: a great doorway between two rows of columns.
  const p=wall(4.3,-67.1,0,-1);
  box(4.3,-16,-70.4,30,49,7,stone);
  for(const s of sides) {
    for(let i=0;i<4;i++)column(m,4.3+s*(18.6+i*5.4),1.4,-71.6,1.15,16.4,stone,pale,detail?10:4);
    box(4.3+s*26.6,-16,-71.4,22,17.4,5.4,pale);
    box(4.3+s*26.6,17.8,-70.6,22.6,3.4,7,pale);
    if(detail)figure(m,4.3+s*12.6,33.4,-72,5,bronze);
  }
  box(4.3,-8,-79,26,8.6,18,pale);
  if(detail)for(let i=0;i<8;i++)box(4.3,-8,-88.5-i*.9,26,8.2-i*.9,.9,pale);
  panel(m,p,0,.6,11,23,6.95,dark);
  if(detail) {
    m.arch(...p(0,.6,7.05),angle(p),13,25,dark,pale);
    for(const s of sides)column(m,4.3+s*9.6,.6,-74.6,1.3,22,stone,pale,10);
  }
  box(4.3,24.6,-71.6,31.6,3,8.4,pale);
  saddle(m,4.3,-70.4,31,8,33,6,'z',roof,pale);
  // Square stages below the round colonnade.
  const x=1.3,z=-7.5;
  block(m,x,z,46,46,29,41,stone,{rows:[[31.6,6]],trim:pale,size:.4,bay:6.4,cornice:pale,out:1});
  for(const a of sides)for(const b of sides) {
    box(x+a*18.6,41,z+b*18.6,7,6,7,stone,6,6);
    box(x+a*18.6,47,z+b*18.6,7,.8,7,pale);
    figure(m,x+a*18.6,47.8,z+b*18.6,6,bronze);
  }
  block(m,x,z,32,32,41,60,stone,{rows:[],cornice:pale,out:1});
  for(const [q] of walls(x,z,32,32)) {
    for(let i=0;i<8;i++)if(detail||i%2)column(m,...(([a,,b])=>[a,43,b])(q((i-3.5)*4,0,1.2)),.75,14.6,stone,pale,detail?8:4);
    for(let i=0;i<7;i++)if(detail)panel(m,q,(i-3)*4,45,1.8,9.6,.1,dark);
    box(...q(0,57.6,.5),q(1,0)[0]-q(0,0)[0]?35:3.4,1.6,q(1,0)[0]-q(0,0)[0]?3.4:35,pale);
  }
  const n=detail?24:12, umber=0x40342e;
  lathe(m,x,z,[[60,14.4],[66.2,14.4,stone],[67,15,pale],[67,10.4,pale],[75.5,10.4,0x8f8678],[75.5,13.4,pale],[77.2,13.4,pale],[77.7,14,pale],[78.2,14,pale],[78.2,10.8,pale],[79.4,10.8,gold],[79.4,10.5,umber],[81.8,10.4,umber],[82.9,10.8,gold]],n);
  for(let i=0;i<16;i++) {
    const a=i*tau/16;
    if(detail||i%2)column(m,x+12.4*Math.sin(a),67,z+12.4*Math.cos(a),.7,8.5,stone,pale,detail?8:4);
    if(detail&&i%4===2)figure(m,x+12.6*Math.sin(a),78.2,z+12.6*Math.cos(a),4.6,bronze);
  }
  const top=shell(m,x,z,82.9,10.4,10.4,umber,{n,rows:detail?6:3,rib:gold,ribs:1,top:.8});
  lathe(m,x,z,[[93.2,top],[94,3.7,gold],[94.6,2.3,gold],[98,2.1,gold],[98.6,2.9,gold],[100,1.6,gold],[101.4,.6,gold],[101.8,.3,gold]],detail?12:8);
  beam([x,101.6,z],[x,105,z],.2,gold);
}
