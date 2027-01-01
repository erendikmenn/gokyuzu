// Buenos Aires: the Obelisk, the Casa Rosada, the Congress, the Teatro Colón,
// the Palacio Barolo, the Woman's Bridge, the Kavanagh building and the
// Bombonera. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, inset, lathe, lot, pane, panel, prism, quadriga, ridged, shell, sides, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const dark=0x2c2f33;

// 63 m to the foot of its point and 67.5 m to the tip.
export function obelisco(m) {
  const {box,skin,detail}=m, stone=0xdedacd, joint=0xc9c4b5;
  wash(m,[dark],.85,0xfff1d6,.002);
  const ring=(h,y)=>[[-h,y,h],[h,y,h],[h,y,-h],[-h,y,-h]];
  const half=y=>3.4-1.65*y/63;
  box(0,-4,0,12,4.5,12,joint);box(0,.5,0,9.4,.5,9.4,stone);
  const cuts=detail?[1,13,26,38,51,63]:[1,63];
  for(let i=1;i<cuts.length;i++)skin(ring(half(cuts[i-1]),cuts[i-1]),ring(half(cuts[i]),cuts[i]),stone,false);
  if(detail)for(const y of [13,26,38,51]){const h=half(y);skin(ring(h+.05,y-.12),ring(h+.05,y+.12),joint,false);}
  skin(ring(half(63),63),ring(.2,67.5),stone);
  // The only door is on the west side.
  panel(m,walls(0,0,0,0)[3][0],0,1,1.5,2.6,3.45,dark);
  for(const [p] of walls(0,0,0,0)) {
    panel(m,p,0,60.4,.9,1.4,half(60.4)+.06,m.night?glow(0xffd58c):dark);
  }
}

