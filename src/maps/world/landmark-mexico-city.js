// Mexico City: the cathedral with its Sagrario, the Palacio de Bellas Artes,
// the Angel, the Torre Latinoamericana, the Monument to the Revolution, the
// Museo Soumaya, the Azteca stadium, both basilicas of Guadalupe, the
// National Palace and the castle of Chapultepec.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, inset, lathe, lot, pane, panel, pipe, prism, ridged, shell, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const dark=0x2c2f33, tezontle=0x8a4a3c, chiluca=0xb9ad97, pale=0xd2c8b2;
const mexico=[0x1f7a4c,0xf1f1ec,0xb7313a];

// Drum with windows, ribbed shell, lantern and cross.
function cupola(m,x,z,y,r,drum,rise,col,{trim=pale,wallColour=chiluca,n=8,lantern=.34,rib=trim}={}) {
  const k=m.detail?n*2:Math.max(6,n),top=y+drum;
  lathe(m,x,z,[[y,r],[top-.5,r,wallColour],[top-.4,r*1.08,trim],[top,r*1.06,trim],[top,r*.97,trim]],k);
  for(let i=0;i<n;i++){const a=(i+.5)*tau/n,q=wall(x+r*.985*Math.sin(a),z+r*.985*Math.cos(a),Math.sin(a),Math.cos(a));if(m.detail)m.arch(...q(0,y+drum*.22,.1),angle(q),r*.3,drum*.58,pane(m,q,i,y),trim);else if(i%2)panel(m,q,0,y+drum*.2,r*.4,drum*.6,.3,dark);}
  shell(m,x,z,top,r*.97,rise,col,{n:k,rows:m.detail?6:3,rib,ribs:2,top:.86});
  const h=r*lantern,t=top+rise-.2;
  lathe(m,x,z,[[t,h],[t+h*2.2,h*.95,trim],[t+h*2.4,h*1.3,trim],[t+h*3.2,h*.7,col],[t+h*3.7,h*.12,col]],8);
  m.beam([x,t+h*3.5,z],[x,t+h*5,z],.12,trim);m.beam([x-h*.4,t+h*4.5,z],[x+h*.4,t+h*4.5,z],.12,trim);
}

// The front faces the Zócalo at -Z. The Sagrario is its eastern neighbour,
// at -X.
export function cathedralMexico(m) {
  const {box,face,beam,detail}=m, stone=0xa99d86, trim=0xc6baa0, tile=0xb0805f, bell=0xcfc6b0, gold=gilt(m), X=-6.6;
  wash(m,[dark],.8,0xffd9a2,.004);
  // Side chapels, aisles and nave, one above the other.
  const o={cornice:trim,trim,shape:'round',out:.4,bay:7.4,size:.26};
  block(m,-7.2,-3,57.6,106,-5,14.4,stone,{...o,rows:[[5.4,4.4]],only:[1,3]});
  box(-7.2,14.5,-3,55,.35,104,tile);
  block(m,X,-3,38,106,14.4,20.6,stone,{...o,rows:[[15.6,3]],only:[1,3]});
  block(m,X,-3,18.6,106,20.6,27.4,stone,{...o,rows:[[21.8,3.4]],only:[1,3]});
  const vault=(x,z,w,d,y,rise,axis)=>{const k=detail?8:4,at=(i,t)=>{const c=w/2*Math.cos(Math.PI*i/k),s=y+rise*Math.sin(Math.PI*i/k);return axis==='z'?[x+c,s,z+t]:[x+t,s,z-c];};for(let i=0;i<k;i++)face(tile,at(i,d/2),at(i,-d/2),at(i+1,-d/2),at(i+1,d/2));for(const s of sides)for(let i=1;i<k-1;i++){const t=[at(0,s*d/2),at(i,s*d/2),at(i+1,s*d/2)];face(stone,...(s>0?t:t.reverse()));}};
  vault(X,-3,17.8,105,27.5,3.4,'z');
  block(m,-7.2,0,56.8,18.2,14.4,27.4,stone,{...o,rows:[[17,6]],only:[1,3],bay:16});vault(-7.2,0,17.6,56,27.5,3.4,'x');
  // Polygonal chapel of the Kings behind the choir.
  prism(m,[[-15.6,49],[-15.6,55],[-11.8,60.8],[-2.4,60.8],[1.8,54.6],[1.8,49]],-5,26,stone,tile);
  if(detail)for(const s of sides)for(let i=0;i<7;i++){const x=X+s*19,z=-48+i*15;if(Math.abs(z)<9)continue;const q=[[x,14.4,z-.7],[x,14.4,z+.7],[x-s*9.4,25,z+.7],[x-s*9.4,25,z-.7]];face(trim,...(s>0?q.reverse():q));}
  // Dome of Tolsá over the crossing.
  box(X,27,0,16,4.4,16,stone);cupola(m,X,0,31.2,7,6.6,7.4,0xcdc6b4,{trim,wallColour:stone,lantern:.36});
  // Front between the towers: three doors, three orders, the clock on top.
  const p=wall(X,-64.6,0,-1);
  box(X,-5,-60,38,30,9,stone);
  for(const [y,h] of [[11.4,.9],[21,.9],[25,1]])box(X,y,-60.2,38.8,h,9.8,trim);
  for(const u of [-11.6,0,11.6]) {
    if(detail){m.arch(...p(u,.2,.2),angle(p),4,8.6,0x6a4630,trim);panel(m,p,u,13,4.6,6.4,.35,0xe0d6c2);for(const s of sides)for(const y of [0,12.2]){const q=p(u+s*3.6,0,.5);lathe(m,q[0],q[2],[[y,.5],[y+8.6,.42,trim],[y+9.2,.62,trim]],7,false);}}
    else panel(m,p,u,0,4,8.4,.2,dark);
  }
  if(detail)for(const u of [-5.9,5.9,-17.6,17.6]){box(X+u,-5,-65.2,1.6,30,1.6,stone);spire(m,X+u,-65,26,.8,2.6,trim,4,trim);}
  box(X,26,-61,9.6,6.6,5,stone);box(X,32.6,-61,10.4,.7,5.8,trim);
  const c=wall(X,-63.5,0,-1),disc=[];for(let i=0;i<12;i++)disc.push(c(1.7*Math.sin(i*tau/12),29.4+1.7*Math.cos(i*tau/12),.12));
  for(let i=2;i<12;i++)face(0xefe8d6,disc[0],disc[i],disc[i-1]);
  if(detail)for(const u of [-3.6,0,3.6])figure(m,X+u,33.3,-61.6,u?2.6:3.4,trim);
  flag(m,X,41,-60,mexico,4.8,2.8);
  // Bell towers, 67 m, with their bell-shaped tops.
  for(const x of [-32,18.2]) {
    const z=-61.4;
    box(x,-5,z,12.4,31,12.4,stone);for(const y of [11.4,25.2])box(x,y,z,13.2,.9,13.2,trim);
    if(detail)for(const [q] of walls(x,z,12.4,12.4)){for(const [u,y] of [[-3,3],[3,3],[0,8],[0,14],[0,19.6]])panel(m,q,u,y,1.2,1.9,.1,dark);for(const u of sides)panel(m,q,u*5.4,-3,1.3,28,.35,trim);}
    block(m,x,z,11,11,26.1,38.6,stone,{cornice:trim,out:.6});block(m,x,z,9,9,39,49,stone,{cornice:trim,out:.6});
    for(const [q] of walls(x,z,11,11))if(detail){for(const u of [-2.7,2.7])m.arch(...q(u,28,.12),angle(q),2,8,dark,trim);for(const u of [-5,0,5])panel(m,q,u,26.4,.9,11.4,.4,trim);}else panel(m,q,0,28,7,8,.1,dark);
    for(const [q] of walls(x,z,9,9))if(detail){m.arch(...q(0,40.6,.12),angle(q),2.6,6.6,dark,trim);for(const u of sides)panel(m,q,u*3.6,39.4,1,8.8,.4,trim);}else panel(m,q,0,40.4,4,6.6,.1,dark);
    if(detail)for(const [r,y] of [[5.4,39],[4.4,49.4]])for(const a of sides)for(const b of sides)figure(m,x+a*r,y,z+b*r,2.6,trim);
    lathe(m,x,z,[[49.4,4],[49.7,5.1,bell],[50.9,4.5,bell],[52.4,4,bell],[54.4,3.6,bell],[56.4,2.8,bell],[57.8,1.9,bell],[58,2.2,trim],[61,1.8,stone],[61.4,2.2,trim],[63,.7,bell],[64,.9,trim],[64.8,.2,trim]],detail?12:6);
    beam([x,64.6,z],[x,67,z],.14,gold);beam([x-.8,66,z],[x+.8,66,z],.14,gold);
  }
  // Annexes along the west side.
  lot(m,[[21.6,15.8],[40,16],[40,67],[10,67.4],[10.2,55.8],[21.4,56]],-5,11.4,tezontle,tile,{bay:5,rows:[[1.4,3],[6.4,3]],size:.3,trim:pale});
  // Sagrario: a Greek cross with two altar-like fronts, red walls between.
  const sx=-61.6,sz=-43.6;
  prism(m,[[-79.6,-62.4],[-79.6,-24.8],[-43.4,-24.8],[-43.4,-62.4]],-5,14,tezontle,tile);
  box(sx,-5,sz,17,29,48.6,tezontle,17,48.6);box(sx,-5,sz,49.6,29,16.4,tezontle);
  vault(sx,sz,16.4,48,24,2.6,'z');vault(sx,sz,16,49,24,2.6,'x');
  cupola(m,sx,sz,25.4,6.2,4.6,5.8,0xb59b6e,{trim:pale});
  for(const [q,w] of [[wall(sx,sz-24.4,0,-1),17],[wall(sx-24.9,sz,-1,0),16.4]]) {
    panel(m,q,0,-4,w*.8,28,.5,chiluca);
    // Stepped gable above rows of tapering pilasters.
    for(const [u,h] of [[-5,2.2],[-2.6,4],[0,5.6],[2.6,4],[5,2.2]]){const g=q(u,0,.1);panel(m,q,u,24,2.6,h,.5,chiluca);panel(m,(a,y,d=0)=>q(-a,y,-d),-u,24,2.6,h,-.02,chiluca);if(detail)spire(m,g[0],g[2],24+h,.5,1.6,pale,4,pale);}
    if(detail) {
      for(const y of [11.4,22.6])panel(m,q,0,y,w*.84,.7,.9,pale);
      for(const u of [-5.6,-3.4,3.4,5.6])for(const y of [0,12.4])for(let i=0;i<3;i++){const g=q(u,0,.8);box(g[0],y+i*3.3,g[2],.6,3.1,.6,pale,1.1-.2*i,1.1-.2*i);}
      m.arch(...q(0,0,.65),angle(q),3.6,7.6,0x7a3f2c,pale);panel(m,q,0,14,2.8,5.4,.7,dark);
    } else {panel(m,q,0,0,3.6,7.4,.65,dark);panel(m,q,0,13.6,3,6,.65,dark);}
  }
}

