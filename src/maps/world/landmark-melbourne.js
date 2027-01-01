// Melbourne: the two tall towers of Southbank, the spire of the Arts Centre
// and the Cricket Ground. Outlines from OpenStreetMap, sizes from the
// architects and the owners.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, edges, outwards } from './landmark-tower-kit.js';
import { lot } from './landmark-stonework.js';

// 297 metres: a slender core between two lower wings. White lines rule the
// blue glass and the top ten storeys are plated with gold.
export function eureka(m) {
  const {detail,night}=m;
  const blue={wall:0x5f7f99,roof:0x7c868b,glass:[0x54789a,0x4b6e90,0x5e82a2],floor:6.4,sill:.1,band:0xd7dde0,bay:4,open:.94,lit:.16,far:4,blind:0x7e9cb2,foot:20};
  const grey={...blue,wall:0x59636b,glass:[0x3f4b55,0x46535e,0x384550],floor:3.2,sill:.34,band:0x9aa3a8,far:5};
  const core=[[-3.6,11.7],[-25.8,-6],[-20.7,-7.6],[-20.6,-11],[-1.4,-11.7],[-.6,-13.9],[24.8,4.4],[21,8],[21.5,10.5],[-2.1,10.6]];
  block(m,core,-12,262,blue,3);
  block(m,[[-26,16.1],[-20,-1.3],[-3.6,11.7],[-2.1,10.6],[4.1,10.6],[-.1,24]],-12,177,grey,5);
  block(m,[[7.5,-11.9],[-2.8,-11.3],[1.6,-26.1],[24.8,-18.1],[18.3,-.4],[7.7,-8.1]],-12,207,grey,8);
  // Gold glass round the observation deck and its parapets of two heights.
  const gold={wall:0xb08a3c,roof:0x8a7f63,glass:[0xc79a3e,0xb98b33,0xd3a94d],floor:3.3,sill:.12,band:0x94732f,bay:3.4,lit:.1,far:3,blind:0xdab968};
  const crown=[[5.8,10.6],[-7.6,10.8],[-7.9,4.3],[-6.1,-2.5],[-7.3,-3.4],[-11.6,2.8],[-17.3,-.8],[-14.4,-4.9],[-20.6,-4.9],[-20.6,-11],[7.5,-11.9],[7.8,-5.3],[6,1.4],[8,1.9],[12.1,-4.8],[17.7,-.5],[14.8,3.6],[20.5,3.8],[21.5,10.5]];
  block(m,crown,262,292,gold,2);
  prism(m,outwards([[-7.6,10.8],[-7.9,4.3],[-6.1,-2.5],[-4,-11.3],[7.5,-11.9],[7.8,-5.3],[6,1.4],[5.8,10.6]]),292,297.3,0xc79a3e,0x8a7f63);
  // The red stripe stands for the blood shed at the stockade of 1854.
  const red=night?glow(0xd8342c):0xc2302a;
  for(const [x,z,nz] of [[-1,10.7,1],[-6,-11.5,-1]])panel(m,wall(x,z,0,nz),0,256,1.9,38,.45,red);
  // Podium of ten storeys with parking behind perforated panels.
  lot(m,[[-45.2,17.8],[-23.6,-9.6],[-15.7,-32.8],[-10.3,-35.7],[26.3,-23.5],[31.6,-37.1],[43.4,-33.5],[30.2,-17.6],[42.3,-13.7],[59,-.9],[72.8,-16],[76.8,-14.2],[56.2,26.8],[53,25.4],[45.7,47]],-12,20,0x9aa4a8,0x8e938c,
    {bay:5,rows:detail?[[.6,3.6],[5.6,2],[9,2],[12.4,2],[15.8,2]]:[[.6,3.6],[6,4.6],[13,4.6]],size:.84,day:0x566a76,warm:0xe9c98e});
}