// The arch and the Plaza de Mayo are at -Z, the river side at +Z.
export function casaRosada(m) {
  const {box,face,beam,detail,night}=m, pink=0xcf8575, trim=0xf0d9cb, slate=0x6f7f7c, red=0xb0604a, court=0x9a9284, glass=night?glow(0xffcf8a):0x41434a;
  wash(m,[dark,slate,court,red],.75,0xffb9a0,.003);
  const rows=detail?[[.8,3.6],[6.6,4],[12.8,3.6]]:[[1,5],[8,8]],o={cornice:trim,rows,bay:4.7,size:.4,trim,out:.5};
  const part=(x0,x1,z0,z1,h,only,mansard=2.6)=>{
    const x=(x0+x1)/2,z=(z0+z1)/2,w=x1-x0,d=z1-z0;
    block(m,x,z,w,d,-5,h,pink,{...o,only});
    // Flat roofs of red tiles inside slate mansards.
    if(mansard)hip(m,x,z,w+.4,d+.4,h+.2,mansard,slate,1.7);
    box(x,h+mansard+.2,z,w-(mansard?4:1),.15,d-(mansard?4:1),red);
  };
  // West range with its two higher ends, then the wings around the courts.
  part(-31,18,-36,-19,17.4,[2]);
  part(-52.2,-31,-40,-19,18.6,[0,2,3],4);part(18,40.7,-40,-19,18.6,[0,1,2],4);
  part(-27,8,-19,17.8,17.4,[]);part(-54.2,40.6,17.8,40,17.4,[0,1,3]);
  part(8,22.4,-19,-10.5,17.4,[0]);part(22.4,48,-19,17.8,17.4,[1,3]);
  part(-54.2,-27,-6.6,10.4,17.4,[0,2,3]);part(-54.2,-50.4,-19,-6.6,16.6,[3],0);
  part(40.6,48.1,17.8,32.4,16.6,[0,1],1.4);part(40.7,47.8,-33.5,-19,16.6,[1,2],1.4);
  box(15.2,-5,3.6,14.4,5.8,28.2,court);box(-40,-5,-12.8,26,5.6,12.6,court);box(-45,-5,14,18,5.6,7.4,court);
  // North entrance on the Calle Rivadavia.
  part(28,52.4,-10.6,12,20.6,[1],3.4);
  // Green skylights over the hall behind it.
  box(40.2,24.1,.7,19.6,.4,17.8,slate);if(detail)for(let i=0;i<5;i++)box(32.6+i*3.8,24.5,.7,1.5,.3,16.4,glass);
  const r=wall(52.4,.7,1,0);
  for(const u of detail?[-6,-2,2,6]:[-4,4]){const q=r(u,0,.9);column(m,q[0],6.2,q[2],.55,10.4,trim,trim,8);}
  // Middle of the west front: one tall arch joins the two older houses.
  const c=-6.4,p=wall(c,-38,0,-1);
  for(const s of sides)box(c+s*8.4,-5,-32,6.8,24.4,12,pink);
  const n=detail?12:6,R=5,y0=9.6,at=i=>[R*Math.cos(Math.PI*i/n),y0+R*Math.sin(Math.PI*i/n)];
  for(let i=0;i<n;i++){const [a,b]=at(i),[d,e]=at(i+1);face(pink,p(a,b),p(a,19.4),p(d,19.4),p(d,e));face(trim,p(a,b,.1),p(a*1.14,(b-y0)*1.14+y0,.1),p(d*1.14,(e-y0)*1.14+y0,.1),p(d,e,.1));face(trim,p(a,b),p(d,e),p(d,e,-6),p(a,b,-6));}
  box(c,19.4,-32,24.6,1,13,trim);box(c,20.4,-32,21,2,11,pink);
  // Flat attic with a loggia under the coat of arms.
  box(c,22.4,-32.5,13,3.4,9,pink);box(c,25.8,-32.5,14,.6,10,trim);box(c,26.4,-36.4,4.6,1.6,1,trim);
  for(let i=-2;i<=2;i++)panel(m,wall(c,-37,0,-1),i*2.4,22.9,1.5,2.4,.1,glass);
  const q=wall(c,-36,0,-1);
  panel(m,q,0,-3,10.2,20,.12,0xb98272);
  if(detail)for(const y of [.4,7.4]){m.arch(...q(0,y,.3),angle(q),3.4,5.6,glass,trim);for(const s of sides)m.arch(...q(s*3.4,y,.3),angle(q),2,4.6,glass,trim);}
  else panel(m,q,0,.4,7,12,.3,glass);
  if(detail){for(const s of sides)for(const y of [.8,6.8,13])windows(m,wall(c,-38,0,-1),{x:s*8.4,w:5,n:1,rows:[[y,3.6]],size:.46,trim,shape:'round'});figure(m,...p(0,28,-1.6),2.4,trim);}
  // Corner domes of the two ends and the flag.
  for(const x of [-41.6,29.4]){box(x,22.6,-31,9,2.4,9,trim);shell(m,x,-31,25,4.4,4,slate);lathe(m,x,-31,[[28.6,1],[30,.9,trim],[30.8,.2,slate]],8);}
  flag(m,c,34,-30,[0x74acdf,0xf4f4f0,0x74acdf],5,3.2);
  // Loggia of two storeys towards the river.
  if(detail){const e=wall(-6.8,40,0,1);for(let i=0;i<9;i++)for(const y of [.6,7])m.arch(...e((i-4)*5.4,y,.2),angle(e),3.4,5,glass,trim);}
}