// The Alameda side is at +X, the square with the flying horses at -Z.
export function bellasArtes(m) {
  const {box,face,beam,detail,night}=m, marble=0xe6e1d5, trim=0xf3efe6, roof=0xc6c1b5, amber=0xd98a2b, honey=0xe8b04a, copper=0x9c5a2c, bronze=0x4a4238, glass=night?glow(0xffd38c):0x3f464c;
  wash(m,[dark,roof],.8,0xffedd0,.003);
  const rows=detail?[[1.4,4.6],[9.4,7]]:[[1.4,14]],o={rows,bay:4.6,size:.42,trim,cornice:trim,out:.6};
  // House and stage, stepping up to the rear.
  block(m,.6,15,58,66,-5,20.4,marble,{...o,only:[0,1,3]});box(.6,20.5,15,56,.35,64,roof);
  block(m,0,-20,68.6,20.6,-5,21.4,marble,{...o,only:[0,1,2,3]});
  block(m,-.4,10,26,28,20.4,31,marble,{cornice:trim});block(m,-1,35.6,33,24.6,20.4,37,marble,{cornice:trim,rows:detail?[[24,4],[31,3]]:[],bay:5,size:.4,trim});
  box(-1,37.1,35.6,30,.35,22,roof);
  // Front with its pavilions and the wide columns between them.
  box(.6,-5,-38.8,57.4,25.4,17.4,marble);box(.6,20.5,-38.8,55,.35,15.6,roof);
  const p=wall(.6,-47.6,0,-1);
  for(const s of sides) {
    const x=.6+s*22.6;
    box(x,-5,-41,12.4,28.6,15.4,marble);box(x,20.6,-41,13.2,1,16,trim);
    const q=wall(x,-48.8,0,-1),k=detail?10:5;
    for(let i=0;i<k;i++){const a=t=>[5.6*Math.cos(Math.PI*t/k),23.6+2.8*Math.sin(Math.PI*t/k)],[b,c]=a(i),[d,e]=a(i+1);face(trim,q(0,23.6),q(b,c),q(d,e));face(trim,q(b,c),q(b,c,-14),q(d,e,-14),q(d,e));}
    if(detail){m.arch(...q(0,.2,.1),angle(q),4.4,6.4,dark,trim);windows(m,q,{w:7,n:2,rows:[[10,7]],size:.5,trim});for(const u of [-4.8,4.8])lathe(m,x+u,-49.4,[[8.4,.62],[18.4,.52,trim],[20.4,.8,trim]],8,false);m.arch(...q(0,23.8,.1),angle(q),3.4,1.9,glass,trim);}
    else {panel(m,q,0,.2,4,6,.1,dark);panel(m,q,0,9.6,6,8,.1,glass);}
  }
  if(detail)for(const s of sides)for(const u of [9.4,12.2,15]){const g=p(s*u,0,.4);lathe(m,g[0],g[2],[[8.4,.55],[18.4,.48,trim],[20,.75,trim]],8,false);panel(m,p,s*(u-1.4),9.6,1.7,7.6,.1,glass);}
  // Great arch over the entrance with its sculptured field.
  const A=wall(.6,-49.2,0,-1),R=9.4,n=detail?16:7,y0=18.6;
  box(.6,-5,-44,22,25.6,10,marble);
  for(let i=0;i<n;i++) {
    const a=(t,r)=>[r*Math.cos(Math.PI*t/n),y0+r*Math.sin(Math.PI*t/n)],[b,c]=a(i,R),[d,e]=a(i+1,R),[f,g]=a(i,R+2.2),[h,l]=a(i+1,R+2.2);
    face(trim,A(b,c,.6),A(f,g,.6),A(h,l,.6),A(d,e,.6));face(marble,A(f,g,.6),A(f,g,-9),A(h,l,-9),A(h,l,.6));
    face(roof,A(0,y0,.1),A(b,c,.1),A(d,e,.1));face(trim,A(b,c,.1),A(b,c,.6),A(d,e,.6),A(d,e,.1));
  }
  if(detail){for(let i=-2;i<=2;i++)figure(m,...A(i*2.7,18.8,.5),i?4:5.6,trim);windows(m,A,{w:14,n:5,rows:[[8.6,7]],size:.6,trim,d:.1});}
  else panel(m,A,0,8.6,13,7.4,.1,glass);
  // Curved porch of eight columns.
  const deck=(y0,y1,r)=>{const k=detail?14:7,c=y=>Array.from({length:k+1},(_,i)=>{const t=Math.PI*(1-i/k);return [.6+r*1.35*Math.cos(t),y,-49-r*.62*Math.sin(t)];});const a=c(y0),b=c(y1);for(let i=0;i<k;i++)face(trim,a[i+1],a[i],b[i],b[i+1]);for(let i=1;i<k;i++)face(trim,b[0],b[i+1],b[i]);for(let i=1;i<k;i++)face(roof,a[0],a[i],a[i+1]);};
  deck(6.6,8.4,8.6);deck(-4,.2,9.6);
  for(let i=0;i<8;i++){const t=Math.PI*(i+.5)/8;lathe(m,.6+10.6*Math.cos(t),-49-4.7*Math.sin(t),[[.2,.6],[6,.5,trim],[6.6,.75,trim]],detail?9:4,false);}
  // Middle dome in orange and gold tiles between two half domes.
  const tiled=(x,z,y,r,h,k,part=[0,1],top=.94)=>{const N=detail?k:k/2,J=detail?7:3;for(let j=0;j<J;j++)for(let i=0;i<N;i++){const a=(part[0]+(part[1]-part[0])*i/N)*tau,b=(part[0]+(part[1]-part[0])*(i+1)/N)*tau,q=(t,v)=>{const s=v/J*top*Math.PI/2;return [x+r*Math.cos(s)*Math.sin(t),y+h*Math.sin(s),z+r*Math.cos(s)*Math.cos(t)];};face(i%2?(j<2?copper:amber):j<2?amber:honey,q(a,j),q(b,j),q(b,j+1),q(a,j+1));}};
  const D=[.4,-20.6];
  box(D[0],21.4,D[1],52,6.4,20,marble);box(D[0],27.8,D[1],53,.7,21,trim);
  prism(m,Array.from({length:8},(_,i)=>{const a=(i+.5)*tau/8;return [D[0]+11.8*Math.sin(a),D[1]+11.8*Math.cos(a)];}),28,35,marble,trim);
  if(detail)for(let i=0;i<8;i++){const a=i*tau/8,q=wall(D[0]+10.9*Math.sin(a),D[1]+10.9*Math.cos(a),Math.sin(a),Math.cos(a));windows(m,q,{w:6,n:3,rows:[[29.6,4]],size:.5,trim});}
  tiled(D[0],D[1],35.2,9.6,9,24);
  for(const s of sides)tiled(D[0]+s*17.6,D[1],28.4,7.6,6,16);
  if(detail)for(const a of sides)for(const b of sides){box(D[0]+a*10.8,28.4,D[1]+b*9,3.6,9,3,marble);box(D[0]+a*10.8,37.4,D[1]+b*9,4.2,.7,3.6,trim);}
  // Lantern with the eagle on the cactus, 53 m.
  lathe(m,D[0],D[1],[[43.6,1.7],[44.4,2,bronze],[48.4,1.1,bronze],[49,1.5,bronze],[50.2,.4,bronze]],8);
  figure(m,D[0],50,D[1],2.4,bronze);
  for(const s of sides){const q=[[D[0]+s*.2,51,D[1]],[D[0]+s*2.2,53,D[1]],[D[0]+s*.9,50.6,D[1]]];if(s<0)q.reverse();face(bronze,...q);face(bronze,...q.toReversed().map(([x,y,z])=>[x,y,z+.05]));}
  for(let i=0;i<(detail?4:2);i++)box(.6,-5,-53.6-i*(detail?1:2),30,4.8-i*(detail?.9:1.8),detail?1.2:2.2,0xcac4b7);
}

