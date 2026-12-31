// Berlin: Brandenburg Gate, Reichstag, television tower, cathedral, Victory
// Column. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, lathe, pane, panel, quadriga, saddle, shell, sides, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const sand=0xd9ccb2, pale=0xe8dec8, shade=0xb9ab91, dark=0x46413b, slab=0xa9a193;
const verdigris=0x7fae9d, patina=0x9cc4b4, bronze=0x5f8577;

// -Z is Pariser Platz. The quadriga drives into the city.
export function brandenburg(m) {
  const {box,detail}=m, sand=0xb8a98d, pale=0xc9bb9f, shade=0x9c8f76;
  wash(m,[dark,bronze,0x8c9488],.8,0xffdfae,.002);
  box(0,-6,0,34.6,6.5,13.6,slab);
  // Six cross walls with a column at either end carry the beams.
  const line=[3.69,9.22,14.75];
  for(const s of sides)for(const u of line) {
    const x=s*u;
    box(x,.5,0,1.5,13,8.2,shade);
    for(const t of sides) {
      if(detail) {
        const n=20,ring=(y,r)=>Array.from({length:n},(_,i)=>[x+r*(i%2?.93:1)*Math.sin(i*tau/n),y,t*5+r*(i%2?.93:1)*Math.cos(i*tau/n)]);
        lathe(m,x,t*5,[[.5,1.12],[.95,1.12,pale],[1.1,.9,pale]],12,false);
        m.skin(ring(1.05,.865),ring(12.6,.74),sand,false);
        lathe(m,x,t*5,[[12.6,.78],[13,1.05,pale]],12,false);
        box(x,13,t*5,2.15,.5,2.15,pale);
      } else column(m,x,.5,t*5,.87,13,sand);
    }
  }
  box(0,13.5,0,32.6,2.6,12,sand);
  box(0,16.1,0,34,.9,12.9,pale);
  if(detail)for(const t of sides) {
    const p=wall(0,t*6,0,t);
    // Triglyphs beside sixteen metopes.
    for(let i=0;i<=16;i++)panel(m,p,-15.8+i*1.975,14.5,.62,1.5,.12,pale);
    for(let i=0;i<16;i++)panel(m,p,-14.81+i*1.975,14.62,1,1.2,.06,shade);
  }
  box(0,17,0,24,1.5,6.6,sand);
  box(0,18.5,0,17,.9,6.2,sand);
  box(0,17,0,9.6,3.3,12,sand);
  box(0,20,0,10.2,.45,12.5,pale);
  if(detail)for(const t of sides)panel(m,wall(0,t*6,0,t),0,17.5,8.2,2.2,.08,shade);
  // Quadriga: four horses, the chariot and Victoria with her staff.
  box(0,20.45,.4,6,.7,6,shade);
  quadriga(m,[0,21.1,-.4],Math.PI,.9,bronze);
  // The two lodges stand forward, each like a small temple. Behind them an
  // open hall of columns joins the gate.
  for(const s of sides) {
    const x=s*25.6;
    box(s*24.9,-5,-.2,15.8,5.5,10.6,slab);
    box(s*24.9,9.4,-.2,15.8,1.8,10.6,sand);
    box(s*24.9,11.2,-.2,16.4,.5,11.2,pale);
    hip(m,s*24.9,-.2,15.8,10.6,11.7,.9,0x8c9488,4);
    for(const t of sides)for(let i=0;i<5;i++)if(detail||i%2===0)column(m,s*(18.3+i*3.3),.5,-.2+t*4.5,.55,8.9,sand,pale,8);
    box(x,-5,-14.6,12.2,5.5,17.8,slab);
    box(x,.5,-14.2,7.8,9.6,13.4,shade);
    box(x,9.4,-14.6,11.6,1.7,17.2,sand);
    box(x,11.1,-14.6,12.2,.5,17.8,pale);
    saddle(m,x,-14.6,12.2,17.8,11.6,2.2,'z',0x8c9488,pale);
    for(let i=0;i<4;i++)column(m,x+(i-1.5)*3.4,.5,-22.4,.55,8.9,sand,pale,8);
    for(const t of sides)for(let i=1;i<5;i++)if(detail||i%2)column(m,x+t*5.1,.5,-22.4+i*3.9,.55,8.9,sand,pale,8);
    const p=wall(x,-20.9,0,-1);
    panel(m,p,0,.6,1.9,4.6,.05,pane(m,p,0,2,dark));
  }
}