// The steps and the plaza are at -Z, the half-round end at +Z.
export function congresoArgentina(m) {
  const {box,face,beam,detail}=m, stone=0xcfcbc0, base=0x9b9a96, copper=0x9cc8b3, roof=0x8a8c8b, bronze=0x4c5a50, gold=gilt(m);
  wash(m,[dark,roof],.85,0xffe7c2,.0035);
  const rows=detail?[[1.2,3.8],[8.4,5],[16.4,2.8]]:[[1.2,4],[8.4,10]],o={cornice:stone,rows,bay:4.6,size:.36,trim:0xe3dfd4,out:.6};
  const part=(x0,x1,z0,z1,h,only,top=1.6)=>{const x=(x0+x1)/2,z=(z0+z1)/2;block(m,x,z,x1-x0,z1-z0,-5,h,stone,{...o,only});if(top)hip(m,x,z,x1-x0-.6,z1-z0-.6,h+.2,top,roof,2.4);box(x,-5,z,x1-x0+.7,5.6,z1-z0+.7,base);};
  part(-38.6,32.6,-38.4,-21,21.6,[2]);
  part(-55.2,-38.3,-47.2,38,23.6,[0,1,2,3]);part(32.9,50.6,-48,40.4,23.6,[0,1,2,3]);
  part(-38.3,32.9,-21,-9,20,[]);part(-26,22,-9,27.4,20.6,[]);
  part(-38.3,-26,9,27.4,20,[0]);part(22,32.9,9,26.6,20,[0]);
  // Chamber of deputies: a half circle.
  const n=detail?28:12,cx=-3.4,cz=27.4;
  lathe(m,cx,cz,[[-5,20.7],[.6,20.7,base],[.6,20.2,base],[22.4,20.2,stone],[23.2,21,stone],[24,20.6,stone],[24.4,19.6,roof],[28,7,roof],[29.4,1,m.night?glow(0xffe5ac):0x9fb0b2]],n);
  for(let i=0;i<12;i++){const a=(i-5.5)*Math.PI/12.6,q=wall(cx+20.1*Math.sin(a),cz+20.1*Math.cos(a),Math.sin(a),Math.cos(a));for(const [y,h] of rows)if(detail||i%2)panel(m,q,0,y,1.8,h,.25,pane(m,q,i,y));}
  // End pavilions of the front with winged groups on their attics.
  for(const s of sides){const x=s>0?41.8:-46.8;box(x,23.8,-40.6,17,3.4,13,stone);box(x,27.2,-40.6,17.8,.7,13.8,stone);box(x,27.9,-40.6,5,2.2,5,stone);figure(m,x,30.1,-40.6,5,bronze);
    if(detail){for(const u of sides)figure(m,x+u*7,27.9,-46,2.8,bronze);const q=wall(x,-47.4,0,-1);for(const u of [-6.8,-2.3,2.3,6.8]){const c=q(u,0,.9);column(m,c[0],7,c[2],.6,14,stone,stone,8);}}}
  // Portico with six Corinthian columns, wide stairs at its foot.
  const p=wall(cx,-43,0,-1);
  box(cx,-5,-33,25,33,20,stone);box(cx,-5,-45.6,25.6,11,5.6,base);
  for(let i=0;i<6;i++){const q=p((i-2.5)*4.3,0,3.6);column(m,q[0],6,q[2],.85,13.4,stone,0xe3dfd4,detail?12:5);}
  panel(m,p,0,6,22,13,.1,0x8f8c86);
  if(detail)for(let i=0;i<5;i++)m.arch(...p((i-2)*4.3,6.4,.25),angle(p),2.4,8,pane(m,p,i,6),stone);
  box(cx,19.4,-44,26,2.2,6.8,stone);
  ridged(m,cx,-44,7,26.6,21.6,4.8,'z',roof,{end:stone});
  for(let i=0;i<(detail?8:3);i++)box(cx,-5,-49-i*(detail?1:2.6),25-i*(detail?.4:1),10.6-i*(detail?1.3:3.4),detail?1.1:2.7,0xb7b4ab);
  // Attic with the bronze four-horse chariot, 8 m high.
  box(cx,28,-33,20,3.4,14,stone);box(cx,31.4,-33,21,.8,15,stone);box(cx,32.2,-36,7,1.8,6,stone);
  quadriga(m,[cx,34,-36],Math.PI,1.3,bronze);if(!detail){box(cx,34,-38.4,5,1.7,3,bronze);box(cx,34,-34.4,3.4,.6,3,bronze);}
  // Dome, 80 m to the tip of its spire.
  const x=-4.9,z=-11.6,k=detail?28:12;
  box(x,20,z,27,14,27,stone);box(x,34,z,27.8,.8,27.8,stone);
  lathe(m,x,z,[[34.8,11.6],[37,11.6,stone],[37,9.4,stone],[46.4,9.4,stone],[47,11,stone],[48,10.8,stone],[48,9.2,stone],[50.6,9.1,stone],[51,9.6,stone]],k);
  for(let i=0;i<16;i++) {
    const a=i*tau/16;
    if(detail)column(m,x+10.5*Math.sin(a),37,z+10.5*Math.cos(a),.5,10,stone,stone,7);
    const b=a+tau/32,q=wall(x+9.3*Math.sin(b),z+9.3*Math.cos(b),Math.sin(b),Math.cos(b));
    if(detail)m.arch(...q(0,38.4,.15),angle(q),1.6,6,pane(m,q,i,38),stone);else if(i%2)panel(m,q,0,38.4,2.4,6,.5,dark);
  }
  const profile=[[51,9.2],[53,9.25],[56,8.8],[59,7.8],[62,6.2],[64.4,4.2],[66,2.2]];
  lathe(m,x,z,profile.map(([y,r])=>[y,r,copper]),k);
  if(detail)for(let i=0;i<14;i++){const a=i*tau/14,at=([y,r])=>[x+(r+.08)*Math.sin(a),y,z+(r+.08)*Math.cos(a)];for(let j=1;j<profile.length;j++)beam(at(profile[j-1]),at(profile[j]),.17,0xb5dac8);}
  lathe(m,x,z,[[65.6,2.6],[66.2,2.6,copper],[66.2,1.7,copper],[70,1.5,copper],[70.4,2,copper],[72.6,.6,copper],[74,.35,copper],[80,.04,gold]],10);
}