// Winged Victory on her column. She looks down the avenue, towards -Z.
export function angelIndependencia(m) {
  const {box,beam,face,detail,night}=m, stone=0xb9b09f, base=0xc9c1b0, bronze=0x4c5148, gold=night?glow(0xf0bf57):0xe0ac34;
  wash(m,[dark],.95,0xffe9c4,.004);
  const n=detail?24:10;
  // Nine flights of stairs on a round island, then the square pedestal.
  lathe(m,0,0,[[-5,22],[.4,21.6,base],[.4,17,0xa9a494],...Array.from({length:detail?5:2},(_,i)=>{const t=(i+1)/(detail?5:2);return [[.4+2.6*t,17-4.6*(t-.5/(detail?5:2)),base],[.4+2.6*t,17-4.6*t-.2,base]];}).flat()],n);
  box(0,3,0,10.4,2.2,10.4,stone);box(0,5.2,0,7.2,5.4,7.2,stone,6.4,6.4);box(0,10.6,0,7.6,.8,7.6,base);
  for(const a of sides)for(const b of sides) {
    box(a*5.6,3,b*5.6,3,2.8,3,base);
    if(detail){figure(m,a*5.6,5.8,b*5.6,3.4,bronze);const [x,z]=[a*15.6,b*15.6];box(x,.4,z,3,2.6,3,base);box(x,3,z,1.9,8.6,1.9,stone,1,1);lathe(m,x,z,[[11.6,.7],[12.4,.8,base],[13.2,.1,base]],6);}
    else {box(a*5.6,5.8,b*5.6,1.2,3.2,1.2,bronze);box(a*15.6,.4,b*15.6,2.2,12.6,2.2,stone,.8,.8);}
  }
  const marble=0xeae7de;box(0,11.4,-1.2,5.6,1,5,marble);
  if(detail){for(const [x,z,h] of [[0,-2.6,4.6],[-1.7,-2.4,3],[1.7,-2.4,3],[0,-3.4,2.4]])figure(m,x,12.4,z,h,marble);for(const s of sides)figure(m,s*3.2,10.9,-2.4,2.6,marble);}else box(0,12.4,-2.4,3,3.4,1,marble,1,.6);
  if(detail){figure(m,0,3,-7.2,3.6,bronze);box(0,3,-7.8,2.2,1.6,3.4,bronze);}
  // Fluted shaft with rings and garlands, 36 m to the balcony.
  lathe(m,0,0,[[11.4,2.6],[12.4,2.5,base],[13,2,stone],[16.6,1.95,stone],[16.8,2.2,base],[17.2,1.75,base],[24,1.68,stone],[24.2,1.95,base],[24.6,1.66,base],[33,1.5,stone],[33.4,1.8,base],[34,1.6,stone],[36.6,2.6,stone],[37,2.7,base],[37.4,2.6,base]],detail?16:7);
  if(detail)for(let i=0;i<8;i++){const a=i*tau/8,b=(i+1)*tau/8;beam([2.55*Math.sin(a),38.4,2.55*Math.cos(a)],[2.55*Math.sin(b),38.4,2.55*Math.cos(b)],.07,bronze);beam([2.55*Math.sin(a),37.4,2.55*Math.cos(a)],[2.55*Math.sin(a),38.4,2.55*Math.cos(a)],.06,bronze);}
  lathe(m,0,0,[[37.4,1.3],[39.4,1.1,base],[39.8,1.5,base],[40.6,.5,gold]],10);
  // The gilded figure, 6.7 m: laurel in the right hand, a broken chain in the left.
  m.tower(0,40.4,0,.95,2.9,.5,gold,8);m.tower(0,43.2,-.1,.5,1.9,.62,gold,8);m.tower(0,45.1,-.15,.3,1,.26,gold,7);
  beam([.5,44.7,-.1],[1.7,46.3,-.7],.17,gold);beam([-.5,44.7,-.1],[-1.8,43.7,-.8],.17,gold);
  m.tower(1.75,46.2,-.75,.45,.3,.45,gold,7);
  for(const s of sides){const q=[[s*.25,44.8,.35],[s*2.5,47.1,1.5],[s*2.9,45.4,1.7],[s*.4,43,.6]];if(s<0)q.reverse();face(gold,...q);face(gold,...q.toReversed().map(([x,y,z])=>[x,y,z+.07]));}
}

