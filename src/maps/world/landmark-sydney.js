// Sydney: the tower over Pitt Street, the Queen Victoria Building, St Mary's
// Cathedral and the Crown tower at Barangaroo. Outlines from OpenStreetMap,
// sizes from the owners, the engineers and the heritage register.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { lancet, rose } from './landmark-gothic.js';
import { chance, haze, outwards } from './landmark-tower-kit.js';
import { block, ridged, saddle, spire, windows } from './landmark-stonework.js';

// A shaft of 6.7 metres is stayed by 56 cables in two families, which cross
// in an hourglass between the roof of the shops and the golden turret.
export function sydneyTower(m) {
  const {detail,night,beam}=m, n=detail?28:12;
  const gold=[0xc59a45,0xb58a3a,0xd2aa58], dark=0x6c5733, lit=(day,tone=0xffdf9c)=>night?glow(tone):day;
  lathe(m,0,0,[[-12,3.35],[240,3.35,0x8b8072]],detail?14:7,false);
  if(detail)for(let y=46;y<236;y+=9.6)lathe(m,0,0,[[y,3.36],[y,3.5,0x6f665b],[y+.7,3.5,0x6f665b],[y+.7,3.36,0x6f665b]],14,false);
  // [height, radius, turn in cable spaces] of the rings along the cables.
  const rings=[[40,13.2,0],[142,5.4,4],[192,4.1,6],[238,8.7,10]], count=detail?28:9;
  for(const s of sides)for(let j=1;j<rings.length;j++)for(let i=0;i<count;i++) {
    const at=([y,r,t])=>{ const a=tau*(i+s*t*count/28+(s>0?.5:0))/count;return [r*Math.sin(a),y,r*Math.cos(a)]; };
    beam(at(rings[j-1]),at(rings[j]),detail?.1:.2,0xa9a79f);
  }
  for(const [y,r] of rings.slice(1,3))lathe(m,0,0,[[y-.8,3.3],[y-.6,r+.3,0xb7b2a6],[y+.6,r+.3,0xb7b2a6],[y+.8,3.3,0xb7b2a6]],n,false);
  // Turret: an inverted cone of three storeys, four storeys which lean out,
  // and the plant rooms set back on top.
  const bands=[[234.5,5.2],[237.5,9.4,0x8f7a4a],[239.6,11.8,gold[1]],[240.4,12.3,dark],[242.6,12.7,lit(0x4e5a5e)],[243.4,12.9,gold[0]],[245.6,13.4,gold[2]],[247.6,13.8,lit(0x4e5a5e)],[248.6,14.1,gold[0]],[250,14.5,gold[2]],[252.6,15.1,lit(0x4b585e,0xffe8b8)],[253.6,15.4,gold[0]],[256.2,15.5,gold[2]],[257,14.6,gold[1]],[257.2,11.1,0x8a8273],[259.4,10.9,gold[1]],[260,10.9,dark],[264.6,10.5,gold[0]],[265.2,10.5,dark],[269.4,10.1,gold[2]],[270,9.4,gold[1]],[270.2,7.2,0x8a8273],[275.4,6.8,0xd9d6cc],[276,3.2,0xc9c6bc]];
  lathe(m,0,0,bands,n);
  if(detail)for(let i=0;i<28;i++) {
    const a=tau*(i+.5)/28,p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    beam(p(12.4,240.4),p(15.5,253.6),.13,gold[1]);
    beam(p(11,259.4),p(10.2,269.4),.12,dark);
  }
  lathe(m,0,0,[[276,2.2],[284,1.9,0xe4e2da],[284.4,2.5,0xc9c6bc],[285,1.2,0xc9c6bc],[297,.8,0xe4e2da],[297.4,.42,0xe4e2da],[308.4,.16,0xd6d3c8],[309,.1,night?glow(0xff3b2e):0xb8443a]],detail?8:4);
}

