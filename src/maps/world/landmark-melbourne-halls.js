// Melbourne: Flinders Street Station, the Royal Exhibition Building and the
// Shrine of Remembrance. Outlines from OpenStreetMap, sizes from the heritage
// registers. The dome and the clock tower of the station are measured from
// photographs, since no survey of their heights is published.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { outwards } from './landmark-tower-kit.js';
import { block, column, flag, ridged, saddle, windows } from './landmark-stonework.js';

// Three hundred metres long and one room deep. The entrance stands across the
// corner under the copper dome, the clock tower at the end of Elizabeth Street.
export function flindersStreet(m) {
  const {detail,night,box,face}=m, cream=0xd2b67e, pale=0xe0cb9c, brick=0x9a5c48, copper=0x7b8f80, rib=0x62776a, iron=0x8a4b3e;
  const dark=0x39404a, warm=0xffce86;
  m.floodlight(0xffc27a,(c,x,y)=>.5*Math.max(.1,1-y/60));
  const rows=[[1,4],[6.4,3.4],[11,3],[15,2.4]];
  // The long range with brick panels between cream pilasters.
  for(const [a,b,z0,z1,h] of [[-156.8,-69.9,-10,2.3,17.4],[-29.1,32,-10,.4,18.4],[62.2,109,-10,.4,18.4]]) {
    const L=b-a,x=(a+b)/2,z=(z0+z1)/2,w=z1-z0;
    box(x,-12,z,L,h+12,w,cream);
    box(x,h-1,z,L+.6,1,w+1.4,pale);
    for(const s of sides) {
      const p=wall(x,s>0?z1:z0,0,s),n=Math.round(L/5.2);
      panel(m,p,0,5.8,L-1,h-7.2,.06,brick);
      windows(m,p,{w:L-1.5,n,rows:rows.filter(([y])=>y+2<h-1),size:.52,d:.14,trim:pale,lip:.25,day:dark,warm});
      if(detail)for(let i=0;i<=n;i++)panel(m,p,(i-n/2)*(L-1.5)/n,0,1.1,h-1,.35,cream);
      // Pediments break the long front.
      if(s<0)for(let i=1;i<3;i++) {
        const u=(i/3-.5)*L;
        box(x-u,0,z0-.3,7.4,h+1,1.2,cream);
        saddle(m,x-u,z0-.3,7.8,1.4,h+1,2.2,'z',pale,pale);
        windows(m,wall(x-u,z0-.9,0,-1),{w:6,n:2,rows:rows.slice(0,3),size:.5,trim:pale,day:dark,warm});
      }
    }
    ridged(m,x,z,L,w,h,3.4,'x',iron,{a:5,b:5});
  }
  // Verandas over the pavement and the first platform.
  box(52,4.7,-12.2,160,.35,4.4,0x6d756c);box(-113,4.7,-12.2,84,.35,4.4,0x6d756c);
  box(-25,4.7,3.3,258,.35,6.2,0x8a8f88);
  // Pavilion at the end of Elizabeth Street with two arches and the clock.
  const cx=-49.5;
  box(cx,-12,-5.6,40.6,34,9.8,cream);box(cx,21,-5.6,41.4,1.1,10.8,pale);box(cx,22,-5.6,38,1.8,8.6,cream);
  const q=wall(cx,-10.5,0,-1);
  panel(m,q,0,8.6,38,11,.05,brick);
  windows(m,q,{w:38,n:15,rows:[[10,3.8],[15.4,3.2]],size:.5,d:.16,trim:pale,day:dark,warm});
  for(const u of [-11.6,11.6]) {
    if(detail)m.arch(...q(u,.2,.3),Math.PI,11.6,8,night?glow(0xf0bd74):0x4a5350,pale);
    else panel(m,q,u,.2,11,6.6,.3,night?glow(0xb48d57):0x4a5350);
    for(const d of sides)box(cx-u+d*7,21.6,-9.4,1.8,3.4,1.8,cream);
  }
  for(const u of [-19.4,-4.4,4.4,19.4])panel(m,q,u,0,1.5,21.4,.45,cream);
  const tx=-53.9,tz=-5.8;
  box(tx,21,tz,8,9,8,cream);box(tx,29.6,tz,9,.9,9,pale);box(tx,30,tz,7.2,6.6,7.2,cream);box(tx,36.2,tz,8.2,.8,8.2,pale);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,nx=Math.round(Math.sin(a)),nz=Math.round(Math.cos(a));
    windows(m,wall(tx+nx*4,tz+nz*4,nx,nz),{w:5.4,n:2,rows:[[24,5]],size:.5,shape:'round',trim:pale,day:0x4b4640,warm});
    dial(m,wall(tx+nx*3.6,tz+nz*3.6,nx,nz),33.2,1.68,night?glow(0xfff0c8):0xeee6d0,pale,0x2b2b2b);
  }
  for(const s of sides)for(const t of sides)box(tx+s*3.7,30,tz+t*3.7,1,8.2,1,pale);
  lathe(m,tx,tz,[[36.8,3.3],[40.4,3.1,cream],[41,3.6,pale],[42.4,2.9,copper],[44,1.3,copper],[46,.5,copper],[49.5,.05,rib]],detail?12:6);
  // A second pavilion with an entrance half-way to the corner.
  const mid=wall(47.1,-10.4,0,-1);
  box(47.1,-12,-5.5,30.4,34,9.8,cream);box(47.1,21,-5.5,31.2,1.1,10.8,pale);
  panel(m,mid,0,8.6,28,11,.05,brick);
  windows(m,mid,{w:28,n:11,rows:[[10,3.8],[15.4,3.2]],size:.5,d:.16,trim:pale,day:dark,warm});
  for(const u of [-14.4,-5,5,14.4])panel(m,mid,u,0,1.4,21.4,.45,cream);
  for(const u of [-9.7,0,9.7])panel(m,mid,u,.2,6.4,4.2,.3,night?glow(0xb48d57):0x4a5350);
  saddle(m,47.1,-5.5,12,10.4,22,3.6,'z',iron,pale);
  // Corner block. Its front faces the crossing, half-way between both streets.
  const plan=[[151.7,20],[109.2,20],[109,-10.1],[135.7,-10.1],[151.2,4.5],[151.7,11.2]];
  prism(m,outwards(plan),-12,21.4,cream,0xa39c8c);
  const e=wall(143.6,-2.8,.69,-.724);
  for(const [x,z,nx,nz,w] of [[121.8,-10.1,0,-1,26],[151.7,14.6,1,0,10],[130.4,20,0,1,41]]) {
    const p=wall(x,z,nx,nz),n=Math.round(w/5);
    panel(m,p,0,6,w-1,13.6,.06,brick);
    windows(m,p,{w:w-1.4,n,rows:[[1,4],[6.6,4],[12,3.4],[16.6,2.4]],size:.5,d:.14,trim:pale,day:dark,warm});
    if(detail)for(let i=0;i<=n;i++)panel(m,p,(i-n/2)*(w-1.4)/n,0,1,20.4,.35,cream);
    panel(m,p,0,20.2,w+.6,1.4,.45,pale);
  }
  // Great arch between two piers, a row of windows and the pediment above.
  const slab=(u0,u1,y0,y1,d,c)=>{ const a=[e(u0,y0,-4),e(u1,y0,-4),e(u1,y0,d),e(u0,y0,d)];m.skin(a.map(v=>[v[0],y0,v[2]]).reverse(),a.map(v=>[v[0],y1,v[2]]).reverse(),c); };
  slab(-10.8,10.8,-12,23.4,1.6,cream);slab(-11.6,11.6,22.6,23.7,2.5,pale);
  for(const s of sides)slab(s*9.2-1.7,s*9.2+1.7,-12,23,2.3,pale);
  face(cream,e(-11.4,23.7,2),e(11.4,23.7,2),e(0,28.6,2));
  for(const s of sides){const q=[e(s*11.8,23.7,2.3),e(0,29,2.3),e(0,29,-4),e(s*11.8,23.7,-4)];face(pale,...s>0?q.reverse():q);}
  const front=wall(...[e(0,0,1.6)].flatMap(v=>[v[0],v[2]]),.69,-.724), turn=Math.atan2(.69,-.724);
  if(detail) {
    m.arch(...front(0,1.4,.3),turn,13.6,11.4,night?glow(0xe9c48a):0x475450,pale);
    for(let i=-3;i<=3;i++)m.beam(front(i*1.9,2,.5),front(i*1.9,Math.min(12.4,6+Math.sqrt(Math.max(0,46-(i*1.9)**2))),.5),.14,pale);
    m.beam(front(-6.7,5.6,.5),front(6.7,5.6,.5),.34,0x38584a);
    for(let i=-4;i<=4;i++)panel(m,front,i*1.35,4.3,.8,.8,.7,night?glow(0xfff0c8):0xeee6d0);
  } else panel(m,front,0,1.4,12,9.6,.3,night?glow(0xb48d57):0x475450);
  windows(m,front,{w:13,n:7,rows:[[16,4]],size:.6,d:.2,trim:pale,day:dark,warm});
  dial(m,front,25.2,1.1,night?glow(0xfff0c8):0xeee6d0,pale,0x2b2b2b);
  // Ribbed copper dome over the hall and its four small companions.
  const X=137.6,Z=5.4,n=detail?24:12;
  lathe(m,X,Z,[[21,9],[25.4,9,cream],[26,9.5,pale],[26.8,8.4,pale],[29.4,8.4,cream],[30,8.9,pale],[30.8,8.1,pale],[33.2,7.8,copper],[36.2,6.6,copper],[38.8,4.7,copper],[40.4,2.7,copper],[40.8,2.3,rib],[43.4,2,night?glow(0xf0c988):0x8fa294],[43.8,2.6,rib],[45.4,1.4,copper],[46.6,.3,rib],[50,.05,rib]],n);
  for(let i=0;i<n;i+=detail?1:2) {
    const a=tau*(i+.5)/n,c=8.4*Math.cos(tau/2/n);
    panel(m,wall(X+c*Math.sin(a),Z+c*Math.cos(a),Math.sin(a),Math.cos(a)),0,27.1,detail?1.3:2.2,1.9,.1,night?glow(warm):dark);
  }
  if(detail)for(let i=0;i<24;i++) {
    const a=tau*i/24,p=(r,y)=>[X+r*Math.sin(a),y,Z+r*Math.cos(a)];
    for(const [[r,y],[R,Y]] of [[[8.15,30.8],[7.85,33.2]],[[7.85,33.2],[6.65,36.2]],[[6.65,36.2],[4.75,38.8]],[[4.75,38.8],[2.75,40.4]]])m.beam(p(r,y),p(R,Y),.15,rib);
  }
  for(const [x,z] of [[146.6,15.6],[113,15.6],[113,-5.4],[129,-5.4]])
    lathe(m,x,z,[[21,2.5],[23,2.5,cream],[23.5,2.9,pale],[24.4,2.5,copper],[26,1.6,copper],[26.8,.6,copper],[28.6,.05,rib]],detail?10:5);
  if(detail)flag(m,X,50,Z,[0x1f3a7a]);
}