// Setbacks from the survey: 33 storeys of tower above a wide base.
export function torreLatino(m) {
  const {box,beam,detail,night}=m, glassA=0x869daa, glassB=0x9bb0bb, frame=0xcfd5d7, spandrel=0xa3b0b7, metal=0xc2c8cb;
  // Alternating bands of glass and blue panels, dark where a floor sleeps.
  const tier=(w,d,y,top)=>{
    const h=3.62,k=Math.round((top-y)/h);
    box(0,y,0,w,top-y,d,spandrel);
    for(const [p,l] of walls(0,0,w,d)) {
      const bays=Math.round(l/3.4);
      if(!detail){for(let i=0;i<k;i+=3)panel(m,p,0,y+i*(top-y)/k+.8,l-.6,(top-y)/k*2,.12,night?((i*7+l)%5<3?glow(0xf3dba6):0x2a3036):glassB);continue;}
      for(let i=0;i<k;i++) {
        const v=y+i*(top-y)/k+1.05;
        for(let j=0;j<4;j++){const u=(j-1.5)*l/4;panel(m,p,u,v,l/4-.1,2.1,.1,night&&(i*7+j*3)%4===0?0x2a3036:pane(m,p,u,v,(i*5+Math.round(l))%3?glassA:glassB,0xf3dba6));}
      }
      for(let j=0;j<=bays;j++){const u=(j-bays/2)*(l-.4)/bays;panel(m,p,u,y+.3,.24,top-y-.4,.2,frame);}
    }
    box(0,top-.5,0,w+.5,.7,d+.5,frame);
  };
  box(0,-5,0,33.6,9.6,38.4,0x4c5459);box(0,4.2,0,35,.6,39.8,frame);
  tier(33.4,38.2,4.6,33);tier(27.3,26.8,33,54);tier(24.4,23,54,134);
  // Viewing floors under the crown.
  tier(20.2,18.8,134.2,145);
  if(detail)for(const [p,l] of walls(0,0,24.4,23)){beam(p(-l/2+.2,135.4),p(l/2-.2,135.4),.1,metal);for(let i=0;i<=8;i++)beam(p((i/8-.5)*(l-.4),134.1),p((i/8-.5)*(l-.4),135.4),.08,metal);}
  box(0,145,0,15,4.4,14,metal,13,12);box(0,149.4,0,10.6,3.6,9.6,spandrel,7,6.4);
  // Slender lattice mast, 29 m, up to 182 m.
  const half=y=>2.3-1.95*(y-153)/29,steps=detail?9:3;
  for(const a of sides)for(const b of sides)beam([a*2.3,153,b*2.3],[a*.35,182,b*.35],detail?.3:.42,metal);
  for(let i=0;i<steps;i++) {
    const y=153+i*29/steps,v=y+29/steps,h=half(y),k=half(v);
    for(const [c,s] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      const q=(t,r,o)=>[c*t*r+s*r,o,c*r-s*t*r];
      if(detail&&i)beam(q(-1,h,y),q(1,h,y),.14,metal);
      beam(q(i%2?1:-1,h,y),q(i%2?-1:1,k,v),.14,metal);
    }
  }
  box(0,181.1,0,.9,.9,.9,night?glow(0xff3c28):0x8c2f26);
  // Lower wing behind.
  lot(m,[[-16.4,51.9],[-16.2,20],[32.1,19.9],[35.9,45.9],[22,48],[22,49.2],[12.6,49.5]],-5,16,0x9aa1a3,0x8b9092,{bay:3.6,rows:[[1,2.6],[5,2],[8.6,2],[12.2,2]],size:.7});
}

// Four piers carry the dome. The great arches open to all four sides.
export function monumentoRevolucion(m) {
  const {box,face,beam,detail,night}=m, stone=0xc4beb2, lava=0x4b4947, trim=0xd6d0c3, copper=night?0xc77852:0xb8694a, seam=0x8f4e37;
  wash(m,[lava],.9,0xffd9ac,.004);
  const H=17.4,h=8.6,top=41;
  // Piers on dark bases, corners faced with black stone.
  for(const a of sides)for(const b of sides){box(a*13,-5,b*13,9.4,10,9.4,lava);box(a*13,5,b*13,8.8,top-5,8.8,stone);box(a*17.5,5,b*13,1,31,7.6,lava,.8,7);}
  // Arches 26 m high on each side and the vaults behind them.
  const n=detail?14:6,y0=17.4;
  for(let k=0;k<4;k++) {
    const c=[1,0,-1,0][k],s=[0,1,0,-1][k],t=(u,y,d)=>[c*u+s*d,y,c*d-s*u],at=i=>[h*Math.cos(Math.PI*i/n),y0+h*Math.sin(Math.PI*i/n)];
    for(let i=0;i<n;i++){const [a,b]=at(i),[d,e]=at(i+1);face(stone,t(a,b,H),t(a,top,H),t(d,top,H),t(d,e,H));face(trim,t(a,b,H+.08),t(a*1.15,(b-y0)*1.15+y0,H+.08),t(d*1.15,(e-y0)*1.15+y0,H+.08),t(d,e,H+.08));face(stone,t(a,b,H),t(d,e,H),t(d,e,h),t(a,b,h));}
    if(detail)for(const y of [30,35.6])panel(m,(u,v,q=0)=>t(u,v,H+q),0,y,17,.4,.12,trim);
  }
  // Shoulders with stone groups lead over to the round drum.
  const ring=(r,y,k,o=.5)=>Array.from({length:k},(_,i)=>[r*Math.sin((i+o)*tau/k),y,r*Math.cos((i+o)*tau/k)]);
  box(0,top,0,35.6,1.4,35.6,trim);box(0,top+1.4,0,31,2.8,31,stone,29,29);
  for(const a of sides)for(const b of sides){box(a*14,top+1.4,b*14,6,5,6,stone,4.6,4.6);if(detail)for(const [u,v] of [[0,0],[1.7,-1],[-1,1.7]])figure(m,a*(14+u),top+6,b*(14+v),5.4-(u||v?1:0),trim);else box(a*14,top+6,b*14,3.4,4.6,3.4,trim,1.4,1.4);}
  const k=detail?32:12;
  m.skin(ring(14.2,top+4,k),ring(13.4,51.4,k),stone);m.skin(ring(13.9,51.4,k),ring(13.9,52.2,k),trim);
  if(detail)for(let q=0;q<4;q++)for(let i=-2;i<=2;i++){const a=q*tau/4+i*.155,s=Math.sin(a),c=Math.cos(a);panel(m,wall(13.95*s,13.95*c,s,c),0,46,1.4,4.8,.05,dark);}
  else for(let q=0;q<4;q++)panel(m,wall(13.4*Math.sin(q*tau/4),13.4*Math.cos(q*tau/4),Math.round(Math.sin(q*tau/4)),Math.round(Math.cos(q*tau/4))),0,45.6,9,5,.3,dark);
  shell(m,0,0,52.2,13.1,11,copper,{n:k,rows:detail?7:3,rib:seam,ribs:2,top:.84});
  lathe(m,0,0,[[62.4,4.2],[63,4.2,copper],[63,3.2,copper],[65,3,night?glow(0xffd9a0):seam],[65.4,3.5,copper],[66.4,1.4,copper],[67,.2,copper]],detail?16:8);
  // Glass lift to the viewing deck under the crossing.
  box(0,-4,0,7,4.6,7,lava);box(0,.6,0,3.6,40.4,3.6,night?glow(0xa9d4e8):0x9fc0cc);
  if(detail)for(const a of sides)for(const b of sides)beam([a*1.9,.6,b*1.9],[a*1.9,41,b*1.9],.16,0x7b8a90);
  box(0,40.4,0,24,.6,24,stone);
}