// A shopping arcade a whole block long in Romanesque sandstone, with a copper
// dome over its centre and twenty small ones along the roof.
export function queenVictoria(m) {
  const {detail,night,box}=m, stone=0xb08d63, pale=0xc6a67d, copper=0x86a892, rib=0x6f9180;
  m.floodlight(0xffc98a,(c,x,y)=>.5*Math.max(0,1-y/70));
  const dark=0x39404a, warm=0xffd08a, W=29.4, L=187;
  const cupola=(x,z,y,r)=>{
    if(!detail)return lathe(m,x,z,[[y,r],[y+.8*r,r,stone],[y+1.5*r,r*.78,copper],[y+2.1*r,.1,copper]],5,false);
    lathe(m,x,z,[[y,r],[y+1.5*r*.45,r,stone],[y+.75*r,r*1.1,pale],[y+.85*r,r*.98,pale],[y+1.25*r,r*.92,copper],[y+1.65*r,r*.66,copper],[y+1.9*r,r*.28,copper],[y+2.05*r,r*.16,rib],[y+2.5*r,.05,rib]],detail?10:6);
  };
  // Long sides of 19 metres between a taller middle and two end pavilions.
  box(0,-12,0,W-1.6,31,L-2,stone);
  const ranges=[[-93.5,-72,23.2,W],[72,93.5,23.2,W],[-15.5,15.5,23.4,W+1]];
  for(const [a,b,h,w] of ranges) {
    box(0,-12,(a+b)/2,w,h+12,b-a,stone);
    box(0,h-1,(a+b)/2,w+1,1.1,b-a+1,pale);
    box(0,15.1,(a+b)/2,w+.7,.8,b-a+.7,pale);
    for(const s of sides)box(s*(w/2-.3),h,(a+b)/2,.6,1.1,b-a,pale);
  }
  for(const s of sides) {
    // Awning, shop fronts, tall arches over two storeys and a small arcade.
    for(const [a,b,h,w] of [[-72,-15.5,19,W-1.6],[15.5,72,19,W-1.6],...ranges]) {
      const p=wall(s*w/2,(a+b)/2,s,0), len=b-a, high=h>20;
      windows(m,p,{w:len-1,n:Math.round(len/4.6),rows:[[.4,3.6]],size:.82,day:0x2f363c,warm});
      // The wheel window takes the middle of the block under the dome.
      for(const [x,w,k] of a===-15.5?[[-10.4,8.8,2],[10.4,8.8,2]]:[[0,len-1.4,Math.round(len/4.6)]])
        windows(m,p,{x,w,n:k,rows:[[5.6,8.8]],size:.6,shape:'round',trim:pale,day:dark,warm});
      windows(m,p,{w:len-1.4,n:Math.round(len/2.3),rows:high?[[16.5,4.6]]:[[16,2]],size:.5,shape:high?'round':undefined,trim:high?pale:undefined,day:dark,warm});
      if(detail)for(let i=0,k=Math.round(len/4.6);i<=k;i++)if(a!==-15.5||Math.abs(i-k/2)>1.6)box(s*(w/2+.12),4.4,(a+b)/2-len/2+.5+(len-1)*i/k,.5,high?18.4:14.2,.62,i%2?pale:stone);
    }
    box(s*(W/2+1.1),4.2,0,3.6,.3,L-1,0x59605f);
    for(const [a,b] of [[-72,-15.5],[15.5,72]]) {
      box(s*(W/2-.6),18.6,(a+b)/2,.9,.7,b-a,pale);
      if(detail)for(let i=0;i<14;i++)box(s*(W/2-.6),19.2,a+(i+.5)*(b-a)/14,.5,.9,1.9,stone);
    }
    // The ends look on Market and Druitt Streets.
    const e=wall(0,s*L/2,0,s);
    windows(m,e,{w:28,n:7,rows:[[.4,3.6]],size:.8,day:0x2f363c,warm});
    windows(m,e,{w:28,n:7,rows:[[5.6,8.8]],size:.58,shape:'round',trim:pale,day:dark,warm});
    windows(m,e,{w:28,n:12,rows:[[16.5,4.6]],size:.5,shape:'round',trim:pale,day:dark,warm});
    box(0,4.2,s*(L/2+1.1),W,.3,3.6,0x59605f);
    // Wheel window over the entrance in the middle of each long side.
    const q=wall(s*(W+1)/2,0,s,0);
    panel(m,q,0,.3,8.6,5.4,.3,night?glow(0xffcf8c):0x343b41);
    if(detail) {
      m.arch(...q(0,5.2,.28),s>0?Math.PI/2:-Math.PI/2,9.4,8.8,night?glow(0xf3b976):0x46505a,pale);
      for(let i=1;i<8;i++) { const a=Math.PI*i/8;m.beam(q(0,9.3,.45),q(4.6*Math.cos(a),9.3+4.6*Math.sin(a),.45),.13,pale); }
      for(const u of [-4.6,-1.5,1.5,4.6])m.beam(q(u,.2,.7),q(u,9.1,.7),.3,pale);
    }
  }
  // Glass vault along the ridge.
  const glass=night?glow(0xa88f5e):0x8fa0a3;
  for(const [a,b] of [[-71,-15.5],[15.5,71]]) {
    box(0,19,(a+b)/2,15,1.6,b-a,0xa8a294);
    const arc=[[-6.6,20.6],[-4.6,23],[0,24.2],[4.6,23],[6.6,20.6]];
    for(let i=1;i<arc.length;i++)m.face(i===1||i===4?glass:0x9aa3a2,[arc[i-1][0],arc[i-1][1],b],[arc[i][0],arc[i][1],b],[arc[i][0],arc[i][1],a],[arc[i-1][0],arc[i-1][1],a]);
    if(detail)for(let j=1;j<14;j++)for(let i=1;i<arc.length;i++)m.beam([arc[i-1][0],arc[i-1][1]+.06,a+j*(b-a)/14],[arc[i][0],arc[i][1]+.06,a+j*(b-a)/14],.1,0xd9dad5);
  }
  // Main dome: 19 metres wide and 60 metres high over the crossing.
  const n=detail?24:12;
  lathe(m,0,0,[[23,11.2],[27,11.2,stone],[27.6,11.7,pale],[28.2,10.4,pale],[34.6,10.4,stone],[35.4,11,pale],[36.2,10,pale],[38,9.75,copper],[41.4,8.9,copper],[44.6,7.2,copper],[47,5,copper],[48.4,3,copper],[48.8,3.3,rib],[49.4,2.4,rib],[54,2.2,night?glow(0xd9b07a):0x9bb5a6],[54.5,2.9,rib],[55.6,2.4,copper],[57,1.1,copper],[58,.3,rib],[60,.06,rib]],n);
  for(let i=0;i<n;i++) {
    const a=tau*(i+.5)/n,c=Math.cos(tau/2/n),p=wall(10.4*c*Math.sin(a),10.4*c*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail||i%2)panel(m,p,0,29.2,detail?1.1:2.4,4.6,.12,night?glow(0xf3c07c):dark);
  }
  if(detail)for(let i=0;i<24;i++) {
    const a=tau*i/24,p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    for(const [[r,y],[R,Y]] of [[[9.8,38],[8.95,41.4]],[[8.95,41.4],[7.25,44.6]],[[7.25,44.6],[5.05,47]]])m.beam(p(r,y),p(R,Y),.12,rib);
  }
  for(const s of sides)for(const t of sides) {
    cupola(s*11.6,t*12.4,23.4,2.9);
    cupola(s*11.8,t*90,23.2,3.1);cupola(s*11.8,t*75.6,23.2,2.7);
    cupola(s*11.6,t*48,19.2,2.3);cupola(s*11.6,t*41,19.2,2.3);
  }
}