const glassy=[0x9fbcc8,0xb4cdd6,0x8dabb9,0xa9c3cd];
// The west front with the portico is on -X.
export function reichstag(m) {
  const {box,beam,face,detail,night}=m;
  wash(m,[dark,0x5b6166],.6,0xffe0b0);
  const grey=0x8d9296,rows=[[3,3.6],[10,6.2]],style={rows,trim:pale,lip:.35,size:.4,bay:5.4,shape:'round',cornice:pale,out:.8};
  // Four ranges around two courtyards and the plenary hall between them.
  for(const s of sides) {
    block(m,s*35.4,0,17,97,-6,21.5,sand,{...style,only:[s>0?1:3]});
    block(m,0,s*57,86,16.6,-6,21.5,sand,{...style,only:[s>0?0:2]});
    // The walls of the courtyards are plain.
    const z=s*33.5;
    for(const t of sides) {
      box(t*20.5,-6,z,13,30,30.4,sand);
      hip(m,t*20.5,z,13,30.4,24,1.6,grey,4);
      windows(m,wall(t*14,z,-t,0),{w:15,n:3,rows,size:.4});
      box(0,-6,z+t*11.5,28,30,7.4,sand);
      hip(m,0,z+t*11.5,28,7.4,24,1.2,grey,2);
      windows(m,wall(0,z+t*7.8,0,-t),{w:27,n:5,rows,size:.4});
    }
    box(s*35.4,21.5,0,16,2.4,96,sand);
    box(0,21.5,s*57,85,2.4,15.6,sand);
    hip(m,s*35.4,0,12,96,23.9,1.6,grey,4);
    hip(m,0,s*57,86,11,23.9,1.6,grey,4);
  }
  box(0,-6,0,54,27,42,sand);
  box(0,21,0,55,3.4,43,shade);
  // Corner towers, once with statues, now with the flags.
  for(const s of sides)for(const t of sides) {
    const x=s*35,z=t*57;
    block(m,x,z,19.6,19.8,-6,27.5,sand,{rows:[[3,3.6],[10,6.4]],trim:pale,size:.36,bay:6,shape:'round',only:[t>0?0:2,s>0?1:3]});
    box(x,26.6,z,21,1.2,21.2,pale);
    block(m,x,z,14.6,14.6,27.8,39.6,sand,{rows:[[30.4,5.6]],trim:pale,size:.5,bay:4.4,cornice:pale,out:.6});
    box(x,39.8,z,12.8,1.8,12.8,shade);
    for(const a of sides)for(const b of sides) {
      box(x+a*6.3,39.8,z+b*6.3,2,2.4,2,pale,.7,.7);
      if(detail&&(a===s||b===t))figure(m,x+a*8.6,27.8,z+b*8.6,3.1,shade);
    }
    // The flag of the European Union flies over the south-east tower.
    flag(m,x,47,z,s>0&&t>0?[0x1f3f94]:[0x242424,0xc8322e,0xe8bb3a],7,4.6);
    beam([x,41,z],[x,49,z],.1,0xd8dadb);
  }
  // Portico: six columns, inscription and pediment above the wide steps.
  const p=wall(-51.9,0,-1,0);
  box(-46.6,-6,0,10.6,9,32.4,slab);
  const n=detail?12:3;
  for(let i=0;i<n;i++)box(-52-(i+.5)*13/n,-6,0,13/n,6+3*(n-i)/(n+1),34,slab);
  for(let i=0;i<6;i++)column(m,-50.4,3,(i-2.5)*5.5,1.15,14.6,sand,pale,12);
  box(-46.4,17.6,0,11,3.4,32.4,sand);
  box(-46.4,21,0,11.8,.8,33.4,pale);
  saddle(m,-41,0,22.6,33.4,21.8,5.6,'x',grey,shade);
  if(detail) {
    for(let i=0;i<17;i++)panel(m,p,(i-8)*1.42,18.5,i===3||i===7?.25:.85,1.35,.16,0x4c4a45);
    for(const s of sides)beam(p(s*16.6,21.9,.5),p(0,27.6,.5),.36,pale);
    for(let i=-6;i<=6;i++)figure(m,-52.2,22,i*1.7,4.4-Math.abs(i)*.55,pale);
    windows(m,wall(-43.9,0,-1,0),{w:27.5,n:5,rows:[[3.2,6.4],[11.6,4]],size:.5,trim:pale});
  }
  figure(m,-51.6,27.2,0,2.6,shade);
  windows(m,wall(43.9,0,1,0),{w:80,n:15,rows,size:.4,trim:pale,shape:'round'});
  // Glass dome with its two ramps around the mirrored cone.
  const r=19.2,y=24.4,h=23.5,N=detail?20:12,R=detail?14:6;
  lathe(m,0,0,[[23.6,21.4],[24.6,21.4,0xc9ccca],[24.6,r,0x7c8387]],N,false);
  const at=(i,j)=>{
    const t=j/R*1.42;
    return [r*Math.cos(t)*Math.sin(i*tau/N),y+h*Math.sin(t)/Math.sin(1.42),r*Math.cos(t)*Math.cos(i*tau/N)];
  };
  for(let j=0;j<R;j++)for(let i=0;i<N;i++) {
    const ramp=(i/N*2+j/R*3.2)%1<(detail?.17:.25);
    face(ramp?(night?glow(0xffd594):0x5d6f78):night?glow(j<R*.45?0xe9cfa0:0xa9a48f):glassy[(i*5+j*3)%4],
      at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
  }
  if(detail)for(let i=0;i<N;i++)for(let j=0;j<R;j+=1) {
    beam(at(i,j),at(i,j+1),.13,0xe3e7e8);
    if(j&&j%2===0)beam(at(i,j),at(i+1,j),.09,0xdfe4e6);
  }
  lathe(m,0,0,[[47.7,3.2],[48.3,3.2,0xe3e7e8]],12);
}

export function televisionTower(m) {
  const {face,beam,box,detail,night}=m;
  const concrete=0xcfcfca, white=0xeceded, red=0xc23a30;
  if(night)m.floodlight(0xd9e4ff,(code,x,y)=>code===concrete?Math.max(.1,.42-.0014*y):.2);
  const n=detail?24:10;
  lathe(m,0,0,[[-6,13],[0,12.4,concrete],[3,9.8,concrete],[8,8.4,concrete],[20,7.6,concrete],[60,6.9,concrete],
    [120,6.1,concrete],[196,5,concrete]],n,false);
  if(detail)for(let y=30;y<195;y+=8.2)for(let i=0;i<4;i++) {
    const a=i*tau/4+.4,r=7.7-.0135*y;
    panel(m,wall(r*Math.sin(a),r*Math.cos(a),Math.sin(a),Math.cos(a)),0,y,.6,1.4,.1,night?glow(0xffe0a8):0x59595a);
  }
  // Stainless pyramids on the sphere, and two rings of windows below its
  // equator: the lookout at 203.8 m and the café at 207.5 m.
  const C=212,R=16,N=detail?36:16,J=detail?16:8;
  const at=(i,t,o=0)=>[(R+o)*Math.cos(t)*Math.sin(i*tau/N),C+(R+o)*Math.sin(t),(R+o)*Math.cos(t)*Math.cos(i*tau/N)];
  const lat=j=>-1.3+2.6*j/J;
  const tone=[0xa9b6c1,0xc6d0d8,0x93a1ae,0xb6c2cb];
  for(let j=0;j<J;j++)for(let i=0;i<N;i++) {
    const a=lat(j),b=lat(j+1),A=at(i,a),B=at(i+1,a),D=at(i,b),E=at(i+1,b);
    if(!detail){face(tone[(i+j)%4],A,B,E,D);continue;}
    const tip=at(i+.5,(a+b)/2,.55);
    face(tone[0],A,B,tip);face(tone[1],B,E,tip);face(tone[3],E,D,tip);face(tone[2],D,A,tip);
  }
  for(const [y,h] of [[203,2.1],[206.8,2.1]]) {
    const ring=(v,o)=>Math.sqrt(R*R-(v-C)**2)+o;
    for(let i=0;i<N;i++) {
      const q=(k,v,o)=>[ring(v,o)*Math.sin(k*tau/N),v,ring(v,o)*Math.cos(k*tau/N)];
      face(night?glow(0xffdc9c):0x2d3740,q(i,y,.7),q(i+1,y,.7),q(i+1,y+h,.7),q(i,y+h,.7));
      if(detail)beam(q(i,y-.1,.75),q(i,y+h+.1,.75),.13,white);
    }
    lathe(m,0,0,[[y-.5,ring(y-.5,.5)],[y,ring(y,.95),white]],N,false);
    lathe(m,0,0,[[y+h,ring(y+h,.95)],[y+h+.6,ring(y+h+.6,.4),white]],N,false);
  }
  lathe(m,0,0,[[226.6,5.6],[234,4.6,concrete],[234,6.6,white],[235.2,6.6,white],[235.2,4.4,white],[241,4.3,concrete],
    [241,6.6,white],[242.2,6.6,white],[242.2,4.2,white],[250,4,concrete],[250,5.2,white],[251,5.2,white]],detail?16:8);
  // Aerial in red and white, stepping in towards the tip.
  const mast=[[251,2.6],[270,2.4],[288,2.1],[306,1.6],[324,1.15],[342,.75],[358,.4],[368,.12]];
  for(let i=1;i<mast.length;i++) {
    const [a,r]=mast[i-1],[b,s]=mast[i],k=detail?3:2;
    for(let j=0;j<k;j++)m.tower(0,a+(b-a)*j/k,0,r,(b-a)/k,j===k-1?s:r,(i*k+j)%2?red:white,detail?10:5);
    if(b<368)lathe(m,0,0,[[b-.5,s+.5],[b+.5,s+.5,night?glow(0xff3721):0x8c2f28]],6);
  }
  for(let i=0;i<4;i++)box(6.8*Math.sin(i*tau/4),235.3,6.8*Math.cos(i*tau/4),.9,.9,.9,night?glow(0xff3721):0x8c2f28);
}

// +Z is the front on the Lustgarten.
export function berlinerDom(m) {
  const {box,beam,detail,night}=m, stone=0xb5aea0, light=0xcfc7b6, gold=gilt(m), roof=0x7c8f88;
  wash(m,[dark,roof],.55,0xffe0b4);
  const style={trim:light,lip:.35,size:.36,bay:6.6,cornice:light,out:.8,shape:'round',rows:[[5,9.2],[18,5.6]]};
  block(m,0,1,62,57,-6,26.4,stone,{...style,only:[1,3]});
  block(m,-.9,-20,50,25.4,-6,26,stone,{...style,only:[1,2,3]});
  for(const s of sides) {
    block(m,s*31.4,-3,20,23,-6,17,stone,{...style,rows:[[4,7.4]],bay:5.4});
    // Shallow side domes behind the front.
    lathe(m,s*24.4,-3.6,[[26,6.6],[30.6,6.6,stone],[31,7,light],[31,6.3,light]],16,false);
    shell(m,s*24.4,-3.6,31,6.3,5.4,verdigris,{n:detail?16:8,rows:4,rib:patina});
  }
  box(0,26.4,1,60,1.2,55,light);
  box(0,27.4,1,58,1,53,roof);
  // Entrance: one giant arch between coupled columns.
  const p=wall(0,34.6,0,1);
  box(0,-6,31,24,36,7,stone);
  box(0,30,31,25,1,8,light);
  box(0,31,31,16,4,5,stone,12,4);
  if(detail) {
    m.arch(...p(0,.6,.08),angle(p),10.6,22.4,dark,light);
    m.arch(...p(0,.8,.16),angle(p),7.6,17.4,pane(m,p,0,3,0x4a453e),gold);
    panel(m,p,0,24.6,19,3.4,.12,light);
    for(let i=0;i<20;i++)panel(m,p,(i-9.5)*.86,25.5,.45,1.2,.2,0x8c7a50);
  } else panel(m,p,0,1,10,20,.1,dark);
  for(const s of sides) {
    for(const u of [7.4,10])column(m,s*u,.8,35.6,.85,22,light,light,8);
    box(s*8.7,22.8,35.5,5.2,1.4,2.2,light);
    for(const u of [15.8,21.6])column(m,s*u,.8,33.4,.7,15.4,light,light,8);
    box(s*18.8,16.2,32,13,1.4,5.6,light);
    windows(m,wall(s*18.8,30.6,0,1),{w:9,n:2,rows:[[3,8],[18.8,5]],size:.5,trim:light,shape:'round'});
    figure(m,s*10.6,31,33,4.4,verdigris);
    figure(m,s*18.8,27.6,31,3.4,verdigris);
  }
  figure(m,0,35,31.4,4.6,verdigris);
  for(let i=0;i<(detail?6:2);i++)box(0,-6,36.4+i*(detail?.9:2.7),44,6.8-i*(detail?.13:.4),detail?.9:2.7,slab);
  // Drum, dome with ribs and lantern.
  const x=-.9,z=-2.9;
  lathe(m,x,z,[[26,21.8],[33,21.8,stone],[33.8,22.6,light],[34.4,22.6,light],[34.4,19.4,stone],[46.4,19.3,stone],[47.2,21,light],[48.4,21,light],[48.4,19.3,light],[50,19.1,stone]],detail?32:16,false);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,s=Math.sin(a),c=Math.cos(a),q=wall(x+19.4*s,z+19.4*c,s,c);
    if(detail) {
      m.arch(...q(0,35.6,.12),a,3.3,9.4,pane(m,q,0,36),light);
      for(const k of sides)column(m,...((v)=>[v[0],34.4,v[2]])(q(k*2.7,0,1)),.45,12.2,light,light,6);
    } else if(i%2)panel(m,q,0,35.6,5,9,.2,pane(m,q,0,36));
    if(i%2&&detail)figure(m,...q(0,48.4,.8),2.4,verdigris);
  }
  const top=shell(m,x,z,50,19.1,23.6,verdigris,{rib:patina,top:.86});
  if(detail)for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a),q=wall(x+17.9*s,z+17.9*c,s,c);
    m.arch(...q(0,54.6,.9),a,1.9,3,dark,gold);
  }
  lathe(m,x,z,[[73.4,top],[74.2,5,light],[75.2,5,patina],[75.2,3.4,verdigris],[82.4,3.2,stone],[83,4.2,light],[83.6,4,patina],[86.4,2.6,verdigris],[88.6,1,verdigris],[90,.5,gold],[91,.9,gold],[92,.3,gold]],detail?12:8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,s=Math.sin(a),c=Math.cos(a),q=wall(x+3.25*s,z+3.25*c,s,c);
    m.arch(...q(0,76,.12),a,1.5,5.2,night?glow(0xf3cf8c):dark,light);
  }
  beam([x,91.6,z],[x,98,z],.24,gold);
  beam([x-1.7,95.8,z],[x+1.7,95.8,z],.24,gold);
  // Two front towers with their own cupolas, two small ones at the back.
  for(const s of sides) {
    const u=s*33.2,v=27.5;
    block(m,u,v,15.4,15.4,-6,28.4,stone,{rows:[[4.4,8],[17.4,6]],trim:light,size:.3,bay:7,cornice:light,out:.7,shape:'round'});
    lathe(m,u,v,[[28.4,7],[30,7,light],[30,6.2,stone],[41.6,6.1,stone],[42.4,7.2,light],[43.4,7,light],[43.4,6.5,light]],16,false);
    for(let i=0;i<8;i++) {
      const a=i*tau/8,q=wall(u+6.15*Math.sin(a),v+6.15*Math.cos(a),Math.sin(a),Math.cos(a));
      if(detail)m.arch(...q(0,31.6,.12),a,2.3,8.2,pane(m,q,0,32,dark),light);
      else if(i%2===0)panel(m,q,0,31.6,2.8,8,.2,dark);
    }
    const k=shell(m,u,v,43.4,6.6,7.2,verdigris,{n:detail?16:8,rows:detail?5:3,rib:patina,top:.82});
    lathe(m,u,v,[[50.6,k],[51.2,2.2,patina],[54.6,2,stone],[55,2.6,light],[57.6,.5,verdigris],[59.6,.1,gold]],8);
    lathe(m,s*28.4,-26.5,[[-6,4.7],[26,4.7,stone],[26.8,5.3,light],[33,4.4,stone],[33.6,5,light],[33.6,4.5,light]],detail?12:8,false);
    shell(m,s*28.4,-26.5,33.6,4.5,4.4,verdigris,{n:8,rows:3});
    lathe(m,s*28.4,-26.5,[[37.6,.6],[41.5,.08,gold]],6);
  }
  lathe(m,0,-32,[[-6,8],[22,8,stone],[22.8,8.6,light],[26,2,verdigris]],detail?16:8);
}

