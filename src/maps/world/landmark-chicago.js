// Chicago's towers and the two monuments of St. Louis and Seattle that rose
// in the same years. The street grids run due north (-Z).
import { glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, edges, outwards, rect, slant, taper } from './landmark-tower-kit.js';

const black=0x3a3e43, frame=0x4a4f55, bronze=[0x455059,0x505b65,0x3d4850], roof=0x55575a, white=0xe6e7e3;

// Willis Tower: nine square tubes of 75 feet, seven of which stop below the top.
export function willis(m) {
  const {detail,night}=m,t=22.86;
  const s={wall:black,roof,glass:bronze,floor:3.92,sill:.4,band:frame,bay:4.57,open:.72,pier:black,deep:.3,lit:.24,blind:0x5b666f,far:3,cope:0};
  const plant=[[116,130],[255,263.5],[348,356.5],[424,442.1]];
  // Runs of tubes with the same height share their walls.
  const tiers=[[-8,203.6,[[-1.5,1.5,-1.5,1.5]]],
    [203.6,269,[[-1.5,.5,-.5,1.5],[-.5,1.5,-1.5,-.5],[.5,1.5,-.5,.5]]],
    [269,365.6,[[-1.5,1.5,-.5,.5],[-.5,.5,-1.5,-.5],[-.5,.5,.5,1.5]]],
    [365.6,442.1,[[-1.5,.5,-.5,.5]]]];
  tiers.forEach(([y,top,parts],k)=>{
    const outline=k===0?rect(-1.5*t,1.5*t,-1.5*t,1.5*t):
      k===1?[[-1.5,1.5],[.5,1.5],[.5,.5],[1.5,.5],[1.5,-1.5],[-.5,-1.5],[-.5,-.5],[-1.5,-.5]].map(p=>p.map(v=>v*t)):
      k===2?[[-.5,1.5],[.5,1.5],[.5,.5],[1.5,.5],[1.5,-.5],[.5,-.5],[.5,-1.5],[-.5,-1.5],[-.5,-.5],[-1.5,-.5],[-1.5,.5],[-.5,.5]].map(p=>p.map(v=>v*t)):
      rect(-1.5*t,.5*t,-.5*t,.5*t);
    let h=y;
    const cuts=plant.filter(([a,b])=>b>y&&a<top);
    for(const [a,b] of cuts) {
      if(a>h)block(m,outline,h,a,{...s,foot:h<0?9:h},k*5+Math.round(a));
      block(m,outline,Math.max(h,a),Math.min(top,b),{wall:black,roof,glass:[0x1d1f22],floor:2.2,sill:.3,band:0x33363a,lit:0,far:3},1);
      h=Math.min(top,b);
    }
    if(top>h)block(m,outline,h,top,{...s,foot:h<0?9:h},k*7+2);
  });
  // The lobby glass on Wacker Drive. The Catalog around the foot is a
  // building of the city.
  block(m,[[34.9,-12.4],[34.9,-35],[20.8,-35],[20.6,-42.4],[40.1,-42.2],[40,-12.4]],-8,10,{...s,floor:5,foot:1},9); // its corner on Franklin Street
  if(detail)for(const [x,z] of [[0,1],[0,-1],[1,0],[-1,0]])panel(m,wall(x*34.3,z*34.3,x,z),0,0,60,8,.2,night?glow(0xe9d2a0):0x59646c);
  m.box(-t/2,442.1,0,40,3.2,16,frame);
  for(const x of [-1,0]) {
    const sect=[[445,2.1],[470,1.9,white],[470.1,1.3,frame],[497,1.1,white],[497.1,.6,frame],[x?527:520.3,.25,night?glow(0xff3a28):0xc9cac6]];
    lathe(m,x*t,0,sect,detail?10:5,true);
  }
}