// A waisted body clad in 16,000 shining hexagons. The door is at the
// southern corner, +X and +Z.
export function soumaya(m) {
  const {box,face,beam,detail,night}=m, tones=night?[0x7f8b95,0x858f99,0x79858f]:[0xb6bec3,0xbec5c9,0xaeb7bc], joint=0x8b959b;
  wash(m,[joint],.7,0xdfeaff,.006);
  // Plans from the survey. Its steps become one smooth flare up to the roof.
  const plans=[
    [-4,[[-38.1,9],[-40.3,4.9],[-40.6,2.1],[-38.7,-2.6],[-15.4,-22.9],[-10.9,-25.5],[28.4,-30.7],[35.6,-30.3],[37.9,-28.6],[40.1,-25.3],[40.6,-19.7],[33.6,17],[30.8,24.8],[25.4,28.9],[19.3,30.6],[-4.2,30.6],[-17.6,28.3],[-25.4,24.8]]],
    [1,0],
    [5,[[-32,6.5],[-32.6,1.7],[-31.2,-1.8],[-15.7,-16.6],[-9.6,-19.8],[22.9,-25],[27.7,-23.9],[31,-19.4],[31.5,-13.8],[28.9,7.6],[26,16.2],[21,20.7],[18.6,22.2],[5.8,22.4],[-7.7,22.5],[-16.8,20.8],[-22.7,18.5],[-26.9,14.7]]],
    [9,[[-26.8,4.8],[-26.1,.4],[-24.8,-2.3],[-17.2,-9.9],[-9.8,-15.1],[3.2,-20],[18.9,-23.6],[25.6,-22.8],[28.3,-19.9],[29,-11.5],[27.4,5.1],[24.6,12.9],[20.4,16.7],[-.4,19.6],[-7.6,20.1],[-14.7,18.9],[-20.5,15]]],
    [13.5,[[-22.4,5.4],[-21.3,-.1],[-19.2,-2.8],[-7.2,-12.2],[18.9,-23.6],[21.7,-23.8],[26.3,-19.6],[26.6,5.1],[24.7,10.6],[18.9,15.1],[-.4,19.6],[-12,19.5],[-16.6,16],[-20.7,10.7]]],
    [17,[[-20.9,7.1],[-20.2,1.9],[-18.1,-.8],[-4.4,-12.4],[13,-25.1],[19,-26.6],[22,-25.9],[26,-17.4],[28.4,2.8],[27.6,7],[23,12.4],[6,20.8],[-7,24],[-11.2,21.8],[-19.5,10.3]]],
    [23.5,[[-22,8.6],[-21.8,5],[8,-31],[14.8,-34],[18.2,-34.2],[21.4,-31],[37,1.4],[37.8,4.4],[36.8,8],[4,35.4],[-.4,38.6],[-3.8,38.4],[-7.4,35]]],
    [31,[[-23.8,8.9],[-23.6,4.9],[11.8,-33.9],[15.6,-36.5],[18.4,-36.7],[21.8,-33],[40.7,2.2],[41.4,4.6],[40.7,9],[1.2,42.4],[0,43.6],[-3.2,43.4],[-7,40]]],
    [36.6,1.005],[42.4,.985],[44.6,.95],[45.3,.9],
  ];
  const cx=7.6,cz=3,n=detail?72:20,ring=[];
  let shape;
  // Distance from the middle to the outline, for every direction.
  const reach=(poly,a)=>{const s=Math.sin(a),c=Math.cos(a);let best=1;poly.forEach(([x,z],i)=>{const [u,v]=poly[(i+1)%poly.length],ax=x-cx,az=z-cz,dx=u-x,dz=v-z,d=s*dz-c*dx;if(Math.abs(d)<1e-9)return;const t=(ax*dz-az*dx)/d,w=(ax*c-az*s)/d;if(t>0&&w>=-1e-6&&w<=1+1e-6)best=Math.max(best,t);});return best;};
  for(const [y,p] of plans) {
    if(Array.isArray(p))shape=Array.from({length:n},(_,i)=>reach(p,i*tau/n));
    const k=typeof p==='number'&&p?p:1,round=k<.9?(1-k)*.5:0,mean=shape.reduce((a,b)=>a+b)/n;
    ring.push(shape.map((r,i)=>{const a=i*tau/n,q=(r*(1-round)+mean*round)*k;return [cx+q*Math.sin(a),y,cz+q*Math.cos(a)];}));
  }
  for(let j=1;j<ring.length;j++) {
    const a=ring[j-1],b=ring[j],steps=detail?Math.max(1,Math.round((b[0][1]-a[0][1])/2)):1;
    const mix=(i,t)=>a[i%n].map((v,q)=>v+(b[i%n][q]-v)*t);
    for(let k=0;k<steps;k++)for(let i=0;i<n;i++) {
      const t0=k/steps,t1=(k+1)/steps,tone=tones[(i*5+(j*3+k)*7+(i>>1))%3];
      face(tone,mix(i,t0),mix(i+1,t0),mix(i+1,t1),mix(i,t1));
    }
    // Joints that mark the rows of hexagons.
    if(detail&&j>1&&j<ring.length-1)for(let i=0;i<n;i+=1)beam(mix(i,.5),mix(i+1,.5),.07,joint);
  }
  // An almost flat white roof with a small skylight.
  const lid=ring.at(-1);
  for(let i=0;i<n;i++)face(0xe4e7e7,lid[i],lid[(i+1)%n],[cx,45.8,cz]);
  box(cx,45.2,cz,9,.8,6,night?glow(0xdfeaff):0x8fa3ad);
  // Glass door in the hem of the skin at the head of the stairs.
  const [low,high]=[ring[1],ring[2]],out=([x,y,z],d)=>{const r=Math.hypot(x-cx,z-cz);return [x+(x-cx)/r*d,y,z+(z-cz)/r*d];};
  const spot=(a,t,d=.35)=>{const f=a/tau*n,i=Math.floor(f),g=r=>r[i%n].map((v,q)=>v+(r[(i+1)%n][q]-v)*(f-i)),[u,v]=[g(low),g(high)];return out(u.map((w,q)=>w+(v[q]-w)*t),d);};
  const A=Math.atan2(32.8-cx,19.1-cz),parts=detail?6:3,step=.5/parts;
  for(let i=0;i<parts;i++) {
    const a=A-.25+i*step,b=a+step;
    face(night?glow(0xfff0cc):0x35393c,spot(a,.02),spot(b,.02),spot(b,.86),spot(a,.86));
    if(detail&&i)beam(spot(a,.02,.4),spot(a,.86,.4),.12,joint);
  }
  for(const [a,b] of [[[A-.25,0],[A-.25,.9]],[[A+.25,0],[A+.25,.9]],[[A-.25,.9],[A,.9]],[[A,.9],[A+.25,.9]]])beam(spot(...a),spot(...b),.5,tones[1]);
  const nx=.57,nz=.822,tread=(a,b,y)=>m.skin(...[-5,y].map(h=>[[-9,a],[-9,b],[9,b],[9,a]].map(([t,o])=>[32.8+t*nz+o*nx,h,19.1-t*nx+o*nz])),0xcfcdc7);
  for(let i=0;i<(detail?7:3);i++){const d=detail?1:2.4;tread(i?2.4+i*d:-3,3.4+i*d+(detail?0:1.4),1-i*(detail?.16:.4));}
}