// Gothic Revival in yellow sandstone. The nave runs north and south with its
// two spires over College Street in the south.
export function stMarys(m) {
  const {detail,night,box,face}=m, stone=0xb39168, pale=0xc6a67b, shade=0x96764f, slate=0x6e7480, lead=0x7f9a90, glass=0x36404c, warm=0xc98f55;
  m.floodlight(0xffcf90,(c,x,y)=>.5*Math.max(.15,1-y/80));
  const X=-.6, cz=-14, north=-54, south=46;
  const pinnacle=(x,z,y,w,h)=>{ box(x,y,z,w,h*.4,w,stone);box(x,y+h*.4,z,w*1.1,h*.6,w*1.1,pale,.06,.06); };
  // Aisles with lean-to roofs, clerestory and the steep roof at 30.3 metres.
  box(X,-12,(north+south)/2,24.3,22,south-north,stone);
  box(X,-4,(north+south)/2,12,24,south-north,stone);
  for(const s of sides) {
    const o=X+s*12.3,i=X+s*6;
    face(lead,...(s>0?[[o,10,south],[o,10,north],[i,13.4,north],[i,13.4,south]]:[[o,10,north],[o,10,south],[i,13.4,south],[i,13.4,north]]));
    const aisle=wall(X+s*12.15,0,s,0),clere=wall(X+s*6,0,s,0);
    const bays=[];for(let z=north+4.6;z<south-6;z+=6.1)if(Math.abs(z-cz)>7.5)bays.push(z);
    for(const z of bays) {
      const u=-s*z;
      if(detail) {
        lancet(m,aisle,u,2.4,2.7,6.2,night?glow(warm):glass,pale,.3,2);
        for(const d of sides)lancet(m,clere,u+d*1.15,14.2,1.3,4.6,night?glow(warm):glass,pale,.2,1);
      } else { panel(m,aisle,u,2.4,2.6,5.6,.1,night?glow(0xa8835a):glass);panel(m,clere,u,14.2,2.6,4.2,.1,night?glow(0xa8835a):glass); }
      // Buttress between the bays with its pinnacle, and the flyer above.
      const z1=z+3.05;
      if(Math.abs(z1-cz)<7)continue;
      box(X+s*12.9,-6,z1,1.9,15.4,1.05,stone);
      pinnacle(X+s*12.5,z1,9.2,1,4.6);
      if(detail) { m.beam([X+s*12.3,11.2,z1],[X+s*6.1,17,z1],.3,pale);pinnacle(X+s*6,z1,19.4,.75,3.2); }
    }
    box(X+s*12.2,9.5,(north+south)/2,.6,.9,south-north,pale);
    box(X+s*6.05,19.6,(north+south)/2,.6,.9,south-north,pale);
  }
  ridged(m,X,(north+south)/2,south-north,12.2,20,10.3,'z',slate,{end:stone});
  if(detail)for(const s of sides)for(let z=north+6;z<south-4;z+=9.2)if(Math.abs(z-cz)>8) {
    box(X+s*3.4,23.4,z,1.5,1.7,1,slate,.1,1);
  }
  // Transept with a rose window to either side, and the chapels beside it.
  box(X,-12,cz,38.6,32,12.4,stone);
  ridged(m,X,cz,38.6,12.6,20,10.2,'x',slate,{end:stone});
  box(X,-12,cz-13.2,37.4,22,14,stone,37.4,14);
  ridged(m,X+15.4,cz-13.2,13.6,6.4,10,3.2,'z',lead,{end:stone});ridged(m,X-15.4,cz-13.2,13.6,6.4,10,3.2,'z',lead,{end:stone});
  for(const s of sides) {
    const p=wall(X+s*19.3,cz,s,0);
    rose(m,p,16.4,3.1,pale,detail?16:8);
    if(detail) { lancet(m,p,0,.2,3.6,7.4,night?glow(0xf3bd78):0x3b3027,pale,.7,2);for(const u of [-3.6,3.6])lancet(m,p,u,8.6,1.3,4.6,night?glow(warm):glass,pale,.2,1); }
    else panel(m,p,0,.2,3.4,6.4,.1,night?glow(0xc08a55):0x3b3027);
    for(const t of sides)for(const [y,h] of [[-6,27]]) { box(X+s*18.9,y,cz+t*5.9,2,h,2,stone);pinnacle(X+s*18.9,cz+t*5.9,21,1.5,6.4); }
    for(const z of [cz-9.6,cz-15.8])windows(m,wall(X+s*18.7,z,s,0),{w:4,n:1,rows:[[2.4,5.4]],size:.6,shape:'pointed',trim:pale,day:glass,warm});
  }
  // Tower over the crossing, 46.3 metres to the pinnacles.
  box(X,20,cz,12.6,20,12.6,stone);
  box(X,39.4,cz,13.4,1,13.4,pale);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,nx=Math.round(Math.sin(a)),nz=Math.round(Math.cos(a)),p=wall(X+nx*6.3,cz+nz*6.3,nx,nz);
    for(const u of [-2.3,2.3])if(detail)lancet(m,p,u,29.6,2.2,8.4,night?glow(0xd99f60):0x2f2f33,pale,.35,2);else panel(m,p,u,29.6,2,7.4,.1,night?glow(0xa8835a):0x2f2f33);
    for(let i=0;i<(detail?5:3);i++)panel(m,p,-5+10*(i+.5)/(detail?5:3),40.4,1.2,1.5,0,pale);
  }
  for(const s of sides)for(const t of sides) { box(X+s*6.2,20,cz+t*6.2,2.1,21,2.1,stone);pinnacle(X+s*6.2,cz+t*6.2,41,1.7,5.3); }
  // Square chancel end in the north with its great window.
  const back=wall(X,north,0,-1);
  if(detail)lancet(m,back,0,6,6.4,15,night?glow(warm):glass,pale,.6,3);else panel(m,back,0,6,6,12,.1,night?glow(0xa8835a):glass);
  for(const s of sides) { box(X+s*6.4,-6,north,2,27,2,stone);pinnacle(X+s*6.4,north,21,1.6,6.2);box(X+s*11.8,-6,north,1.8,17,1.8,stone);pinnacle(X+s*11.8,north,11,1.4,4.6); }
  // South front: twin towers of 46 metres with spires to 74.6.
  const zt=50.2, hw=4.7;
  for(const s of sides) {
    const x=X+s*7.7;
    box(x,-12,zt,9.4,58,9.4,stone);
    for(const y of [13.4,26,44.8])box(x,y,zt,10.1,.8,10.1,pale);
    for(const [nx,nz] of [[0,1],[s,0],[0,-1],[-s,0]]) {
      const p=wall(x+nx*hw,zt+nz*hw,nx,nz),inner=nx===-s;
      if(detail) {
        if(nz>0) { lancet(m,p,0,0,3,8,night?glow(0xf3bd78):0x3b3027,pale,.7,2);lancet(m,p,0,15.6,2.6,8.4,night?glow(warm):glass,pale,.35,2); }
        else if(!inner&&nx)lancet(m,p,0,4,2.4,8,night?glow(warm):glass,pale,.35,2);
        for(const u of [-1.6,1.6])lancet(m,p,u,31,1.9,11,night?glow(0xd99f60):0x2f2f33,pale,.35,2);
      } else for(const [y,h] of nz>0?[[0,7],[15.6,7],[31,10]]:[[31,10]])panel(m,p,0,y,y>30?4.4:2.6,h,.1,night?glow(0xa8835a):0x2f2f33);
    }
    for(const u of sides)for(const t of sides) { box(x+u*4.5,-12,zt+t*4.5,2.1,58.6,2.1,stone);pinnacle(x+u*4.5,zt+t*4.5,46.6,1.7,8); }
    spire(m,x,zt,46,4.3,28.6,pale,8,pale);
    if(detail)for(let k=0;k<4;k++) { const a=k*Math.PI/2;box(x+3*Math.sin(a),48.4,zt+3*Math.cos(a),1.5,4.6,1.5,stone,.1,.1); }
  }
  // Gable, rose and the deep portal between them.
  const f=wall(X,zt+3.4,0,1);
  box(X,-12,zt-1,7,39,8.6,stone);
  saddle(m,X,zt-1,7.2,8.6,27,6.4,'z',slate,stone);
  rose(m,f,20,2.8,pale,detail?16:8);
  if(detail)for(const [w,h,d,c] of [[5.2,10.4,0,pale],[4.3,9.4,.3,shade],[3.3,8.2,.6,night?glow(0xf3bd78):0x3b3027]])lancet(m,wall(X,zt+3.4+d,0,1),0,0,w,h,c,pale,.25,2);
  else panel(m,f,0,0,3.6,7.6,.1,night?glow(0xc08a55):0x3b3027);
  for(let j=0;j<4;j++)box(X,-4,zt+6.4-j*.1,24+2*(3-j)*.5,4.2+(j-3)*.35-.2,3.6+(3-j)*.9,0xb7a688);
  // Chapter hall at the north-east corner.
  block(m,25,-36.4,14,29,-12,10,stone,{bay:4.6,rows:[[2,5.4]],only:[0,1,2],cornice:pale,shape:'pointed',trim:pale,day:glass,warm});
  ridged(m,25,-36.4,29,14.6,10,6.2,'z',slate,{end:stone});
}