// The entrance and its canopy on the Calle Libertad are at -Z, the front on
// the Avenida 9 de Julio at +Z.
export function teatroColon(m) {
  const {box,face,beam,detail,night}=m, stone=0xd2b48f, pale=0xe5d0b0, roof=0x7f7a72, glass=night?glow(0xffcf88):0x4a4c4c, copper=0x6fa08e;
  wash(m,[dark,roof],.95,0xffd9a4,.003);
  const rows=detail?[[1.2,4.2],[8.4,5.4],[16.6,2.6]]:[[1.2,4],[8.4,8]],o={cornice:pale,rows,bay:5,size:.34,trim:pale,out:.5};
  block(m,0,19,57,77,-5,20.6,stone,{...o,shape:'round'});
  block(m,.6,-34.8,47,30.6,-5,20.6,stone,{...o,shape:'round',only:[1,2,3]});
  block(m,-.6,-53.6,15.4,7.6,-5,17.4,stone,{...o,bay:4.8,shape:'round'});
  // Attic over the eastern half, then the high hall with a gable at each end.
  block(m,0,37.6,56.4,39,20.8,26.8,stone,{cornice:pale,rows:detail?[[22.4,2.4]]:[],bay:5,size:.42,trim:pale,out:.6});
  block(m,-3,18,41.4,66,20.8,31.4,stone,{cornice:pale,rows:detail?[[27.6,2.2]]:[],bay:6,size:.3,trim:pale,out:.6,only:[1,3]});
  ridged(m,-3,18,67.4,43,31.4,6.6,'z',roof,{end:stone});
  for(const s of sides) {
    const p=wall(-3,18+s*33.9,0,s);
    for(const e of sides)beam(p(e*21.8,31.5,.3),p(0,38.2,.3),.6,pale);
    if(detail){m.arch(...p(0,32.6,.2),angle(p),6,3.4,glass,pale);box(...(([x,,z])=>[x,37.8,z])(p(0,0,-.6)),2.2,1.8,1.6,pale);for(const e of sides)box(...(([x,,z])=>[x,31.6,z])(p(e*21.4,0,-.6)),2,2.4,2,pale);}
  }
  // Grey roofs behind the parapets.
  for(const [x,y,z,w,d] of [[0,20.8,.2,54,34],[.6,20.8,-34.8,44,27],[0,27,37.6,53.6,36]])box(x,y,z,w,.16,d,roof);
  // East front: pavilions with small pediments, columns between tall windows.
  const e=wall(0,57.5,0,1);
  for(const s of sides) {
    box(s*23,-5,57.6,10.6,26,2.4,stone);box(s*23,20.4,57.8,11.6,.8,3,pale);
    const q=(u,y,d=0)=>e(u+s*23,y,d+1.4);
    face(pale,q(-5.8,21.2,.2),q(5.8,21.2,.2),q(0,23.8,.2));for(const k of sides)beam(q(k*5.8,21.2,0),q(0,23.9,0),.35,pale);
    if(detail)m.arch(...q(0,8.6,.1),angle(e),2.8,5.6,glass,pale);
  }
  for(const u of detail?[-15.6,-13.2,-7.6,-5.2,-2.4,2.4,5.2,7.6,13.2,15.6]:[-14,-5,5,14]){const q=e(u,0,1);column(m,q[0],7.4,q[2],.5,12.2,pale,pale,8);}
  box(0,6.4,58.2,46,1,2.2,pale);box(0,19.6,58.2,36,1,2.6,pale);
  if(detail){for(let i=0;i<5;i++)panel(m,e,(i-2)*6.4,22.2,4,2.6,.2,pale);for(let i=0;i<9;i++)figure(m,...e((i-4)*6.8,27.2,-1.4),1.8,pale);}
  const awning=(p,w,y)=>{face(copper,p(-w/2,y+2,.4),p(-w/2,y,5.4),p(w/2,y,5.4),p(w/2,y+2,.4));face(copper,p(w/2,y+1.8,.4),p(w/2,y-.2,5.4),p(-w/2,y-.2,5.4),p(-w/2,y+1.8,.4));for(const u of [-w/2,-w/6,w/6,w/2])beam(p(u,-3,5.1),p(u,y,5.1),.13,0x3f4a45);};
  awning(e,18,4.4);
  // West front with the great canopy and balustrades.
  const w=wall(-.6,-57.4,0,-1);awning(w,14,4.6);
  box(-.6,17.6,-53.6,16.4,1,8.6,pale);
  if(detail)for(const u of [-6,-2,2,6]){const q=w(u,0,.7);column(m,q[0],7.4,q[2],.5,9.6,pale,pale,8);}
  hip(m,.6,-33,30,22,20.8,3.4,roof,7);
}