// A great hall of 1880 on a cross plan. An eight-sided dome of slate rises 68
// metres over the crossing, with a triumphal arch towards the fountain.
export function exhibitionBuilding(m) {
  const {detail,night,box,face}=m, cream=0xd9ceb2, pale=0xe8dfc8, slate=0x666d74, sheet=0xaab1b1, lead=0x8b9397;
  const dark=0x40464d, warm=0xffd294;
  m.floodlight(0xffd59a,(c,x,y)=>.48*Math.max(.15,1-y/90));
  const style={trim:pale,day:dark,warm,cornice:pale};
  // Aisles, nave and the lower halls to the north.
  for(const s of sides) {
    block(m,s*50,0,70,48,-12,12.6,cream,{...style,bay:5.8,rows:[[1.2,3.6],[7,3.6]],only:[0,2],shape:'round',out:.6});
    for(const t of sides)face(sheet,...(t>0?[[s*50-35,12.7,24],[s*50+35,12.7,24],[s*50+35,16,10],[s*50-35,16,10]]:[[s*50+35,12.7,-24],[s*50-35,12.7,-24],[s*50-35,16,-10],[s*50+35,16,-10]]));
    block(m,s*50,0,70,20,10,21.9,cream,{...style,bay:5.8,rows:[[16.9,3]],only:[0,2],out:.6});
    ridged(m,s*50,0,70,20.8,21.9,6.4,'x',sheet,{end:cream});
    // East and west fronts: a deep arch in the gable between two pavilions.
    const p=wall(s*85,0,s,0);
    box(s*80,-12,0,10,35.4,21,cream);
    saddle(m,s*80,0,10.4,22.6,23.4,6,'x',sheet,cream);
    box(s*80.2,22.6,0,10.8,1,22.4,pale);
    if(detail) {
      const t=s>0?Math.PI/2:-Math.PI/2;
      m.arch(...p(0,.2,.2),t,16.4,18.4,pale);m.arch(...p(0,.2,.5),t,13,16,night?glow(0xe8bd80):0x5b6468,cream);
      for(let i=1;i<8;i++){const a=Math.PI*i/8;m.beam(p(0,9.8,.8),p(6.3*Math.cos(a),9.8+6.3*Math.sin(a),.8),.14,pale);}
      panel(m,p,0,8.8,13,1,.8,pale);for(const u of [-4.2,0,4.2])panel(m,p,u,.2,2.6,5.6,.9,0x3e4a44);
    } else panel(m,p,0,.2,12.4,15,.4,night?glow(0xb0905f):0x5b6468);
    windows(m,wall(s*85,17,s,0),{w:12,n:4,rows:[[1.2,3.6],[7,3.6]],size:.5,...style});
    windows(m,wall(s*85,-17,s,0),{w:12,n:4,rows:[[1.2,3.6],[7,3.6]],size:.5,...style});
    for(const t of sides) {
      const x=s*74.4,z=t*29.2;
      block(m,x,z,11,11,-12,21,cream,{...style,bay:3.4,rows:[[1.4,4],[8,4],[15,3.4]],shape:'round'});
      // Mansard roof in two slopes with a small lantern and a flagstaff.
      box(x,21,z,11,4.6,11,sheet,7.6,7.6);box(x,25.6,z,7.6,2,7.6,lead,2.6,2.6);
      lathe(m,x,z,[[27.4,1.1],[29,1,pale],[29.4,1.4,pale],[30.4,.1,lead]],detail?8:4);
      if(detail)m.beam([x,30,z],[x,37,z],.09,0xe8e8e4);
    }
  }
  // North hall of the transept.
  block(m,0,-38.5,19.6,45,-12,21.9,cream,{...style,bay:5.8,rows:[[3,4.4],[14,4]],shape:'round'});
  ridged(m,0,-38.5,45,20.4,21.9,6.4,'z',sheet,{end:cream});
  // Square block under the drum.
  box(0,-12,0,32,50,32,cream);box(0,37.4,0,33.4,1.2,33.4,pale);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,nx=Math.round(Math.sin(a)),nz=Math.round(Math.cos(a));
    windows(m,wall(nx*16,nz*16,nx,nz),{w:28,n:8,rows:[[30.6,4.4]],size:.46,shape:'round',...style});
  }
  // South portal: one arch over the full height between twin towers.
  box(0,-12,24.6,15,41.5,18,cream);saddle(m,0,24.6,15.8,18,29.5,4.6,'z',sheet,cream);
  const f=wall(0,33.6,0,1);
  if(detail) {
    m.arch(...f(0,.2,.1),0,13.2,25.4,pale);m.arch(...f(0,.2,.4),0,10.6,23,night?glow(0xe8bd80):0x5b6468,cream);
    for(let i=1;i<8;i++){const a=Math.PI*i/8;m.beam(f(0,17.9,.7),f(5.1*Math.cos(a),17.9+5.1*Math.sin(a),.7),.13,pale);}
    panel(m,f,0,16.6,10.6,1.2,.7,pale);panel(m,f,0,8,10.6,.8,.7,pale);
  } else panel(m,f,0,.2,10,21,.4,night?glow(0xb0905f):0x5b6468);
  for(const s of sides) {
    block(m,s*11,29,7.6,11,-12,34,cream,{...style,bay:3.6,rows:[[2,4.6],[10,4.6],[18,4.6],[27,4.6]],shape:'round'});
    for(const u of sides)for(const t of sides)box(s*11+u*3.2,34,29+t*4.9,.9,2,.9,pale);
    box(s*11,34,29,6,1.4,9,sheet,3,6);
  }
  for(let j=0;j<4;j++)box(0,-4,35+j*.8,15-.1*j,4+.9-.28*j,3,0xb9b2a0);
  // Drum with paired arches, dome of eight slate sides and the gilt lantern.
  const ring=(y,r)=>Array.from({length:8},(_,i)=>{ const a=tau*(i+.5)/8;return [r*Math.sin(a),y,r*Math.cos(a)]; });
  const prof=[[38,12.4],[40.4,12.4,cream],[41,10.1,pale],[48.6,10.1,cream],[49.2,10.9,pale],[50,10.2,pale],[53,9.9,slate],[56,8.7,slate],[58.8,6.6,slate],[61,3.6,slate],[61.6,2,lead]];
  for(let j=1;j<prof.length;j++)m.skin(ring(...prof[j-1]),ring(...prof[j]),prof[j][2],j===prof.length-1);
  for(let i=0;i<8;i++) {
    const a=tau*i/8,c=10.1*Math.cos(tau/16),p=wall(c*Math.sin(a),c*Math.cos(a),Math.sin(a),Math.cos(a));
    windows(m,p,{w:6.6,n:3,rows:[[42.2,5.4]],size:.52,shape:'round',...style,warm:0xe9b674});
    if(detail)for(let j=6;j<prof.length-1;j++)m.beam(ring(...prof[j-1])[i],ring(...prof[j])[i],.3,pale);
  }
  const gold=night?glow(0xf0c060):0xd5ad4e;
  lathe(m,0,0,[[61.4,1.9],[64,1.7,night?glow(0xf3cf92):pale],[64.5,2.2,pale],[65.6,1.5,gold],[66.6,.5,gold],[68,.05,gold]],8);
  if(detail) { m.beam([0,67.6,0],[0,76,0],.08,0xe8e8e4);flag(m,0,75.8,0,[0x1f3a7a]); }
}