// Three petals turn by 60 degrees on their way up to 271 metres. The petal of
// the hotel ends a third of the way, over a podium in a veil of white stone.
export function crownSydney(m) {
  const {detail,face,night,beam}=m, H=271.3, n=detail?36:18, rows=detail?56:16;
  const glass=[0x8fa9b8,0x8aa5b5,0x96afbd,0x85a0b0], frame=0xc4d0d5;
  const size=y=>y<70?20.6+1.6*y/70:22.2-8.6*((y-70)/(H-70))**1.35;
  const turn=y=>(-22+60*Math.max(0,y)/H)*Math.PI/180;
  // Crests of the three petals are round, the folds between them narrow.
  const at=(i,y,lift=0)=>{
    const a=tau*i/n, k=Math.abs(Math.sin(1.5*a)), r=size(y)*(.80+.24*k**.8);
    return [r*Math.sin(a+turn(y)),y+lift,r*Math.cos(a+turn(y))];
  };
  // The roof is cut on a slant, highest over one petal.
  const top=i=>H-13*(.5-.5*Math.cos(tau*i/n));
  let low=Array.from({length:n},(_,i)=>at(i,-12));
  const body=252;
  for(let j=0;j<rows;j++) {
    const Y=body*(j+1)/rows,high=Array.from({length:n},(_,i)=>at(i,Y)),belt=detail&&(j===14||j===36);
    for(let i=0;i<n;i++) {
      const k=(i+1)%n,lit=night&&(!detail||chance(i,j,3)<.24);
      face(lit?glow(detail?[0xf0d6a2,0xd7e1e6,0xe8c78c][(i+j)%3]:haze(i,j)):belt?frame:glass[(i*3+j*(j%2?1:2))%4],low[i],low[k],high[k],high[i]);
    }
    if(detail&&j%2===0&&j>5)for(let i=0;i<n;i++) {
      const g=p=>[p[0]*1.008,p[1],p[2]*1.008],a=g(low[i]),b=g(low[(i+1)%n]);
      face(frame,a,b,[b[0],b[1]+.55,b[2]],[a[0],a[1]+.55,a[2]]);
    }
    low=high;
  }
  const crown=low.map((_,i)=>at(i,top(i))),inner=p=>[p[0]*.93,p[1],p[2]*.93];
  for(let i=0;i<n;i++) {
    const k=(i+1)%n;
    face(night?glow(0xb9cfdc):glass[i%4],low[i],low[k],crown[k],crown[i]);
    face(0x6f8089,inner(low[k]),inner(low[i]),inner(crown[i]),inner(crown[k]));
    face(frame,crown[i],crown[k],inner(crown[k]),inner(crown[i]));
  }
  for(let i=0;i<n;i++)face(0x8d979b,[0,body,0],low[i],low[(i+1)%n]);
  lathe(m,0,0,[[body,6],[262,5.4,0x8a969c],[262.6,1,0x9aa3a6]],detail?12:6);
  // Hotel petal, 110 metres, which peels away to the south-east.
  const petal=outwards([[-5.2,9.2],[-4.7,4.7],[10,-2],[21.5,-6.2],[26.5,3.2],[32.4,20.1],[34.9,37.9],[33.9,45.3],[21,38.9],[10,29.4],[1.2,20.6]]);
  const steps=detail?24:7, pull=(y,[x,z])=>{ const k=1-.16*(y/110)**2;return [12+(x-12)*k,y,10+(z-10)*k]; };
  for(let j=0;j<steps;j++)for(let i=0;i<petal.length;i++) {
    const k=(i+1)%petal.length,y=110*j/steps,Y=110*(j+1)/steps,a=pull(y,petal[i]),b=pull(y,petal[k]),c=pull(Y,petal[k]),d=pull(Y,petal[i]);
    const parts=detail?Math.max(1,Math.round(Math.hypot(a[0]-b[0],a[2]-b[2])/5)):1,mix=(p,q,t)=>p.map((v,o)=>v+(q[o]-v)*t);
    for(let q=0;q<parts;q++)face(night&&(!detail||chance(i*9+q,j,5)<.3)?glow(detail?0xf0d6a2:haze(i,j,5)):glass[(i+q*3+j)%4],mix(a,b,q/parts),mix(a,b,(q+1)/parts),mix(d,c,(q+1)/parts),mix(d,c,q/parts));
    if(detail&&j>6)face(frame,[a[0],a[1]-.3,a[2]].map((v,o)=>o===1?v:v*1.006),[b[0],b[1]-.3,b[2]].map((v,o)=>o===1?v:v*1.006),[b[0],b[1]+.3,b[2]].map((v,o)=>o===1?v:v*1.006),[a[0],a[1]+.3,a[2]].map((v,o)=>o===1?v:v*1.006));
  }
  const lid=petal.map(p=>pull(110,p));
  for(let i=2;i<lid.length;i++)face(0x8d979b,lid[0],lid[i-1],lid[i]);
  // Podium: four tall storeys behind a fan of white ribs.
  const pod=outwards([[-27.5,-33.4],[.7,-25.5],[8.2,-22],[18.1,-12.6],[27,-14.6],[32.4,-2.7],[32.4,20.1],[34.9,37.9],[35.4,92.4],[35.4,111.7],[21,102.8],[1.7,100.8],[-11.7,96.3],[-17.6,72.1],[-18.1,55.2],[-15.6,42.8],[-21.6,33.4],[-22.1,9.7],[-22.6,-4.2],[-26,-18.1]]);
  const roofY=27;
  prism(m,pod,-12,roofY,0x8b9aa2,0x9da39c);
  pod.forEach((a,i)=>{
    const b=pod[(i+1)%pod.length],w=Math.hypot(a[0]-b[0],a[1]-b[1]),p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,(a[1]-b[1])/w,(b[0]-a[0])/w);
    for(const y of [0,6.8,13.6,20.4])panel(m,p,0,y+.5,w,5.6,.1,night?glow(0x9c865f):0x5f747f);
    const k=Math.max(1,Math.round(w/(detail?3.6:12)));
    for(let j=0;j<k;j++) {
      const u=-w/2+w*(j+.5)/k,h=w/k/2;
      if(detail) { beam(p(u,0,.5),p(u,9,.5),.14,0xe6e4dc);beam(p(u,9,.5),p(u-h,roofY+1,.9),.13,0xe6e4dc);beam(p(u,9,.5),p(u+h,roofY+1,.9),.13,0xe6e4dc); }
      else panel(m,p,u,1,h*.6,roofY,.3,0xd9d8d1);
    }
    panel(m,p,0,roofY-.6,w+.6,2,.9,0xe6e4dc);
  });
}