// The avenue is at -Z. The palace is the western part of the block (-X), its
// neighbour the eastern part.
export function palacioBarolo(m) {
  const {box,beam,detail,night}=m, stone=0xc6c2b6, pale=0xd9d5c9, slate=0x5e7a6c, lamp=night?glow(0xfff2c4):0xd8e2e0;
  wash(m,[dark,slate],.75,0xffe3b4,.0035);
  const X=-14.6,W=29.6,D=42.4;
  lot(m,[[.2,-21.2],[29.6,-21.2],[28.3,21.1],[.2,21.1]],-5,31,0xb9b2a4,pale,{bay:4.4,rows:Array.from({length:detail?8:2},(_,i)=>detail?[1.6+i*3.7,2.3]:[2+i*14,12]),size:.4,trim:pale});
  const floors=Array.from({length:12},(_,i)=>[6.4+i*3.5,2.2]),far=[[2,42]];
  block(m,X,0,W,D,-5,48.4,stone,{bay:3.6,rows:detail?floors:far,size:.44,trim:pale,only:[0,1,2,3]});
  // Bow windows with balconies in two bands each side of the middle.
  const p=wall(X,-D/2,0,-1);
  for(const s of sides)for(const u of [6.6,12.2]) {
    const x=X+s*u;
    for(let i=0;i<(detail?11:1);i++) {
      if(detail){m.tower(x,9.6+i*3.5,-D/2,1.7,2.6,1.7,stone,8);m.tower(x,12.2+i*3.5,-D/2,2,.5,2,pale,8);panel(m,p,s*u,10.2+i*3.5,1.7,1.7,1.66,pane(m,p,u*s,i));}
      else box(x,9,-D/2,3,38,3,stone);
    }
  }
  // None on the party wall: the next house touches it.
  if(detail)for(const y of [5.4,20,34])box(X+.22,y,0,W+.45,.6,D+.9,pale);
  box(X,48.4,0,W+1.4,1,D+1.4,pale);
  // Mansard with two rows of round dormers.
  hip(m,X,0,W+.4,D+.4,49.4,8.6,slate,3.4);
  if(detail)for(const s of sides)for(const u of [5.6,9,12.4])for(const [y,d] of [[50,-.6],[54,-2.2]]){box(X+s*u,y,-D/2-d+.6,2.2,3,2.4,pale);m.arch(...p(s*u,y+.4,d+.72),angle(p),1.4,2.2,pane(m,p,u,y),pale);}
  // Entrance arch, 3 storeys high.
  box(X,-5,-D/2-.3,11,16.4,1.6,pale);m.arch(...p(0,-.4,1.2),angle(p),6.4,10.4,night?glow(0xffcf86):0x35332f,pale);
  // The tower grows out of the front: shaft, corbelled turrets and lighthouse.
  const z=-D/2+6.4;
  block(m,X,z,9.8,11.6,10,74,stone,{bay:3,rows:detail?Array.from({length:18},(_,i)=>[12+i*3.45,2.1]):[[14,58]],size:.5,trim:pale});
  if(detail)for(const y of [58,66,73.4])box(X,y,z,10.8,.7,12.6,pale);
  const n=detail?16:8;
  for(const a of sides)for(const b of sides)lathe(m,X+a*5,z+b*5.8,[[62,.4],[65,1.7,pale],[72,1.7,stone],[72.8,2,pale],[74.6,1.4,stone],[76,.2,stone]],detail?8:5);
  for(const [q] of walls(X,z,9.8,11.6))if(detail)m.arch(...q(0,66.6,.3),angle(q),4.4,6,pane(m,q,0,66),pale);
  lathe(m,X,z,[[74,5.4],[81,5.2,stone],[81.6,6.3,pale],[82.4,6.3,pale],[82.6,4.6,pale],[86.6,4.4,stone],[87.2,5.2,pale],[88,5,pale],[88.2,3.4,pale],[90,3.2,stone],[90.4,3.6,pale]],n);
  if(detail)for(let i=0;i<8;i++){const a=(i+.5)*tau/8,q=wall(X+5.2*Math.sin(a),z+5.2*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...q(0,75.4,.1),angle(q),1.6,4,pane(m,q,i,75),pale);m.tower(X+5.6*Math.sin(a),82.4,z+5.6*Math.cos(a),.5,2.6,.1,pale,6);}
  // The lamp stands for the rose of Dante's paradise.
  lathe(m,X,z,[[90.4,2.3],[94.4,2.3,lamp],[94.8,2.8,pale],[96.6,1.5,slate],[97.6,.4,slate],[100,.06,pale]],detail?12:6);
}