// The pitch runs along Z. The rim with its red band leans far out.
export function azteca(m) {
  const {box,face,beam,detail,night}=m, concrete=0xb4aea3, shade=0x6f6b66, red=0xb93a35, sheet=0xc9c6bd, seats=[0xb8433c,0xb8433c,0x9d3530,0xa63a34,0xc9c4b8], grass=0x4c8c3b;
  wash(m,[dark],.85,0xffe6d0,.001);
  const n=detail?112:40,oval=(a,b)=>i=>{const t=i*tau/n,s=Math.sin(t),c=Math.cos(t),r=(Math.abs(s/a)**2.3+Math.abs(c/b)**2.3)**(-1/2.3);return [r*s,r*c];};
  const strip=(f,g,y0,y1,col)=>{for(let i=0;i<n;i++){const [a,b]=f(i),[c,d]=f(i+1),[u,v]=g(i),[w,e]=g(i+1);face(typeof col==='function'?col(i):col,[a,y0,b],[c,y0,d],[w,y1,e],[u,y1,v]);}};
  const wallLine=oval(106,122),rim=oval(114,131),inner=oval(60,92),field=oval(41,60),low=oval(66,86),stand=(f,g,y0,y1,rows=detail?3:1)=>{const at=k=>i=>f(i).map((v,q)=>v+(g(i)[q]-v)*k);for(let j=0;j<rows;j++)strip(at(j/rows),at((j+1)/rows),y0+(y1-y0)*j/rows,y0+(y1-y0)*(j+1)/rows,i=>i%(detail?7:5)===0?concrete:seats[(i*i*3+i*j*5+j*7+(i>>2))%5]);};
  // Outside: open galleries behind tall ribs, then the red rim.
  strip(wallLine,wallLine,-5,4,concrete);strip(oval(103,119),oval(103,119),4,30,shade);
  for(const y of detail?[8.6,14,19.4,24.8]:[11,20])strip(wallLine,wallLine,y,y+1.3,concrete);
  strip(oval(104,120),rim,29,31.4,concrete);strip(rim,rim,31.4,37,red);strip(rim,oval(111,128),37,37.4,red);
  for(let i=0;i<n;i+=detail?2:4){const [a,b]=wallLine(i),[c,d]=rim(i);beam([a*1.012,-4,b*1.012],[a*1.03,18,b*1.03],detail?.75:1,concrete);beam([a*1.03,18,b*1.03],[c*.995,31,d*.995],detail?.75:1,concrete);}
  // Roof ring on steel girders, falling a little to the inside.
  strip(oval(111,128),inner,37.4,35,sheet);strip(inner,oval(103,119),33.6,29,shade);strip(inner,inner,35,33.6,concrete);
  for(let i=0;i<n;i+=detail?2:5){const [a,b]=oval(111,128)(i),[c,d]=inner(i);beam([a,38,b],[c,36,d],detail?.42:.7,0x8d8b86);}
  if(detail)for(const [a,b,y] of [[96,115,37.6],[78,104,36.6]])for(let i=0;i<n;i++){const [c,d]=oval(a,b)(i),[e,f]=oval(a,b)(i+1);beam([c,y,d],[e,y,f],.25,0x8d8b86);}
  // Bowl sunk below the ground outside.
  stand(low,field,8,1.6);for(let i=0;i<n;i++){const [a,b]=low(i),[c,d]=low(i+1);face(concrete,[c,8,d],[a,8,b],[a,11,b],[c,11,d]);}
  stand(oval(100,117),low,30,11);
  prism(m,Array.from({length:n},(_,i)=>field(i)),-4,1.3,concrete,0x6f8a52);
  box(0,1.3,0,68,.08,105,grass);
  if(!detail)return;
  for(let i=0;i<6;i++)box(0,1.39,-43.75+i*17.5,68,.02,8.75,0x5a9b47);
  for(const [x,z,w,d] of [[0,0,68,.3],[0,52.4,68,.3],[0,-52.4,68,.3],[33.9,0,.3,105],[-33.9,0,.3,105]])box(x,1.43,z,w,.02,d,0xf0f2f0);
}

// Round tent of green copper by Pedro Ramírez Vázquez. The square is at -Z,
// the peak of the roof at the back.
export function basilicaGuadalupe(m) {
  const {box,face,beam,detail,night}=m, copper=0x8fb5a0, seam=0x6f9785, concrete=0xc3bba9, glass=night?glow(0xffd99c):0x4a5458, gold=gilt(m);
  wash(m,[dark],.75,0xf4ffe6,.004);
  const n=detail?48:20;
  lathe(m,0,0,[[-5,48.6],[1.6,48.6,concrete],[1.6,46.6,concrete],[7.4,46.6,0xaea592],[7.4,49.4,concrete],[10.6,50.4,concrete],[11.4,50.2,concrete],[11.4,48.6,concrete]],n);
  if(detail)for(let i=0;i<n;i+=2){const a=i*tau/n,q=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];beam(q(47.2,1.6),q(49.6,8.6),.7,concrete);}
  // The roof sweeps up from the front in a hollow curve and falls steeply
  // behind its peak.
  const top=[0,26],curve=[[11.4,48.6],[14.6,40],[18.6,31],[23.2,22.4],[28.4,14.6],[34,8.4],[38.6,5]];
  const at=(i,[y,r])=>{const a=i*tau/n,k=1-r/48.6;return [top[0]*k+r*Math.sin(a),y,top[1]*k+r*Math.cos(a)];};
  for(let j=1;j<curve.length;j++)for(let i=0;i<n;i++) {
    face(i%2?copper:0x9bbfab,at(i,curve[j-1]),at(i+1,curve[j-1]),at(i+1,curve[j]),at(i,curve[j]));
    if(detail||i%3===0){const lift=([x,y,z])=>[x,y+.15,z];beam(lift(at(i,curve[j-1])),lift(at(i,curve[j])),detail?.26:.4,seam);}
  }
  lathe(m,top[0]*.9,top[1]*.9,[[38.4,5],[39.4,4.2,concrete],[41,3.4,concrete],[42,1,concrete]],detail?16:8);
  beam([0,41,top[1]*.9],[0,47,top[1]*.9],.22,gold);beam([-1.5,45,top[1]*.9],[1.5,45,top[1]*.9],.22,gold);
  // Pale louvres light the altar from the front of the peak.
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n;if(Math.cos(a)>.1)continue;
    const lift=([x,y,z],d)=>[x,y+d,z];
    face(i%2?concrete:glass,lift(at(i,curve[4]),.3),lift(at(i+1,curve[4]),.3),lift(at(i+1,curve[6]),.3),lift(at(i,curve[6]),.3));
  }
  // Open chapel above the doors, seven gates below it.
  const p=wall(0,-47.4,0,-1);
  box(0,-5,-48.6,30,12,6,concrete);box(0,7,-48.4,34,4.6,7,concrete);
  if(detail)for(let i=-3;i<=3;i++)panel(m,p,i*4,.2,3,5.4,4.3,night?glow(0xffd99c):0x6b5738);else panel(m,p,0,.2,26,5.4,4.3,glass);
  panel(m,p,0,7.8,18,3,4.6,dark);
  beam([0,11.6,-51],[0,19,-51],.3,gold);beam([-2,16.6,-51],[2,16.6,-51],.3,gold);
}