// 875 North Michigan Avenue: a tapering tube with its bracing outside.
export function hancock(m) {
  const {detail,night,face}=m;
  const at=(k,y)=>{const t=Math.max(0,y)/344;return [[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,z])=>[x*(k[0]+(k[2]-k[0])*t),z*(k[1]+(k[3]-k[1])*t)]);};
  const K=[40.4,25.1,24.4,15.2],ring=y=>at(K,y);
  const s={wall:black,roof,glass:bronze,floor:3.44,sill:.42,band:frame,bay:6,open:.8,pier:black,deep:.25,lit:.26,blind:0x5b666f,far:3};
  m.skin(ring(0).map(([x,z])=>[x,-8,z]),ring(0).map(([x,z])=>[x,0,z]),black,false);
  const levels=[0,61.5,123,184.5,246,307.5,336];
  for(let j=0;j<6;j++)taper(m,ring(levels[j]),ring(levels[j+1]),levels[j],levels[j+1],j===5?{...s,glass:[0x222529],lit:0,band:undefined}:s,j*3+1);
  // Crown of white lamps, then the braces: five and a half crosses a side.
  const top=ring(336),end=ring(344);
  m.skin(top.map(([x,z])=>[x,336,z]),end.map(([x,z])=>[x,344,z]),night?glow(0xf4f3ea):0x8f9496);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    for(let k=0;k<6;k++) {
      const y=levels[k],Y=levels[k+1],a=ring(y),b=ring(Y),w=Math.hypot(a[j][0]-a[i][0],a[j][1]-a[i][1]);
      const p=slant(a[i],a[j],b[i],b[j],y,Y),half=k===5;
      const brace=(u,v,U,V)=>{
        const g=1.05,dx=(U-u)*w,dy=(V-v)*(Y-y),l=Math.hypot(dx,dy),ox=-dy/l*g/w,oy=dx/l*g/(Y-y);
        const q=(e,f)=>p((e-.5)*w,y+f*(Y-y),.42);
        face(0x7b838a,q(u-ox,Math.max(0,v-oy)),q(U-ox,Math.min(1,V-oy)),q(U+ox,Math.min(1,V+oy)),q(u+ox,Math.max(0,v+oy)));
      };
      brace(0.01,0,half?.5:.99,1);brace(.99,0,half?.5:.01,1);
      panel(m,p,0,Y-1.2,w-.5,1.2,.5,0x7b838a);
    }
  }
  m.box(0,344,0,36,5.5,18,frame);
  for(const x of sides)lathe(m,x*12,0,[[349,2],[380,1.9,white],[380.1,1.2,frame],[415,1,white],[415.1,.55,frame],[x<0?457.2:455,.2,night?glow(0xff3a28):0xc9cac6]],detail?10:5,true);
}

// Marina City, two cobs of sixteen petals over open parking decks. The second
// tower stands at the given offset.
export function marinaCity(m,{twin=[54,-27.8]}) {
  const {detail,face,night}=m,floor=0xc9c5ba,under=0x8c8880,n=16,k=detail?2:1;
  const petal=(x,z,y,r)=>Array.from({length:n*k},(_,i)=>{
    const a=i*tau/(n*k),b=Math.abs((i/k)%1-.5)*2,q=r-(detail?2.1*b:.9);
    return [x+q*Math.sin(a),y,z+q*Math.cos(a)];
  });
  for(const [x,z] of [[0,0],twin]) {
    // Afar a third of the slabs is left: the core takes the shade of the rest.
    lathe(m,x,z,[[-8,11],[62,11,detail?0x4d4c48:0x7d7a73],[62,13.2,under],[172,13.2,detail?0x46505a:0x92918b]],n,false);
    const step=detail?1:3;
    // Parking: open decks behind a kerb. Flats: glass behind curved balconies.
    for(let j=0;j<60;j+=step) {
      const y=j<19?4+j*3.05:66+(j-19)*2.62;
      if(j===18)continue;
      const r=j<19?18.8:19.6,low=petal(x,z,y,r),lip=low.map(p=>[p[0],y+(j<19?.75:1.02)*(detail?1:1.5),p[2]]);
      m.skin(low,lip,floor,false);
      // Every second slab closes the view down between the parapets.
      if(detail&&j%2)continue;
      const c=[x,y,z];
      for(let i=0;i<low.length;i++)face(under,low[i],low[(i+1)%low.length],c);
    }
    for(let i=0;i<n;i++) {
      const a=(i+.5)*tau/n,p=wall(x,z,Math.sin(a),Math.cos(a));
      // From afar four lit flats stand for each stack.
      if(!detail&&i%2)panel(m,p,0,70+((i*5)%16)*6,3,3,13.35,night?glow(0xefc38d):0x6a7680);
      if(detail)m.beam([x+16.4*Math.sin(i*tau/n),-6,z+16.4*Math.cos(i*tau/n)],[x+16.4*Math.sin(i*tau/n),171,z+16.4*Math.cos(i*tau/n)],.42,floor);
      if(detail)for(let j=0;j<41;j+=1)if((i*7+j*5)%11<4)panel(m,p,((i+j)%3-1)*1.5,66.9+j*2.62,1.9,1.6,13.35,night?glow([0xefc38d,0xf6dca8,0xc4d0d2][(i+j)%3]):0x6a7680);
    }
    const crown=petal(x,z,171.6,19.6);
    m.skin(crown,crown.map(p=>[p[0],172.8,p[2]]),floor);
    lathe(m,x,z,[[172.6,6.4],[179,6.4,0xb7b3a8]],n,true);
  }
}