// The deck runs along Z from the old docks at -Z to the new side at +Z.
export function puenteDeLaMujer(m,site) {
  const {box,face,beam,detail,night}=m, white=0xf0efea, side=0xd5d4cd, wood=0x9a8468, footing=0x4a4a4c;
  wash(m,[footing],.7,0xe9f0ff,.004);
  const [a,b]=site.ends,H=z=>4.4+1.6*(1-((z-a)/(b-a)*2-1)**2),w=site.halfWidth,n=detail?40:12;
  for(let i=0;i<n;i++) {
    const p=a+(b-a)*i/n,q=a+(b-a)*(i+1)/n,y=H(p),v=H(q);
    face(wood,[-w,y,p],[-w,v,q],[w,v,q],[w,y,p]);
    face(side,[-w*.35,y-1.5,p],[w*.35,y-1.5,p],[w*.35,v-1.5,q],[-w*.35,v-1.5,q]);
    for(const s of sides) {
      const f=(c,...r)=>face(c,...(s>0?r:r.reverse()));
      f(white,[s*w,y-.4,p],[s*w,y,p],[s*w,v,q],[s*w,v-.4,q]);
      f(side,[s*w*.35,y-1.5,p],[s*w,y-.4,p],[s*w,v-.4,q],[s*w*.35,v-1.5,q]);
      beam([s*(w-.15),y+1.1,p],[s*(w-.15),v+1.1,q],.06,side);
      if(detail)for(const t of [0,.5])beam([s*(w-.15),y+(v-y)*t,p+(q-p)*t],[s*(w-.15),y+(v-y)*t+1.1,p+(q-p)*t],.05,side);
    }
  }
  // Section of the deck at both ends.
  for(const z of [a,b]){const y=H(z),q=[[-w,y,z],[-w,y-.4,z],[-w*.35,y-1.5,z],[w*.35,y-1.5,z],[w,y-.4,z],[w,y,z]];if(z===a)q.reverse();for(let i=2;i<6;i++)face(side,q[0],q[i-1],q[i]);}
  // Piers in the dock: the pivot below the mast and the two fixed ends.
  const P=28,E=4.6;
  for(const [x,z,r,t] of [[1.6,P,4.2,.1],[0,48.5,1.9,.9],[0,-54,1.9,.9]])lathe(m,x,z,[[-7,r],[1.4,r,footing],[1.4,r*.96,footing],[H(z)-2,r*1.05,white],[H(z)-t,r*1.35,white]],detail?16:8);
  // The needle stands on the north edge of the deck, +X, and leans to the
  // west. The walkway passes beside it.
  const tip=[2.6,H(-24)+34,P-38],foot=H(P),line=[[0,3.2,1.9],[.1,2.6,1.7],[.28,1.6,1.3],[.62,1,.9],[1,.22,.22]];
  const base=[E,foot+.4,P+1],mid=t=>[E+(tip[0]-E)*t,base[1]+(tip[1]-base[1])*t,base[2]+(tip[2]-base[2])*t];
  const u=[0,tip[2]-base[2],-(tip[1]-base[1])],l=Math.hypot(u[1],u[2]);
  const ring=([t,h,s])=>{const c=mid(t),d=[0,-u[1]/l*h,-u[2]/l*h];return [[c[0],c[1]+d[1],c[2]+d[2]],[c[0]+s,c[1],c[2]],[c[0],c[1]-d[1],c[2]-d[2]],[c[0]-s,c[1],c[2]]];};
  for(let i=1;i<line.length;i++)m.skin(ring(line[i-1]),ring(line[i]),white,i===line.length-1);
  face(white,...ring(line[0]).reverse());
  // A tapering back runs the thrust into the eastern half of the deck.
  {
    const back=H(P+22)-1.2,rib=([x,w,y0,y1,z])=>[[x-w,y0,z],[x+w,y0,z],[x+w*.3,y1,z],[x-w*.3,y1,z]];
    const list=[[E,1.9,foot-1,foot+4.4,P-1.5],[E,1.8,foot-1,foot+3.2,P+5],[E-.6,1.2,foot-1.1,foot+1.2,P+13],[E-1.1,.4,back,back+1.1,P+22]].map(rib);
    for(let i=1;i<list.length;i++)m.skin(list[i-1],list[i],white,false);
    face(white,...list.at(-1));face(white,...list[0].toReversed());
  }
  const c=detail?19:6;
  for(let i=0;i<c;i++){const t=.3+.68*i/(c-1),d=mid(t),z=P-22-(P-22+51.5)*(i+1)/c;beam(d,[w-.3,H(z)+.1,z],detail?.05:.1,night?0xdfe4ea:0xc9ccce);}
}