// The old basilica of 1709 stands on the same square, its front at -Z.
export function basilicaVieja(m) {
  const {box,detail}=m, stone=0xc9b694, yellow=0xd8a63a, band=0x3f6b8a;
  wash(m,[dark],.8,0xffdca6,.004);
  const o={cornice:stone,trim:stone,shape:'round',bay:7,size:.28,out:.5};
  block(m,0,0,31,58,-5,17,tezontle,{...o,rows:[[3,4],[10,4.4]],only:[0,1,3]});box(0,17.1,0,29,.35,55,0xbcae93);
  block(m,0,0,14,58,17,24.6,stone,{...o,rows:[[18.6,3.6]]});block(m,0,0,30,14,17,24.6,stone,{...o,rows:[[18.6,3.6]]});
  ridged(m,0,0,58.4,14.6,24.7,2.4,'z',0xc4b69a,{end:stone});ridged(m,0,0,30.4,14.6,24.7,2.4,'x',0xc4b69a,{end:stone});
  box(0,24.6,0,14.6,4,14.6,stone);cupola(m,0,0,28.4,6.6,5.4,7.4,yellow,{trim:stone,wallColour:stone,rib:band});
  // Stone front in three parts under a curved gable.
  const p=wall(0,-29.2,0,-1);
  box(0,-5,-29.4,17,31,3.4,stone);box(0,26,-29.4,12,3.2,3.4,stone);box(0,29.2,-29.4,6,2,3.4,stone);
  for(const y of [10.4,19.6])box(0,y,-29.8,18,.8,4.4,pale);
  if(detail){m.arch(...p(0,.2,2.05),angle(p),4.4,8.4,0x5c402c,pale);panel(m,p,0,12,5.4,5.6,2,pale);m.arch(...p(0,21,2.05),angle(p),2.6,3.6,dark,pale);for(const u of [-6.8,-4.6,4.6,6.8])for(const y of [0,11.2]){const q=p(u,0,2.2);m.tower(q[0],y,q[2],.55,8.6,.46,pale,7);}}
  else {panel(m,p,0,.2,4.4,8,2.1,dark);panel(m,p,0,12,4.4,5,2.1,dark);}
  // Eight-sided towers on all four corners.
  for(const a of sides)for(const b of sides) {
    const x=a*13,z=b*26.2,n=8;
    lathe(m,x,z,[[-5,4.7],[17,4.7,tezontle],[17.4,5.3,stone],[18,5.1,stone],[18,4.7,stone],[27,4.6,stone],[27.4,5.2,stone],[28,5,stone],[28,3.9,stone],[34,3.8,stone],[34.4,4.3,stone],[35,4,stone]],n);
    for(let i=0;i<8;i++){const c=(i+.5)*tau/8,q=wall(x+4.32*Math.sin(c),z+4.32*Math.cos(c),Math.sin(c),Math.cos(c)),r=wall(x+3.58*Math.sin(c),z+3.58*Math.cos(c),Math.sin(c),Math.cos(c));if(detail){m.arch(...q(0,19.4,.12),angle(q),1.7,5.6,dark,pale);m.arch(...r(0,29,.12),angle(r),1.3,3.8,dark,pale);}else if(i%2)panel(m,q,0,19.4,2,5.6,.2,dark);}
    lathe(m,x,z,[[35,3.6],[37,3.4,yellow],[38.8,2.2,yellow],[39.6,1,yellow],[40.6,1,stone],[41.6,.2,yellow],[43,.05,stone]],n);
  }
}

// The long red front on the Zócalo is at -Z. Large courts lie behind it.
export function palacioNacional(m) {
  const {box,detail,night}=m, court=0xb3a893, roof=0xa5563f, garden=0x5f7443, awning=0x9c2f35;
  wash(m,[dark,roof,court,garden],.85,0xffcf9c,.005);
  const rows=detail?[[1.4,2],[7,3.2],[13.6,2.4]]:[[1.4,13]],low=detail?[[1.4,3],[7.6,3.4]]:[[1.4,10]],o={cornice:pale,out:.5,bay:5.2,size:.3,trim:pale,rows};
  const part=(x0,x1,z0,z1,h,only)=>{const x=(x0+x1)/2,z=(z0+z1)/2;block(m,x,z,x1-x0,z1-z0,-5,h,tezontle,{...o,only,rows:h<8?[[1,2.6]]:h<16?low:rows});box(x,h+.1,z,x1-x0-1.6,.35,z1-z0-1.6,roof);};
  // Front range and the wings between the courts.
  part(-97,97.6,-98.6,-84,18,[1,2,3]);
  part(-97.8,-83,-84,101.6,16.4,[0,1,3]);part(83,97.4,-84,38.6,16.4,[0,1,3]);
  part(-50,-29,-84,-36,15.4,[1,3]);part(17.6,68,-84,-36,15.4,[3]);part(-83,83,-36,-11.6,15.4,[0,2]);
  part(-83,-50,-59,-36,15.4,[]);part(-83,-77.4,-11.6,57,14,[1]);part(-83,12.4,57.2,71.4,14,[2]);part(-83,12.4,95.4,101.6,14,[0]);part(-5,12.6,71.4,95.4,14,[1]);part(-83,-68.3,71.4,95.4,14,[1]);
  // Cloister and wings in the south-eastern quarter, and the range in the garden.
  part(33,97.2,25.6,42,12,[0,2]);part(33,52.4,42,77,12,[1,3]);part(76.6,97.2,42,77,12,[1,3]);part(33,97.2,77,102.6,12,[0,2]);
  part(12.6,33,63.2,76.6,12,[2]);part(12.6,19.4,76.6,88.6,12,[]);part(30,33,76.6,88.6,12,[]);part(12.6,33,88.6,102,12,[0]);
  part(10.9,21.7,12,55.2,5.6,[1,3]);
  for(const [z0,z1] of [[-66,-55],[-40.4,-36],[-84,-80]])part(68,83,z0,z1,15.4,[]);
  for(const [x,z,w,d,c] of [[-5.7,-60,46.6,48,court],[-66.5,-71.4,33,25,court],[75.4,-60,15,47,court],[-36.6,83.4,63,24,court],[-1,23,152,69,garden],[64.5,59.5,26,37,garden],[25.7,82.6,14,13,court]])box(x,-5,z,w,5.7,d,c);
  // Arcades of the great court with its fountain.
  const p=wall(-5.8,-36,0,-1);
  if(detail) {
    for(const [q,w] of [[wall(-29,-60,1,0),46],[wall(17.6,-60,-1,0),46],[wall(-5.8,-84,0,1),44],[p,44]])for(const y of [.8,6.2,11])for(let i=0;i<9;i++)m.arch(...q((i-4)*w/9,y,.15),angle(q),3.6,y>10?3.6:4.6,dark,pale);
    lathe(m,-5.8,-60,[[.7,4],[1.6,4,pale],[1.6,3.5,pale],[1.2,3.5,0x6b98a2]],10);m.tower(-5.8,.7,-60,.6,3.4,.3,pale,8);
  }
  // Ground floor in pale stone.
  const f=wall(0,-98.6,0,-1);
  panel(m,f,0,-4,194,10.2,.24,pale);
  windows(m,f,{w:193.6,n:37,rows:[[1.4,2]],size:.3,trim:chiluca,d:.36});
  // Stone gate bays, windows with red blinds, a row of pinnacles on top.
  for(const [u,w,h] of [[0,13,27],[-58,12,23.6],[58,12,23.6],[-92,10.6,22],[92,10.6,22]]) {
    box(u,-5,-94,w,h>25?25.6:26,10.4,pale);box(u,20.6,-94,w+1,.8,11.2,chiluca);
    const q=wall(u,-99.2,0,-1);
    if(detail){if(Math.abs(u)<60)m.arch(...q(0,.2,.12),angle(q),4,7,0x6d4027,chiluca);panel(m,q,0,8.4,3.2,4.4,.12,dark);panel(m,q,0,11.4,3.6,1.6,.7,awning);m.arch(...q(0,14.6,.12),angle(q),2.4,3.4,dark,chiluca);}
    else panel(m,q,0,1,4,12,.12,dark);
    if(h>22.5){const e=(t,y)=>[t,y];const g=[e(-w*.42,21.4),e(w*.42,21.4),e(w*.3,h-2),e(w*.12,h),e(-w*.12,h),e(-w*.3,h-2)];for(const d of [.1,-3]){const r=g.map(([t,y])=>q(t,y,d));for(let i=2;i<r.length;i++)m.face(pale,...(d>0?[r[0],r[i-1],r[i]]:[r[0],r[i],r[i-1]]));}for(let i=1;i<g.length;i++){const [a,b]=g[i],[c,k]=g[(i+1)%g.length];if(i<g.length-1)m.face(pale,q(a,b,.1),q(a,b,-3),q(c,k,-3),q(c,k,.1));}}
  }
  if(detail) {
    for(let i=0;i<37;i++){const u=(i-18)*5.232;if([0,-58,58,-92,92].some(c=>Math.abs(u-c)<7.4))continue;const e=[f(u-1.2,10.3,.15),f(u-1.2,8.7,1.5),f(u+1.2,8.7,1.5),f(u+1.2,10.3,.15)];m.face(awning,...e);m.face(awning,...e.toReversed().map(([x,y,z])=>[x,y-.06,z]));}
    for(let i=0;i<46;i++)spire(m,-94.5+i*4.2,-98,18.2,.45,1.9,pale,4,pale);
    panel(m,f,0,5.6,194,.5,.2,pale);panel(m,f,0,12.4,194,.5,.2,pale);
    // The bell of Dolores hangs over the central gate.
    const q=wall(0,-99.4,0,-1);m.arch(...q(0,21.6,.1),angle(q),1.8,2.8,dark,chiluca);
  }
  m.beam([0,21.3,-95],[0,29,-95],.09,0xd8dadb);flag(m,0,37,-95,mexico,6.4,3.7);
}