// The Gateway Arch. Hannskarl Bandel's curve in feet: the centroid of the
// section runs along y = 693.8597 - 68.7672 cosh(0.0100333 x), and the
// triangle's area grows with the same cosine.
export function gatewayArch(m) {
  const {detail,face,night}=m,f=.3048,n=detail?72:28,c=.0100333,end=299.2239;
  const steel=[0xc9ced1,0xb5bcc0,0xd6dadb];
  if(night)m.floodlight(0xf0ede2,(code,x,y)=>.78-.0022*y);
  let prev;
  for(let i=-1;i<=n+1;i++) {
    const x=i<0?-end:i>n?end:end*Math.sin((i/n-.5)*Math.PI),ch=Math.cosh(c*x);
    const y=i<0||i>n?-9/f:693.8597-68.7672*ch,area=125.1406*ch,side=Math.sqrt(4*area/Math.sqrt(3)),h=side*Math.sqrt(3)/2;
    // Outward normal of the curve; the flat face lies outside, an edge inside.
    const slope=-68.7672*c*Math.sinh(c*x),l=Math.hypot(1,slope),nx=-slope/l,ny=1/l;
    const o=(r,d)=>[d*f,Math.max(-9,(y+(i<0||i>n?0:ny*r))*f),(x+nx*r)*f];
    const ring=[o(h/3,side/2),o(h/3,-side/2),o(-2*h/3,0)];
    if(prev)for(let k=0;k<3;k++) {
      const j=(k+1)%3;
      face(steel[k],prev[k],prev[j],ring[j],ring[k]);
    }
    prev=ring;
  }
  // Windows of the observation room under the top.
  if(detail)for(let i=-7;i<=7;i++)for(const s of sides) {
    const z=i*1.1;
    m.box(s*1.55,190.35-.0045*z*z*3.3,z,.5,.32,.65,night?glow(0xffe6b0):0x2d3338);
  }
}

// The Space Needle, 1962.
export function spaceNeedle(m) {
  const {detail,night}=m,legs=0xe9e7dd,core=0xa7a79a,halo=0xf0eee6,pane=night?glow(0xf3d48e):0x3f4d57;
  m.floodlight(0xfff2d8,(code,x,y)=>.62-.0016*y);
  const n=detail?18:7,R=y=>y<114?4.4+13.8*Math.pow(1-y/114,1.55):4.4+7.2*Math.pow((y-114)/39,2),gap=y=>y<114?1.3+1.9*(1-y/114):1.3+1.4*(y-114)/39;
  for(let k=0;k<3;k++) {
    const a=k*tau/3,c=Math.cos(a),s=Math.sin(a),at=(u,y,r)=>[r*s+u*c,y,r*c-u*s];
    for(const e of sides)for(let j=0;j<n;j++) {
      const y=j?153*j/n:-6,Y=153*(j+1)/n,h=Math.max(0,y);
      pipe(m,at(e*gap(h),y,R(h)),at(e*gap(Y),Y,R(Y)),.85,legs,4);
      if(detail&&e>0&&j%2)m.beam(at(-gap(h),y,R(h)),at(gap(h),y,R(h)),.3,legs);
    }
  }
  // Lift core with its three cabins, the low restaurant level.
  lathe(m,0,0,[[-6,3.3],[153,3.1,core]],6,false);
  if(detail)for(let k=0;k<3;k++){const a=(k+.5)*tau/3;m.box(3.7*Math.sin(a),[24,71,118][k],3.7*Math.cos(a),2,3.4,2,0xd9a53a);}
  const r=detail?40:14;
  // The lower level: three wings between the legs.
  const plan=[];
  for(let k=0;k<3;k++)for(const [u,v] of [[-8.25,6.9],[-8.25,14.5],[8.25,14.5],[8.25,6.9]]) {
    const a=(k+.5)*tau/3;
    plan.push([v*Math.sin(a)+u*Math.cos(a),v*Math.cos(a)-u*Math.sin(a)]);
  }
  prism(m,plan,30,37,halo,halo);
  edges(outwards(plan),(p,w)=>{if(w>5)panel(m,p,0,31.4,w-.6,3.6,.1,pane);});
  // The saucer: underside, glass, white halo, sloping roof and mast.
  lathe(m,0,0,[[147,4],[150.6,11.5,halo],[152.2,16.6,halo],[153,16.8,halo],[156.4,17.6,pane],[157,20.9,halo],[157.7,21,halo],[158,16,halo],[161.6,15.4,pane],[162.6,16.6,halo],[163.4,15.6,halo],[166.4,8.2,halo],[169,5,halo],[169.1,3.4,halo],
    [172,3,core],[172.1,1.3,halo],[178,.5,halo],[184.2,.22,night?glow(0xff3a28):0xc8c8c0]],r,true);
  if(detail)for(let i=0;i<48;i++) {
    const a=i*tau/48;
    m.beam([16.6*Math.sin(a),156.9,16.6*Math.cos(a)],[20.7*Math.sin(a),157.9,20.7*Math.cos(a)],.14,core);
    if(i%2)m.beam([20.4*Math.sin(a),157.9,20.4*Math.cos(a)],[21.6*Math.sin(a),160.8,21.6*Math.cos(a)],.06,0xa9c0ca);
  }
}