// Two wings meet in a stepped tower. The Plaza San Martín is at -X.
export function kavanagh(m) {
  const {box,detail}=m, plaster=0xc4c0b6, trim=0xd4d1c8;
  wash(m,[dark],.45,0xffe9c8,.002);
  const floors=(from,to)=>detail?Array.from({length:Math.floor((to-from-1)/3.65)},(_,i)=>[from+1.2+i*3.65,1.9]):[[from+2,to-from-4]];
  const mass=(plan,y,top,bay=3.7)=>{lot(m,plan,y,top,plaster,trim,{bay,rows:floors(Math.max(0,y),top),size:.4,lip:.14,trim,shortest:3});m.skin(inset(plan,-.12).map(([x,z])=>[x,top-.2,z]),inset(plan,-.12).map(([x,z])=>[x,top+.9,z]),trim,false);};
  // Steps rise from the ends of both wings to the tower at their meeting.
  mass([[31.9,-21.9],[32.5,-7.6],[21,-8.1],[21,-21.9]],-5,49);
  mass([[21,-21.9],[21,-8.1],[11.4,-8.5],[11,-21.9]],-5,63);
  mass([[26.8,11.7],[19.3,22],[10.6,16],[18.2,5.6]],-5,49);
  mass([[18.2,5.6],[10.6,16],[1.6,9.8],[9.9,-.2]],-5,63);
  mass([[11,-21.9],[11.4,-8.5],[9.9,-.2],[1.6,9.8],[-7.4,3.6],[-7.4,-21.9]],-5,80);
  mass([[-7.4,-21.9],[-7.4,3.6],[-18,-3.7],[-18,-21.9]],-5,70);
  mass([[-18,-21.9],[-18,-3.7],[-28.8,-11.1],[-32.4,-15.8],[-32.2,-19.2],[-29.1,-21.9]],-5,56);
  mass([[7.6,-19.4],[8,-5],[-1.4,4],[-9,-1.4],[-9,-19.4]],78,97);
  mass([[4.8,-16.8],[5,-6.4],[-1.2,-.6],[-6.6,-4.6],[-6.6,-16.8]],96,110);
  // Water tank and plant below the flat top, in dark metal.
  box(-.8,110,-9.6,9,7,9.6,0x5a5d5c);box(-.8,117,-9.6,7,3,7.6,plaster);
  m.beam([-.8,120,-9.6],[-.8,132,-9.6],.16,0x8b8d8d);
}