// A lobed plan of 100 storeys. Under the sky lobby a starburst in gold
// cantilevers six metres over the blue glass.
export function australia108(m) {
  const {detail,night,face}=m, top=316.7;
  const plan=[[-12.8,12.5],[-20.5,12.2],[-20.8,9.2],[-18.5,4.2],[-18.5,1.5],[-19.8,-3.8],[-21.2,-5.8],[-21.2,-11.2],[-1.8,-11.8],[-2.2,-23.5],[5.2,-22.2],[12.8,-23.8],[13.2,-12.2],[20.8,-12.5],[20.8,-8.5],[18.2,-3.2],[17.8,-.2],[19.5,4.8],[21.2,7.2],[21.2,11.2],[1.8,11.8],[2.2,23.5],[-5.8,22.8],[-12.5,24.2]];
  const star=[[14.5,-12.8],[27.2,-13.5],[21.5,-.5],[27.8,11.8],[3.5,12.8],[4.5,30.5],[-4.8,27.2],[-14.2,31.2],[-14.8,13.2],[-28.2,13.8],[-22.5,.8],[-28.8,-11.5],[-3.8,-12.5],[-4.2,-30.1],[5.2,-26.8],[13.8,-30.8]];
  const scale=(r,k)=>r.map(([x,z])=>[x*k,z*k]);
  const glass={wall:0x4c6a80,roof:0x808a8f,glass:[0x436680,0x4b6f89,0x3b5d77],floor:3.15,sill:.16,band:0x7d98a8,bay:3.2,lit:.12,far:7,blind:0x7292a6,blank:2.4};
  const white=(y,Y,k)=>edges(outwards(scale(plan,k)),(p,w)=>panel(m,p,0,y,w+.5,Y-y,.5,night?glow(0x93a3ad):0xd9dedf));
  block(m,plan,-12,210,glass,1);
  white(38,43,1);white(128,134,1);
  // Starburst: out from the walls, upright for three storeys, and back in.
  const gold=[0xc89b45,0xb78a38,0xd6ae5c,0xa97f34], low=scale(star,.79), full=outwards(star), lower=outwards(low);
  const rings=[[lower,203],[full,210.5],[full,217.5],[lower,222]];
  for(let j=1;j<rings.length;j++)for(let i=0;i<full.length;i++) {
    const [a,y]=rings[j-1],[b,Y]=rings[j],k=(i+1)%full.length,parts=detail?4:1;
    const mix=(r,h,t)=>[r[i][0]+(r[k][0]-r[i][0])*t,h,r[i][1]+(r[k][1]-r[i][1])*t];
    for(let q=0;q<parts;q++)face(j===2&&(q+i)%2?night?glow(0xe8bd68):0x6c5a35:gold[(i+q*2+j)%4],mix(a,y,q/parts),mix(a,y,(q+1)/parts),mix(b,Y,(q+1)/parts),mix(b,Y,q/parts));
  }
  prism(m,lower,221.6,222,gold[1],0x8c8467);
  const upper=scale(plan,.93);
  block(m,upper,222,top-4,{...glass,glass:[0x4d728b,0x557b94,0x456982]},9);
  prism(m,outwards(scale(plan,.84)),top-4,top,0x8c9aa2,0x737d81);
  white(top-5,top-3.4,.93);
  // Green podium with the car park.
  const green=[0x6f8a5a,0x7f9a66,0x5f7a4e];
  const pod=outwards([[-28.8,13.8],[-28.8,-26.8],[14.5,-26.8],[27.8,-26.8],[27.8,33.6],[-14,33.6],[-14,13.8]]);
  prism(m,pod,-12,35,0x6f8060,0x83907c);
  edges(pod,(p,w)=>{
    panel(m,p,0,.4,w-1,5,.15,night?glow(0xe2c088):0x55636b);
    const k=Math.max(1,Math.round(w/(detail?2.4:9)));
    for(let j=0;j<(detail?6:2);j++)for(let i=0;i<k;i++)panel(m,p,(i+.5)*w/k-w/2,6.4+j*(detail?4.7:14),w/k*.8,detail?3.9:13,.25,green[(i*2+j)%3]);
  });
}