export function victoryColumn(m) {
  const {box,beam,detail}=m, granite=0xb0705a, grey=0xc4b8a2, gold=gilt(m);
  wash(m,[dark],.62,0xffe1b4,.002);
  const n=detail?24:10;
  lathe(m,0,0,[[-5,29.6],[.8,29.6,slab],[.8,23.6,slab],[1.5,23.4,slab],[1.5,22,slab],[2,22,slab]],detail?32:14);
  box(0,1.5,0,21.4,7,21.4,granite);
  box(0,8.5,0,22.6,1,22.6,0x9c6450);
  box(0,1.5,0,23,1.2,23,0x9c6450);
  if(detail)for(const [p] of walls(0,0,21.4,21.4)) {
    panel(m,p,0,3.6,15.6,3.4,.12,bronze);
    for(let i=-7;i<=7;i++)figure(m,...p(i*.98,3.8,.3),2.6,0x74695a);
  }
  // Round hall of sixteen columns in front of the mosaic.
  lathe(m,0,0,[[9.4,8.9],[10.2,8.9,granite],[10.2,5.6,0x9c6450],[15.2,5.6,0x9a7d50],[15.2,8.7,shade],[17,8.7,granite],[17.5,9.1,grey],[18,9.1,grey],[18,3.8,slab],[20.6,3.7,grey]],n,false);
  for(let i=0;i<16;i++)if(detail||i%2)column(m,8*Math.sin(i*tau/16),10.2,8*Math.cos(i*tau/16),.42,5,granite,grey,8);
  // Four drums. Gilded gun barrels stand low in the flutes of three,
  // festoons hang round the top one.
  const cuts=[20.6,30.6,38,45.2,53],R=[3,2.75,2.6,2.5];
  for(let k=0;k<4;k++) {
    const a=cuts[k],b=cuts[k+1],r=R[k];
    lathe(m,0,0,[[a,r+.35],[a+.9,r+.35,grey],[a+.9,r,grey],[b-.9,r*.96,grey],[b-.6,r+.4,grey],[b,r+.4,grey]],detail?20:8,false);
    const count=detail&&k<3?20:0;
    for(let i=0;i<count;i++) {
      const t=i*tau/count,s=Math.sin(t)*(r+.12),c=Math.cos(t)*(r+.12);
      beam([s,a+1.1,c],[s*.98,a+(b-a)*.55,c*.98],.13,gold);
    }
    if(detail&&k===3)for(let i=0;i<24;i++) {
      // Eight swags, each of three straight pieces.
      const at=j=>{const t=j*tau/24;return [Math.sin(t)*(r+.1),[50.9,49.7,49.7][j%3],Math.cos(t)*(r+.1)];};
      beam(at(i),at(i+1),.16,gold);
    }
  }
  lathe(m,0,0,[[53,3],[53.6,3.7,grey],[54,3.7,grey],[54,1.9,shade],[56.6,1.6,grey],[58.7,1.3,gold]],detail?16:8);
  if(detail)for(let i=0;i<16;i++)beam([3.5*Math.sin(i*tau/16),54,3.5*Math.cos(i*tau/16)],[3.5*Math.sin(i*tau/16),55.2,3.5*Math.cos(i*tau/16)],.07,dark);
  // Victoria looks west, wreath raised in the right hand, standard in the left.
  lathe(m,0,0,[[58.7,1.5],[60.6,1.2,gold],[62.6,.8,gold],[63.6,1,gold],[64.4,.5,gold],[65,.5,gold],[65.8,.2,gold]],detail?10:6);
  for(const s of sides) {
    const q=[[s*.3,64.2,-.5],[s*3,65.2,-1.9],[s*2.5,62.6,-1.7],[s*.5,61.4,-.8]];
    if(s>0)q.reverse();
    m.face(gold,...q);
    m.face(gold,...q.toReversed().map(([x,y,z])=>[x,y,z-.12]));
  }
  beam([-.6,63.8,.4],[-1.6,66.4,1.1],.2,gold);
  if(detail)for(let i=0;i<8;i++) {
    const at=k=>[-1.6+.5*Math.cos(k*tau/8),66.6+.4*Math.sin(k*tau/8),1.15];
    beam(at(i),at(i+1),.09,gold);
  }
  beam([1.3,60.4,1],[1.3,66.4,1],.11,gold);
}