// The pitch runs along X. Three steep stands and a wall of boxes at -Z.
export function bombonera(m) {
  const {box,face,beam,detail,night}=m, blue=0x1f3f86, deep=0x18305f, yellow=0xe9b92a, concrete=0x8f9399, grass=0x4c8c3b;
  wash(m,[dark],.9,0xdfe8ff,.001);
  const inner=[[-55.4,-56],[-56.4,-38],[-57,-18],[-56,2],[-52,12.4],[-40,16.8],[-8,18.6],[33,17.6],[56,13.4],[61,-6],[61.6,-22],[61,-41],[59,-56]];
  const outer=[[-91.4,-57.3],[-94,-29],[-92.5,4.8],[-89.5,23.9],[-84.1,39.3],[-76.2,46.6],[-62.2,51.5],[-35.2,55.8],[11.3,57.3],[36.1,56],[55.9,52.8],[68.9,48.9],[79.6,42.8],[86.5,33.6],[90.3,21.8],[92.5,8.7],[94.2,-28.4],[91.7,-57.2]];
  const n=detail?66:24;
  const walk=path=>{const s=[0];for(let i=1;i<path.length;i++)s.push(s[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));return Array.from({length:n+1},(_,k)=>{const d=s.at(-1)*k/n;let i=1;while(i<s.length-1&&d>s[i])i++;const t=(d-s[i-1])/(s[i]-s[i-1]);return path[i-1].map((v,j)=>v+(path[i][j]-v)*t);});};
  const A=walk(inner),B=walk(outer),at=(k,t,y)=>[A[k][0]+(B[k][0]-A[k][0])*t,y,A[k][1]+(B[k][1]-A[k][1])*t];
  const strip=(t0,y0,t1,y1,col)=>{for(let k=0;k<n;k++)face(typeof col==='function'?col(k):col,at(k+1,t0,y0),at(k,t0,y0),at(k,t1,y1),at(k+1,t1,y1));};
  const seat=c=>k=>detail&&k%6===0?concrete:c;
  // Three tiers, each steeper than the one below: blue, yellow, blue.
  strip(0,-4,0,2.4,concrete);strip(0,2.4,.34,9.4,seat(blue));strip(.34,9.4,.34,12.4,deep);
  strip(.3,12.4,.62,21,seat(yellow));strip(.62,21,.62,24,deep);
  strip(.56,24,.95,37.4,seat(blue));strip(.95,37.4,.95,38.6,yellow);
  for(const [t0,y0,t1,y1] of [[.34,9.4,.3,12.4],[.62,21,.56,24]])strip(t0,y1-.02,t1,y1,deep);
  // Outside: a blue base, the open yellow ramps, a blue crown.
  const out=(t0,y0,t1,y1,col)=>{for(let k=0;k<n;k++)face(col,at(k,t0,y0),at(k+1,t0,y0),at(k+1,t1,y1),at(k,t1,y1));};
  out(1,-5,1,11,blue);out(.985,11,.985,24,deep);out(1,24,1,31,blue);out(1,31,.95,38.6,blue);
  // One broad yellow band behind blue trusses.
  out(1.004,13,1.004,21.6,yellow);
  if(detail){for(let k=0;k<=n;k+=2)beam(at(k,1.01,-4),at(k,1.01,31),.5,blue);for(let k=0;k<n;k++)beam(at(k,1.01,k%2?13.4:21.2),at(k+1,1.01,k%2?21.2:13.4),.28,blue);}
  for(const k of [0,n]){const q=[at(k,0,-4),at(k,1,-5),at(k,1,31),at(k,.95,38.6),at(k,.56,24),at(k,.3,12.4),at(k,0,2.4)];for(let i=2;i<q.length;i++)face(deep,...(k?[q[0],q[i],q[i-1]]:[q[0],q[i-1],q[i]]));}
  // Boxes on the Calle Del Valle Iberlucea, steep as a wall.
  box(2,-5,-62,113,31,10,blue);box(2,26,-61.4,113,1,12,0xa9adae);
  const p=wall(2,-57,0,1);
  for(let i=0;i<(detail?6:2);i++)panel(m,p,0,3+i*(detail?3.7:10),108,detail?2.5:8,.12,night?glow(0xffe2a2):0x59707f);
  if(detail){for(let i=0;i<=18;i++)panel(m,p,(i-9)*6,2,.5,23,.24,blue);panel(m,p,0,.2,110,1.8,.2,yellow);}
  windows(m,wall(2,-67,0,-1),{w:110,n:22,rows:[[3,3],[9,3],[15,3],[21,3]],size:.5});
  // Score board and floodlights.
  for(const x of [-66,69]){for(const s of sides)box(x+s*4.4,4,-55,.8,26,.8,concrete);box(x,30,-55,12,11,2.4,deep);panel(m,wall(x,-53.8,0,1),0,31.4,10.4,8,.1,night?glow(0x6f9ad8):0x23303f);}
  for(const [x,z] of [[-76,38],[78,34],[-70,-60],[74,-60]]){beam([x,z<0?-5:20,z],[x,52,z],.5,concrete);box(x,51,z,7,4,.9,night?glow(0xf4f8ff):0xd9dde0);}
  prism(m,inner,-4,1,concrete,0x6f8a55);box(2.4,1,-20,105,.08,66,grass);
  if(!detail)return;
  for(let i=0;i<6;i++)box(2.4-43.75+i*17.5,1.09,-20,8.75,.02,66,0x5a9b47);
  for(const [x,z,w,d] of [[2.4,-20,.3,66],[54.8,-20,.3,66],[-50,-20,.3,66],[2.4,12.9,105,.3],[2.4,-52.9,105,.3]])box(x,1.12,z,w,.02,d,0xf0f2f0);
}