// The spire of 162 metres flares into a skirt of golden trusses, which hangs
// like a ballet dress over the theatres.
export function artsCentre(m) {
  const {detail,night,beam}=m, white=night?glow(0x8fb4ea):0xe6e7e4, gold=night?glow(0x9a7a3e):0xb99a58, n=detail?32:16;
  const hall=[[24,28.4],[22.8,33.8],[20.9,37.3],[14.7,44.2],[10.5,46.5],[1.5,49.4],[-2.5,49.1],[-10.1,45.6],[-14,42.4],[-19,36.1],[-20.1,31],[-25,-33.2],[-24.2,-39.9],[-22.3,-44.9],[-14.9,-52.7],[-10.1,-54.7],[-5.4,-55.7],[.5,-55.6],[6,-53.9],[10.4,-50.8],[14.7,-46.7],[17.3,-41.6],[21.3,-16.2],[24.3,22.9]];
  const inner=hall.map(([x,z])=>[x*.84,z*.86]);
  prism(m,outwards(hall),-12,6.4,0xa89a86,0xa9a497);
  edges(outwards(hall),(p,w)=>{ if(w>3)panel(m,p,0,.6,w*.9,3.6,.15,night?glow(0xe7bf80):0x4c4a46); });
  prism(m,outwards(inner),6.4,15,0x8d7c66,0x9b978c);
  edges(outwards(inner),(p,w)=>{ panel(m,p,0,9,w,1.6,.3,0xb9ad98);panel(m,p,0,13.4,w+.3,1.6,.5,0xb9ad98); });
  // Skirt: four arches stand on low feet at the corners. r and y of the rim
  // vary with the heading, s runs from the rim to the collar.
  const skirt=(i,s)=>{
    const a=tau*i/n,c=Math.abs(Math.cos(2*a)),R=25.5+14*Math.cos(a)**2, rim=13.6+8.4*c, r=6.4+(R-6.4)*(1-s)**1.25;
    return [r*Math.sin(a),rim+(33-rim)*s**1.5+2.6*c*Math.sin(Math.PI*s),r*Math.cos(a)];
  };
  const rings=detail?6:3;
  for(let j=0;j<rings;j++)for(let i=0;i<n;i++) {
    const a=skirt(i,j/rings),b=skirt(i+1,j/rings),c=skirt(i+1,(j+1)/rings),d=skirt(i,(j+1)/rings);
    beam(a,b,j?detail?.13:.24:.36,gold);beam(a,d,detail?.13:.24,gold);
    if(detail)beam((i+j)%2?a:b,(i+j)%2?c:d,.11,gold);
    // White ribs along the four hips.
    if(i%(n/4)===n/8) {
      beam(a,d,.42,0xdfe0dc);
      // Each corner stands on a pair of feet on the terrace.
      if(!j)for(const u of sides)beam(a,[a[0]*.84+u*1.6,6.2,a[2]*.84-u*1.6*Math.sign(a[0]*a[2])],.34,0xdfe0dc);
    }
  }
  // Lattice spire: four legs on a concave curve, braced crosswise.
  const mast=[[27,8.6],[33,6.2],[40,4.7],[48,3.8],[57,3.2],[67,2.75],[78,2.35],[90,1.95],[103,1.55],[117,1.15],[132,.8],[152,.35]];
  const q=([y,r],k)=>{ const a=Math.PI/4+k*Math.PI/2;return [r*1.3*Math.sin(a),y,r*1.3*Math.cos(a)]; };
  for(let j=1;j<mast.length;j++) {
    const lo=mast[j-1],hi=mast[j],parts=detail?2:1;
    for(let h=0;h<parts;h++) {
      const e=[0,1].map(t=>[lo[0]+(hi[0]-lo[0])*(h+t)/parts,lo[1]+(hi[1]-lo[1])*(h+t)/parts]);
      for(let k=0;k<4;k++) {
        beam(q(e[0],k),q(e[1],k),detail?.3-.012*j:.42,white);
        beam(q(e[0],k),q(e[1],k+1),detail?.16:.24,white);
        if(detail){beam(q(e[0],k+1),q(e[1],k),.16,white);beam(q(e[1],k),q(e[1],k+1),.13,white);}
      }
    }
  }
  lathe(m,0,0,[[15,3.4],[30,2.2,0xc9c9c4],[40,1,0xc9c9c4]],detail?10:5);
  lathe(m,0,0,[[150,.35],[161.4,.16,white],[162,.05,night?glow(0xff4a3a):0xb8443a]],4);
}