// The castle on its rock, with the terraces and the Alcázar at -Z.
export function chapultepec(m) {
  const {box,face,beam,detail,night}=m, wallColour=0xd6c6ac, trim=0xeae0ca, rust=0xa86a52, paving=0xc3b69f, rock=0x83695a, garden=0x5d7443, glassRoof=night?glow(0xcfe2ee):0xc3d2d8;
  wash(m,[dark,rock,garden],.9,0xffdfae,.004);
  const o={cornice:trim,out:.5,trim,bay:4.4,size:.34,rows:detail?[[1,3.6],[6.6,3.6]]:[[1,9]],shape:'round'};
  // Terrace wall on the crest of the hill.
  prism(m,[[-31,-54],[-29,-82],[-22,-89],[17,-90],[28,-78],[31,-56],[31,-26],[25,-22],[25,88],[-22,89.6],[-25,30],[-31,25],[-31,8]],-5,.7,rock,paving);
  // Low ranges below the southern edge of the terrace, each a step further
  // down the hill, on walls of the same stone.
  for(const [top,q] of [
    [-1,[[47,-62.2],[50.6,-62.2],[58.5,-55.5],[58.4,-49.7],[54.7,-43.8],[55.3,-31.1],[48.9,-31.4],[47.9,-43],[49.5,-49.6]]],
    [5,[[41.6,-23.7],[48.9,-31.4],[56.8,-30.6],[56.4,-27.2],[46.7,-19.2],[47.3,-6.5],[50.9,-1.2],[52.9,3.6],[54.3,21.2],[46.8,19.5],[45.6,11.3],[42,.6]]],
    [8.2,[[46.8,18.7],[54.3,21.2],[67.4,22.5],[70.8,24.8],[67.3,28.4],[66.9,38.9],[66.4,44],[64.6,42.3],[48,42.2],[46.7,50],[40.4,49.2],[43.7,35.5],[43.5,32.5]]],
  ]) {
    const foot=top<3?-5:top-3.8;
    if(foot>-5)prism(m,q,-5,foot,rock,rock);
    lot(m,q,foot,top,wallColour,rust,{bay:4.4,rows:[[top-2.9,1.7]],size:.34,trim,shortest:6});
  }
  // Alcázar around the garden court with its tall lookout.
  const wing=(x0,x1,z0,z1,h,only)=>{const x=(x0+x1)/2,z=(z0+z1)/2;block(m,x,z,x1-x0,z1-z0,.6,h,wallColour,{...o,only});box(x,h+.1,z,x1-x0-1.2,.35,z1-z0-1.2,rust);};
  wing(-23,15.4,-86.6,-73,11.8,[0,1,2,3]);wing(-27,-20.6,-73,-31,11.8,[1,3]);wing(20.4,28,-76,-28,11.8,[1,3]);wing(-27,28,-31,-26.4,11.8,[0]);wing(11.2,25.8,-76,-61.4,11.8,[2]);wing(-20.6,-10.8,-73,-60,11.8,[0]);
  box(0,.6,-46,41,.3,29,garden);
  if(detail)for(const [q,w] of [[wall(-20.6,-46,1,0),28],[wall(20.4,-46,-1,0),28],[wall(0,-31,0,-1),40]])for(let i=0;i<8;i++)panel(m,q,(i-3.5)*w/8,.8,w/8-.9,4.4,.3,trim);
  box(0,.6,-51,10,13.4,10.6,wallColour);box(0,14,-51,11,.8,11.6,trim);
  lathe(m,0,-51,[[14.8,3.6],[19.6,3.4,wallColour],[20.2,4,trim],[21,3.6,trim],[22.6,1.4,rust],[23.4,.2,trim]],detail?12:7);
  if(detail)for(let i=0;i<6;i++){const a=(i+.5)*tau/6,q=wall(3.45*Math.sin(a),-51+3.45*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...q(0,15.4,.1),angle(q),1.5,3.4,dark,trim);}
  for(const [x,z] of [[-25,-52],[27,-53]]){lathe(m,x,z,[[-4,4.2],[14.6,4,wallColour],[15.2,4.5,trim],[16.6,4.2,trim]],detail?12:7);}
  flag(m,0,31,-51,mexico,6,3.5);
  // Colonnade of the east terrace.
  if(detail)for(let i=0;i<9;i++)beam([-20+i*4.2,.7,-88.4],[-20+i*4.2,6,-88.4],.32,trim);
  box(-3.4,6,-87.6,37,.5,3.4,trim);
  // Old military college: long ranges under a glazed roof.
  wing(-22.6,-10,-26,86,11,[0,1,3]);wing(2.6,15.4,-10.6,74,11,[1,3,0]);wing(-20,26,73.6,86,11,[0,1]);wing(-10,6.6,-26.4,-10.6,11,[]);wing(15.4,22,9.6,23.2,10.6,[0,1,2]);
  const k=detail?8:4,at=(i,z)=>[-3.7+6.6*Math.cos(Math.PI*i/k),11+3*Math.sin(Math.PI*i/k),z];
  box(-3.7,.6,31.6,12.6,10.2,84,wallColour);
  for(let i=0;i<k;i++)face(glassRoof,at(i,73.6),at(i,-10),at(i+1,-10),at(i+1,73.6));
  for(const s of [73.6,-10])for(let i=1;i<k-1;i++){const t=[at(0,s),at(i,s),at(i+1,s)];face(trim,...(s>0?t:t.reverse()));}
  if(detail)for(let j=0;j<=10;j++)for(let i=0;i<k;i++)beam(at(i,-10+j*8.36),at(i+1,-10+j*8.36),.14,trim);
}