// The temple front of the Parthenon on two sides of a cube with a stepped
// pyramid. The light inside is 67 feet above the floor,
// the roof over it ends a little higher.
export function shrineOfRemembrance(m) {
  const {detail,night,box,face}=m, granite=0xb9b3a4, pale=0xcac5b6, shade=0x9b9688, copper=0x4f5451;
  m.floodlight(0xffe6bd,(c,x,y)=>(detail?.52:.62)*Math.max(.2,1-y/50));
  // Two terraces with broad steps on the four sides.
  const F=5.2;
  box(0,-12,0,58,14.4,58,shade);box(0,2.3,0,57,.2,57,0xa9a696);
  box(0,-12,0,42,12+F-.6,46,granite);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a)),n=detail?8:5;
    const out=k%2?21:23;
    for(let j=0;j<n;j++) {
      const d=out+5.9*(j+1)/n,y=2.3+(F-2.9)*(1-(j+1)/n)+.3;
      box(s*d/2,y-.6,c*d/2,c?15:d,.6,c?d:15,pale);
      const e=29+5*(j+1)/n,h=2.3*(1-(j+1)/n)+.05;
      box(s*e/2,-4,c*e/2,c?17:e,4+h,c?e:17,pale);
    }
    for(const u of sides)box(s*25.6+c*u*8.6,2.3,c*25.6+s*u*8.6,c?2:6,2.4,c?6:2,granite);
  }
  // Body with its four corner blocks for the sculpture.
  box(0,F-.6,0,25.4,13.1,25.4,granite);
  for(const s of sides)for(const t of sides) {
    box(s*11.8,F-.6,t*11.6,3.9,9,4.6,granite);box(s*11.8,F+8.4,t*11.6,3.2,2.2,3.8,pale,2.2,2.6);
    if(detail){box(s*12.4,F+2,t*14.2,2,3.4,1.5,pale,1,.9);box(s*12.4,F,t*14.4,2.8,2,2.1,pale);}
  }
  box(0,F+11.9,0,26,.8,26,pale);box(0,F+12.6,0,23.4,1.5,23.4,granite);
  box(0,F+14,0,20.2,1.4,20.2,granite);box(0,F+15.3,0,17,1.1,17,pale);
  // Porticoes with eight Doric columns to the north and south.
  for(const s of sides) {
    const z=s*17.4,p=wall(0,s*18.8,0,s);
    box(0,F-.6,s*15.6,21.6,.7,6.8,pale);
    for(let i=0;i<8;i++) {
      const x=-9.35+i*2.67;
      if(detail)column(m,x,F+.1,z,.72,7.5,pale,pale,12);else box(x,F+.1,z,1.2,7.5,1.2,pale);
    }
    panel(m,wall(0,s*12.8,0,s),0,F+.1,18,7.2,0,night?glow(0x8f7650):0x66625a);
    panel(m,wall(0,s*12.8,0,s),0,F+.1,2.6,5,.1,0x2f2d2a);
    box(0,F+7.5,s*15.6,21.8,1.9,6.6,granite);box(0,F+9.2,s*15.7,22.8,.5,7.4,pale);
    saddle(m,0,s*15.7,22.8,7,F+9.7,2.9,'z',copper,shade);
    const w=wall(0,s*19.25,0,s);
    for(const u of sides){const q=[w(u*11.5,F+9.7,0),w(0,F+12.7,0),w(0,F+12.1,.1),w(u*9.4,F+9.7,.1)];face(pale,...u>0?q:q.reverse());}
    if(detail) {
      for(let i=0;i<15;i++)panel(m,p,-10.5+i*1.5,F+8.1,.6,1.1,.16,shade);
      for(let i=-4;i<=4;i++){const h=2*(1-Math.abs(i)/5.4);box(i*1.9,F+9.8,s*19.15,.8,h,.5,pale,.45,.3);}
      box(0,F+12.4,s*19,.9,1.5,.5,pale,.2,.3);
    }
  }
  for(const s of sides)windows(m,wall(s*12.7,0,s,0),{w:12,n:3,rows:[[F+2.2,3.6]],size:.2,day:0x4a4843,warm:0xd8b478});
  // Eighteen steps up to the skylight and the bronze symbol of glory.
  const steps=detail?18:9,top=F+23,foot=F+16.4;
  for(let i=0;i<steps;i++) {
    const y=foot+(top-foot)*i/steps,w=15.4-11.6*((i+.35)/steps);
    box(0,y,0,w,(top-foot)/steps+.02,w,copper);
  }
  box(0,top,0,3.4,.5,3.4,night?glow(0xffe9b8):0x8c9a94);
  lathe(m,0,0,[[top+.4,1],[top+1.2,.5,0x6d6a52],[top+2,1,0x77735a],[top+3.1,.1,0x6d6a52]],detail?8:4);
}