// An oval of 174 by 149 metres inside four stands, with six light towers.
export function cricketGround(m) {
  const {detail,night,box,face,beam}=m, n=detail?72:28;
  m.floodlight(0xe8eefc,(c,x,y)=>.24);
  // The field lies 5 metres east and the ring of stands 2 metres west.
  const at=(i,a,b,y)=>{ const t=i*tau/n,k=Math.max(0,Math.min(1,(a-87)/64));return [5-7*k+a*Math.sin(t),y,-1.5-8.5*k+b*Math.cos(t)]; };
  // North of the field glass and steel, in the south precast concrete.
  const south=i=>Math.cos((i+.5)*tau/n)>.12;
  const shell=[[148,136,-12],[148,136,5],[150,138,5.4],[150,138,15],[148,136,15.4],[148,136,26],[149,137,26.4],[146,134,38]];
  for(let j=1;j<shell.length;j++)for(let i=0;i<n;i++) {
    const [a,b,y]=shell[j-1],[A,B,Y]=shell[j],s=south(i),open=j===1||j===3||j===5||j===7;
    const lit=night&&j===1&&i%5;
    face(lit?glow(0x8a7854):!open?0xc9cbc6:s&&j>2&&i%3===1?0x4d5053:!s&&i%4===0?0x5e6d76:s?j===1?0x6d7174:[0xb9b2a4,0xaaa395][(i+j)%2]:j===1?0x616c73:[0x8fa2ac,0x9fb0b8,0x839aa6][(i+j)%3],at(i,a,b,y),at(i+1,a,b,y),at(i+1,A,B,Y),at(i,A,B,Y));
  }
  // Roof: a ring of pale sheets over the upper tier, hung from masts.
  for(let i=0;i<n;i++) {
    const o=(k,e)=>at(k,149-44*e,137-44*e,41+5*e);
    face(i%3?0xaebcb2:0xa3b2a9,o(i,0),o(i+1,0),o(i+1,1),o(i,1));
    const u=p=>[p[0],p[1]-1.6,p[2]];
    face(0x7c8683,u(o(i,1)),u(o(i+1,1)),u(o(i+1,0)),u(o(i,0)));
    face(night?glow(0xf2f0e2):0xe2e6e3,u(o(i,1)),o(i,1),o(i+1,1),u(o(i+1,1)));
    face(0x8d9790,o(i,0),at(i,146,134,38),at(i+1,146,134,38),o(i+1,0));
    if(detail&&i%2===0) { beam(o(i,.02),o(i,1),.45,0xdfe3df);if(!south(i))beam([o(i,.3)[0],o(i,.3)[1]+9,o(i,.3)[2]],o(i,.95),.22,0xdfe3df),beam(o(i,.3),[o(i,.3)[0],o(i,.3)[1]+9,o(i,.3)[2]],.4,0xdfe3df); }
  }
  // Three tiers of seats in green, blue and grey.
  const tiers=[[87.5,75,1.6,109,97,8.6,0x5f7f86],[107,95,11.6,122,110,18.4,0x6b8790],[119,107,21.4,145,133,36,0x5f7b88]];
  let last;
  for(const [a,b,y,A,B,Y,c] of tiers) {
    for(let i=0;i<n;i++) {
      face(i%6?c:0xb4b9b7,at(i,a,b,y),at(i,A,B,Y),at(i+1,A,B,Y),at(i+1,a,b,y));
      const [p,q,h]=last||[87.5,75,.9];
      face(last?night?glow(0xa79b7c):0x5d656a:0x3f6d8e,at(i,p,q,h),at(i,a,b,y),at(i+1,a,b,y),at(i+1,p,q,h));
    }
    last=[A,B,Y];
  }
  for(let i=0;i<n;i++) {
    // Walk behind the last row, under the roof.
    face(0x8d9095,at(i,145,133,36),at(i,147,135,36.2),at(i+1,147,135,36.2),at(i+1,145,133,36));
    if(detail)face(0xe9eee4,at(i,80,67.5,1.04),at(i,80.6,68.1,1.04),at(i+1,80.6,68.1,1.04),at(i+1,80,67.5,1.04));
  }
  // Mown stripes across the oval.
  const strips=detail?16:6;
  for(let i=0;i<strips;i++) {
    const u=-1+2*i/strips,v=-1+2*(i+1)/strips,y=t=>75*Math.sqrt(Math.max(0,1-t*t));
    const at=(t,s)=>[5+87.5*t,.9,-1.5+s*y(t)],c=night?glow([0x3f6a30,0x477537][i%2]):[0x4f7f3a,0x578a41][i%2];
    // The first and the last stripe are round at the boundary.
    const a=i?u:u+.3*(v-u),b=i<strips-1?v:v-.3*(v-u);
    if(!i)face(c,at(u,0),at(a,1),at(a,-1));
    if(i===strips-1)face(c,at(b,1),at(v,0),at(b,-1));
    face(c,at(a,1),at(b,1),at(b,-1),at(a,-1));
  }
  face(0xb9a878,...m.rect(5,1.1,-1.5,3.4,21));
  // Gatehouses at the northern corners of the concourse.
  box(147.3,-12,-99.5,6,21,10,0xb9b2a4);box(-147.9,-12,-99.3,5,17,6,0xb9b2a4);
  // Light towers of 75 metres, their heads lean in over the ground.
  for(let k=0;k<6;k++) {
    const t=tau*(k+.5)/6,x=-2+156*Math.sin(t),z=-10+143*Math.cos(t),sx=-Math.sin(t),sz=-Math.cos(t);
    lathe(m,x,z,[[-12,2.1],[0,2.1,0xb9bdbb],[75,1,0xd4d8d6]],detail?10:5);
    const p=(u,y,d)=>[x+sx*d+sz*u,y,z+sz*d-sx*u];
    const lamp=night?glow(0xfbfbf2):0xc4cacb;
    face(lamp,p(-7,72,-.5),p(7,72,-.5),p(7,85,3),p(-7,85,3));
    face(0x8e9694,p(7,72,-1),p(-7,72,-1),p(-7,85,2.5),p(7,85,2.5));
    for(const u of sides){beam(p(0,68,0),p(u*7,73,-.8),.35,0xb9bdbb);beam(p(0,75,0),p(u*7,84,2.3),.3,0xb9bdbb);}
  }
}
