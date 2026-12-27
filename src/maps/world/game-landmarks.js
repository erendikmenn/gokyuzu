// Each site is a single untextured, vertex-coloured mesh. No model downloads,
// shaders, shadow maps or per-building light objects in the streaming world.
import * as T from 'three';
import { landmarkSites } from './game-landmark-sites.js';

const TAU = 2 * Math.PI, sides = [-1, 1];
const amber = 0xffcd72, red = 0xff3721, ice = 0xa1d5ff;
const limestone = 0xe8d6b8, shadow = 0x4b4540, lead = 0x91a0ad, brass = 0xc5974f;

// Local north = -z. Bake the geographic bearing into vertices and rotate the
// finished mesh only by grid convergence. Two-sided faces also cover open skirts.
function masonry(bearing, night) {
  const vertices = [], indices = [], colours = [], palette = new Map();
  const cs = Math.cos(bearing), sn = Math.sin(bearing);
  const colour = code => {
    if (!palette.has(code)) palette.set(code, new T.Color(code));
    return palette.get(code);
  };
  function face(code, a, b, c, d) {
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    const sun = ((cs*x-sn*z)*-.47 + y*.78 + (sn*x+cs*z)*.4) / (Math.hypot(x,y,z) || 1);
    const lit = code === amber || code === red || code === ice;
    const k = lit ? 1 : (.66 + .34 * sun) * (1 - .88 * night);
    const col = colour(code), start = vertices.length / 3;
    for (const [px,py,pz] of d ? [a,b,c,d] : [a,b,c]) {
      vertices.push(cs*px-sn*pz, py, sn*px+cs*pz);
      colours.push(Math.round(255*k*col.r), Math.round(255*k*col.g), Math.round(255*k*col.b));
    }
    indices.push(start,start+1,start+2);
    if (d) indices.push(start,start+2,start+3);
  }
  function skin(a,b,code,cap=true) {
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length;
      face(code,a[i],a[j],b[j],b[i]);
    }
    if (cap) for (let j=2;j<b.length;j++) face(code,b[0],b[j-1],b[j]);
  }
  const rect = (x,y,z,w,d) => [[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2]];
  function box(x,y,z,w,h,d,col,topW=w,topD=d) {
    skin(rect(x,y,z,w,d),rect(x,y+h,z,topW,topD),col);
  }
  function ring(x,y,z,r,n) {
    return Array.from({length:n},(_,i)=>[x+r*Math.sin(i*TAU/n),y,z+r*Math.cos(i*TAU/n)]);
  }
  function tower(x,y,z,r,h,top,col,n=12) {
    skin(ring(x,y,z,r,n),ring(x,y+h,z,top,n),col);
  }
  function dome(x,y,z,r,h) {
    const n=r<4 ? 8 : r<10 ? 12 : 24, rows=r<4 ? 3 : 5;
    let prev=ring(x,y,z,r,n);
    for (let j=1;j<=rows;j++) {
      const a=j*Math.PI/(2*rows), next=ring(x,y+h*Math.sin(a),z,r*Math.cos(a),n);
      skin(prev,next,lead,false);
      if(r>16) for(let i=0;i<n;i++) beam(prev[i],next[i],.14,0x617283);
      prev=next;
    }
    if (r>=5) tower(x,y+h-.1,z,.31,1.4,.12,brass,6);
  }
  // Flat arched reveals are tangent to the curved stone rather than projecting
  // box-shaped windows. The same profile forms the larger courtyard arcade.
  function arch(x,y,z,angle,w,h,col,trim) {
    const u=Math.cos(angle), v=Math.sin(angle);
    const pos=(dx,dy)=>[x+u*dx,y+dy,z-v*dx];
    const r=w/2, head=h-r, arc=(i,a)=>pos(a*Math.cos(i*Math.PI/6),head+a*Math.sin(i*Math.PI/6));
    face(col,pos(-r,0),pos(r,0),pos(r,head),pos(-r,head));
    for(let j=0;j<6;j++) {
      face(col,pos(0,head),arc(j,r),arc(j+1,r));
      if(trim) face(trim,arc(j,r),arc(j,r*1.2),arc(j+1,r*1.2),arc(j+1,r));
    }
  }
  function beam(a,b,r,col) {
    const u = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize();
    const v = new T.Vector3().crossVectors(u,Math.abs(u.y)>.95 ? new T.Vector3(1,0,0) : new T.Vector3(0,1,0)).normalize();
    const w = new T.Vector3().crossVectors(u,v);
    // A triangular cross section keeps the fine truss members visible at any angle.
    const corners = r<=1.1 ? [[0,1.37],[-1.19,-.685],[1.19,-.685]] : [[-1,-1],[1,-1],[1,1],[-1,1]];
    const section = p => corners.map(([s,t]) => [
      p[0]+r*(s*v.x+t*w.x),p[1]+r*(s*v.y+t*w.y),p[2]+r*(s*v.z+t*w.z)]);
    skin(section(a),section(b),col,false);
  }
  function finish() {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new T.Uint8BufferAttribute(colours,3,true));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { face, skin, rect, box, tower, dome, arch, beam, finish, night: night > .5 };
}

function galata({tower,beam,arch,night}) {
  const stone=0xc6ad96, lintel=0xe3d4bf, leadGrey=0x677281;
  tower(0,-9,0,8.94,46,8.48,stone,32);
  for(const [y,r,h,col] of [[34,8.55,.4,lintel],[35.2,8.85,.68,lintel],[36,9.08,.5,shadow],
    [36.4,8.85,6.5,stone],[42.9,9.15,.4,lintel],[43.3,9.64,.4,shadow],[43.7,9.8,.4,lintel],
    [44,7.94,4.45,lintel],[48.45,8.6,.37,shadow]]) tower(0,y,0,r,h,r,col,32);
  // Narrow lower openings, two stacked crown arcades, corbels and rail.
  for(const [y,r,n,w,h] of [[19,8.8,8,.68,1.3],[28,8.68,8,1.18,2],[32,8.61,16,.78,1.4],
    [37,8.88,16,2.2,4.6],[44.3,7.97,16,1.35,2.8]]) {
    for(let i=0;i<n;i++){
      const a=TAU*i/n;
      arch(r*Math.sin(a),y,r*Math.cos(a),a,w,h,night && y>34 ? amber : 0x363436,y>26?lintel:0);
    }
  }
  for(let j=0;j<32;j++) {
    const pos=(i,r,y)=>[r*Math.sin(i*TAU/32),y,r*Math.cos(i*TAU/32)];
    beam(pos(j,9.62,44),pos(j,9.62,45.45),.095,shadow);
    for(const y of [44.45,45.45]) beam(pos(j,9.62,y),pos(j+1,9.62,y),.095,shadow);
    if(j%2) tower(...pos(j,8.83,36.8),.29,5.8,.27,lintel,6);
    for(const [y,r] of [[49,8.64],[53,6.43],[57,4.23],[61,2.09]]) {
      beam(pos(j,r,y),pos(j+1,r,y),.066,0x363e47);
    }
    if(j%2) beam(pos(j,8.61,49),pos(j,.28,64.2),.077,0xadb0ab);
  }
  tower(0,48.7,0,8.57,15.5,.18,leadGrey,32);
  tower(0,64,0,.62,.98,.42,brass);
  tower(0,64.9,0,.27,2.1,.06,brass);
}

function sanctuary({box,tower,dome,arch,night},site) {
  const old=site.id==='ayasofya', wall=old?0xe2a48d:0xd4c8b4, roof=old?39:37;
  const window=night ? amber : shadow;
  // Extend below the sampled centre to seat the perimeter on sloping streets.
  box(0,-11,old?0:25,82,12,old?113:121,0xb8aa91);
  box(0,-10,0,66,31,63,wall);
  if (old) {
    for (const side of sides) {
      box(0,0,side*38,57,12,14,wall);
      box(0,12,side*38,58,1,15,lead);
      for (let i=-4;i<=4;i++) {
        box(i*6,5,side*45,2.4,5,1,window);
        dome(i*6,13,side*40,3,2.3);
      }
      for(const end of sides) {
        box(side*32,1,end*39,11,15,19,wall);
        dome(side*32,16,end*39,5.3,4);
      }
    }
  }
  box(0,21,0,41,12,45,wall);
  for (const side of sides) {
    for (let j=-2;j<=2;j++) {
      if(old) {
        const h=Math.abs(j)===2 ? 28 : (j===0 ? 16:21);
        box(34*side,0,j*12,10,h,7,0xeac2a1,5,6);
        box(34*side,h,j*12,5.6,1,6.3,lead);
      } else box(31*side,0,j*12,8,27,6,wall,4,5);
      dome(side*25,21,j*12,5.8,4.5);
      if (j<2) {
        for(const y of [5,13]) box(side*33,y,j*12+6,1,4,2.6,window);
        box(side*33,19,j*12+6,1,1,7,limestone);
      }
    }
    tower(0,21,side*21,15,8,15,wall,16);
    dome(0,29,side*21,15,11);
    for (let i=-5;i<=5;i++) arch(i*4.9,12,side*31.58,side<0?Math.PI:0,1.95,5,window,limestone);
    for(let j=-5;j<=5;j++) {
      const a=j*.26+(side<0?Math.PI:0);
      arch(15.05*Math.sin(a),23,side*21+15.05*Math.cos(a),a,1.9,4.6,window);
    }
    tower(0,28,side*21,15.46,.92,15.46,0x5e6c7c,16);
  }
  for(const side of sides) {
    for(let j=-3;j<=3;j++) arch(side*20.66,24.5,j*4.4,side*Math.PI/2,2.2,5,window,limestone);
    for (const end of sides) {
      box(side*19,20,end*19,6,old?17:13,6,wall,5,5);
      dome(side*19,old?37:33,end*19,3.36,2.1);
    }
    if(old) {
      // Recessed tympanum and tall flanking buttresses beneath the dome.
      arch(side*21,17,0,side*Math.PI/2,27,18,0xb5644a,0xffdfb9);
      for (const k of [-1,1]) {
        box(side*22,10,k*16,9,26,6,0xf0b598,7,5);
        box(side*22,35.5,k*16,7.8,1,5.8,limestone);
        box(side*26,5,k*16,8,18,5,0xc6856e,6,4);
      }
      for (let i=-4;i<=4;i++) {
        arch(side*21.15,22.2,i*2.62,side*Math.PI/2,1.5,3.4,window,limestone);
        if(Math.abs(i)<=2) arch(side*21.15,27,i*3,side*Math.PI/2,1.6,3.6,window,limestone);
      }
    } else box(side*20.5,31,0,2,1,46,limestone);
  }
  tower(0,31,0,17.4,roof-31,17.4,wall,24);
  for(let i=0;i<28;i++) {
    const a=TAU*i/28;
    arch(17.43*Math.sin(a),roof-5,17.43*Math.cos(a),a,1.8,4.6,window,limestone);
  }
  tower(0,roof-.6,0,17.89,.62,17.89,0x526272,24);
  dome(0,roof,0,17.8,14);
  tower(0,roof+13,0,.7,4,.12,brass);
  if (!old) {
    box(0,1,56,66,.15,51,limestone);
    for(const x of [-30,30]) box(x,1,56,7,8,51,wall);
    box(0,1,79,65,8,6,wall);
    for (let j=0;j<=8;j++) {
      for(const side of sides) dome(30*side,9,35+j*5.5,3,2.5);
      dome(j*6-24,9,79,3,2.5);
      for(const side of sides) {
        arch(j*6-24,1.2,side>0?82.1:75.9,side>0?0:Math.PI,4.7,7,shadow,limestone);
        arch(26.45*side,1.2,35+j*5.5,-side*Math.PI/2,4.1,7,shadow,limestone);
        arch(33.6*side,2,35+j*5.5,side*Math.PI/2,1.7,3,window);
      }
    }
  }
  for (const side of sides) for (const far of [false,true]) {
    const x=side*35, z=old?(far?52:-49):(far?79:33);
    const h=old?(far?60:57):(far?56:76), n=old?1:(far?2:3);
    tower(x,-8,z,4,19,2.5,old && far && side>0 ? 0xb47056 : limestone);
    tower(x,11,z,2.2,h-22,1.35,old && far && side>0 ? 0xc88265 : limestone);
    tower(x,10,z,2.8,.8,2.8,lead);
    tower(x,h-11.45,z,1.9,.65,2.1,shadow);
    for(let j=0;j<n;j++) {
      const y=h-17-j*9;
      tower(x,y,z,1.7,1.65,2.85,limestone);
      tower(x,y+1.65,z,2.87,.31,2.87,night?amber:shadow);
      tower(x,y+1.96,z,2.83,.77,2.83,limestone);
    }
    tower(x,h-11,z,2.08,11,.15,0x424e5e);
    tower(x,h,z,.26,1.15,.04,brass,6);
  }
}

function crossing({box,beam,face,night},site) {
  const gate=site.id==='golden-gate', steel=gate?0xd8492e:0x8b9fae, road=0x4d5359;
  const {halfWidth:w, ends:[start,end], tower:h}=site, half=site.span/2;
  const depth=gate?7.6:3, top=gate?222:164, low=gate?78:71;
  const crest=s=>gate ? (Math.abs(s)<=half ? 76.2-3*(s/half)**2 : 73.2-(Math.abs(s)-half)*.021)
    : 67-s*s/35800;
  const accent=night ? (gate?amber:ice) : steel;
  // Thin, continuous road panels follow the vertical alignment. The truss,
  // suspension and approaches all meet the same profile at each station.
  for(let a=start;a<end;a+=30) {
    const b=Math.min(a+30,end), ya=crest(a), yb=crest(b);
    face(road,[-w,ya,-a],[w,ya,-a],[w,yb,-b],[-w,yb,-b]);
    face(steel,[-w,ya-depth,-a],[w,ya-depth,-a],[w,yb-depth,-b],[-w,yb-depth,-b]);
    for (const side of sides) {
      const x=w*side;
      beam([x,ya,-a],[x,yb,-b],.75,steel);
      if (gate) {
        const mid=(a+b)/2, y=(ya+yb)/2-depth;
        beam([x,ya-depth,-a],[x,yb-depth,-b],.65,steel);
        beam([x,ya,-a],[x,y,-mid],.55,steel);
        beam([x,y,-mid],[x,yb,-b],.55,steel);
      } else face(steel,[x,ya,-a],[x,yb,-b],[x,yb-depth,-b],[x,ya-depth,-a]);
      if(night) beam([x,ya+.6,-a],[x,ya+2.3,-a],.75,amber);
    }
    beam([0,ya+.1,-a],[0,yb+.1,-b],.28,limestone);
  }
  for(const dir of sides) {
    const z=-dir*half, anchor=gate?half+site.sideSpan:(dir>0?end:-start);
    box(0,-12,z,2*w+20,21,30,0x797775,2*w+13,23);
    for(const y of gate?[26,48,100,126,153,181,209]:[48,102,152]) {
      box(0,y,z,2*w,gate?5:7,6,steel);
    }
    for(const side of sides) {
      const x=w*side;
      box(x,7,z,gate?10:5.3,h-7,gate?16:7,steel,gate?6:3,gate?9:6);
      box(x,h,z,3,2.3,3,red);
      if (gate) {
        for(const y of [9,28,51]) {
          beam([x,y,z],[-x,y+17,z],1.35,steel);
          beam([-x,y,z],[x,y+17,z],1.35,steel);
        }
        // Stepped Art Deco ribs follow the tapered tower legs.
        for (const edge of sides) {
          beam([x+edge*3,9,z+7.8],[x+edge*1.8,222,z+4.6],.63,0xee6948);
          beam([x+edge*3,9,z-7.8],[x+edge*1.8,222,z-4.6],.63,0xc53d28);
          beam([x+side*5,9,z+edge*4],[x+side*3,222,z+edge*2.5],.64,0xe86340);
        }
        box(x,220,z,7.2,4,10,steel);
      }
      const inner=gate?42:32, outerCount=gate?22:15;
      for (let i=0;i<inner;i++) {
        const a=i/inner, b=(i+1)/inner, y=low+(top-low)*a*a;
        beam([x,y,z*a],[x,low+(top-low)*b*b,z*b],.95,accent);
        if (i || dir>0) beam([x,crest(half*a),z*a],[x,y,z*a],.43,steel);
      }
      const outer=t=>top+(crest(anchor)-top)*t-45*t*(1-t);
      for(let i=0;i<outerCount;i++) {
        const a=i/outerCount,b=(i+1)/outerCount, s=half+a*(anchor-half);
        beam([x,outer(a),-dir*s],[x,outer(b),-dir*(half+b*(anchor-half))],.95,accent);
        if(gate && i>0) beam([x,crest(s),-dir*s],[x,outer(a),-dir*s],.4,steel);
      }
      for(let a=gate?anchor+95:half+105;a<(dir>0?end:-start);a+=100) {
        box(x*.71,-8,-dir*a,5,crest(a)-depth+8,7,0x989691);
      }
    }
    if(gate) box(0,-8,-dir*anchor,w*2+18,crest(anchor)+7,43,0xb0a69b,w*2+6,25);
    else box(0,crest(anchor)-depth-12,-dir*anchor,w*2+6,17,22,0x9c9589);
  }
}

function galataBridge({box,beam,face,night}) {
  for(let a=-230;a<230;a+=10) {
    const deck=z=>8.5-Math.max(0,Math.abs(z)-140)*.055;
    const b=a+10, y=deck(a), h=deck(b);
    face(0x5c5a54,[-17,y,a],[-17,h,b],[17,h,b],[17,y,a]);
    for(const side of sides) {
      const x=side*17;
      beam([x,y-.6,a],[x,h-.6,b],.95,0xb8bec1);
      for(const rail of [1.08,2.52]) beam([side*rail,y+.08,a],[side*rail,h+.08,b],.12,0xc4b69f);
      if(a===40 || a===-50) {
        box(x,y,a+5,5,4.2,7,limestone);
        box(x,y+4.2,a+5,5.3,2.8,7.5,night?amber:0x476477);
        box(x,y+7,a+5,6,.9,8,lead);
      }
      if(a%20===0) {
        box(x,y,a,.35,6,.35,shadow);
        box(x,y+6,a,1,1,1,night?amber:limestone);
      }
    }
    if(Math.abs(a+5)>40) {
      box(0,-5,a+5,29,5+y,8,0x526369);
      if(Math.abs(a+5)<150) {
        box(0,1,a+5,34,4.5,10,0xdacfb0);
        for (const side of sides) box(17*side,2,a+5,.35,2.4,8,night?amber:0x285269);
      }
    }
  }
}

function pyramid({box,beam,night,face}) {
  const quartz=0xeeeae3, w=y=>26.9-y*.102;
  box(0,-10,0,33,26,33,0x535a62);
  box(0,16,0,2*w(16),181,2*w(16),quartz,2*w(197),2*w(197));
  // Floor counts decrease with the taper. Independent panes leave a pale
  // concrete grid, including the uninterrupted diagonal corner ribs.
  for (let j=0;j<4;j++) {
    const c=Math.cos(j*Math.PI/2), s=Math.sin(j*Math.PI/2);
    const pos=(x,y,r=w(y)+.07)=>[c*x+s*r,y,c*r-s*x];
    for(let i=-2;i<2;i++) for(const k of sides) {
      beam(pos((i+.5)*12,0,24),pos((i+.5+k*.5)*12,16,24),1.24,quartz);
    }
    for(let i=0;i<45;i++) {
      const y=18+i*3.95, n=Math.floor((2*w(y)-1.7)/2.44);
      for(let k=0;k<n;k++) {
        const x=(k-(n-1)/2)*2.44;
        const colour=night && (i*5+k*7+j)%11<3 ? amber : 0x35434e;
        face(colour,pos(x-.92,y),pos(x+.92,y),pos(x+.92,y+2.23),pos(x-.92,y+2.23));
      }
    }
    beam(pos(w(16),16),pos(w(197),197),.38,quartz);
    for(let k=-3;k<=3;k++) beam(pos(k*1.9,197,6.97),pos(k*.08,259,.29),.13,0xf7f6ee);
  }
  for(const side of sides) {
    const h=side>0?211:205, d=side>0?13.1:9.6;
    box(side*10.4,111,0,8,h-111,d,quartz);
    for(let k=-2;k<=2;k++) box(side*14.41,114,k*d*.16,.13,h-115,.16,0xc9c6be);
    box(side*10.4,h,0,8,1,d,0xb2afa9);
  }
  box(0,197,0,13.8,62,13.8,0xcecdd0,.55,.55);
  box(0,259,0,1.3,1.2,1.3,red);
}

function worldTrade({box,beam,face,tower,rect,night}) {
  const steel=0xc5d9e7;
  box(0,-12,0,62,73,62,0x59819a);
  for(const side of sides) for(let j=-14;j<=14;j++) {
    box(side*31,1,j*2.1,.8,59,.47,steel);
    box(j*2.1,1,side*31,.47,59,.8,steel);
  }
  const a=rect(0,61,0,62,62), b=[[0,417,32],[32,417,0],[0,417,-32],[-32,417,0]];
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    face(0x70b3dc,a[i],a[j],b[i]);
    face(0x4984a2,b[i],a[j],b[j]);
    beam(a[i],b[i],.65,steel);
    beam(a[j],b[i],.65,steel);
    // Horizontal mullions and mechanical floors on the eight triangular facets.
    for(let k=1;k<81;k++) {
      const t=k/81, lerp=(p,q)=>p.map((v,n)=>v+(q[n]-v)*t);
      const l=lerp(a[i],b[i]), m=lerp(a[j],b[i]), r=lerp(a[j],b[j]);
      const colour=night && (k*3+i)%7<2 ? amber : k>75 ? 0x28455a : 0x426782;
      beam(l,m,k>75?1.35:.38,colour);
      beam(m,r,k>75?1.35:.38,colour);
    }
  }
  face(steel,...b);
  tower(0,417,0,14,9,14,0x3d5865,24);
  for(let i=0;i<24;i++) {
    const at=(j,y,r)=>[r*Math.sin(j*TAU/24),y,r*Math.cos(j*TAU/24)];
    beam(at(i,417,16),at(i,438,16),.49,steel);
    for(const y of [426,431,436]) beam(at(i,y,16),at(i+1,y,16),.62,steel);
    if(i%3===0) beam(at(i,421,20),[0,470,0],.29,steel);
  }
  tower(0,426,0,3,78,1.9,steel);
  tower(0,504,0,1.85,36,.6,ice);
  for (let y=437;y<509;y+=12) tower(0,y,0,2.7,2,2.7,shadow);
  tower(0,540,0,1.1,1.3,1.1,red);
}

function liberty({box,beam,tower,night,face,skin}) {
  const stone=0xb99f81, patina=0x81c5b0, fold=0x559684;
  // Eleven-point Fort Wood perimeter, with the pedestal rising from the centre.
  const star=(i,h)=>{
    const r=(i%2?23:31)+(h<0?2:0);
    return [r*Math.sin(i*TAU/22),h,r*Math.cos(i*TAU/22)];
  };
  for(let i=0;i<22;i++) {
    face(0x998e7e,star(i,-8),star(i+1,-8),star(i+1,6),star(i,6));
    face(0xaba18d,[0,6,0],star(i,6),star(i+1,6));
  }
  box(0,6,0,36,2,36,0x8d826e,34,34);
  box(0,7,0,33,10,33,stone,25,25);
  box(0,17,0,25,22,25,limestone,19,19);
  for(let i=-2;i<=2;i++) for(const s of sides) {
    box(i*3.7,25,s*10.5,2,9,1.8,shadow);
    box(s*10.5,25,i*3.7,1.8,9,2,shadow);
  }
  for (const y of [17,37,41]) box(0,y,0,24,2,24,stone);
  for(const side of sides) for(let k=-3;k<=3;k++) {
    box(k*2.8,38,side*9.4,1.2,4,1.8,limestone);
    box(side*9.4,38,k*2.8,1.8,4,1.2,limestone);
  }
  box(0,43,0,19,3,19,stone,16,16);
  box(0,46,0,16,2,16,shadow);
  // Wind-folded robe. Twist the fluted sections towards the weight-bearing
  // leg and give the waist, shoulder and hem distinct elliptical profiles.
  let prev;
  for(const [x,y,z,w,d,turn] of [[0,48,0,6.9,5.4,0],[-.7,51,0,6.4,5.1,.08],
    [-.9,59,.2,5.2,4,.21],[-.5,64,.2,4.5,3.5,.44],[0,67,0,4.1,3.5,.5],
    [0,71,.3,5.2,3.5,.68],[0,73,0,5,2.9,.8],[0,74,0,2,1.7,.9]]) {
    const ring=Array.from({length:36},(_,i)=>{
      const a=i*TAU/36+turn, r=i%2?1.04:.93;
      return [x+r*w*Math.sin(a),y,z+r*d*Math.cos(a)];
    });
    if(prev) skin(prev,ring,patina,false);
    prev=ring;
  }
  for(let k=0;k<6;k++) {
    const line=[[4.1,73.5-k*.65,1.9],[2.3,72-k*.77,3.6],[0,70-k*.83,3.93],
      [-2.1,69-k,3.2],[-4.35,68-k*1.12,1.85],[-5.6,60-k*1.75,.6]];
    for(let i=1;i<line.length;i++) beam(line[i-1],line[i],.37,k%2?fold:patina);
  }
  tower(0,73,0,1.65,3.8,1.4,fold);
  tower(0,75,.36,1.45,2.2,2.17,patina);
  tower(0,77.2,.36,2.17,2.5,2.06,patina);
  tower(0,75.7,-.55,2.3,4,2.51,fold);
  box(0,76.65,2.46,.69,1.15,.72,patina,.42,.33);
  for(const side of sides) {
    beam([side*.3,77.92,2.55],[side*1.36,77.85,2.13],.2,fold);
    beam([side*2,79,1],[side*2.22,74.1,1.75],.51,patina);
  }
  tower(0,79,0,2.86,1.4,2.3,patina,24);
  tower(0,80.4,0,2.3,.7,.6,fold,24);
  for(let i=0;i<24;i++) {
    const t=TAU*i/24;
    beam([2.84*Math.sin(t),79,2.84*Math.cos(t)],[2.5*Math.sin(t),80,2.5*Math.cos(t)],.19,fold);
  }
  for(let i=-3;i<=3;i++) {
    const a=i*.54, x=Math.sin(a), y=Math.cos(a);
    const tip=[5.9*x,79.6+4.3*y,1.2];
    for(const side of sides) face(side===1?patina:fold,
      [2*x-.55*y,79+.8*y+.55*x,.55],[2*x+.55*y,79+.8*y-.55*x,1.27+side*.36],tip);
  }
  // Upright torch, wrist and cuff above the draped sleeve.
  beam([-3.9,72,0],[-5.7,77,1.1],2.08,patina);
  beam([-5.7,76,1.1],[-6.15,80,1.22],1.42,patina);
  tower(-6.15,79.7,1.22,1.47,6.45,.86,patina);
  tower(-6.15,85.4,1.22,1.07,1.9,1.02,fold);
  tower(-6.15,86.9,1.22,.62,1.5,1.88,patina);
  tower(-6.15,88.4,1.22,1.98,.55,1.96,fold);
  tower(-6.15,88.95,1.22,1.22,1.67,1.55,night?amber:brass);
  tower(-6.15,90.62,1.22,1.55,2.38,.08,night?amber:brass);
  // Tablet held obliquely against the left arm, with raised edges and text.
  beam([3.6,72,0],[6,64,1],1.8,patina);
  beam([6,64,1],[5.6,66,4.59],1.29,patina);
  const slab=(x,y,d)=>[4.6+x*.9+y*.38,65-x*.4+y*.91,4.67+d-x*.27-y*.13];
  const panel=d=>[slab(-2.16,-1,d),slab(2.16,-1,d),slab(2.16,6,d),slab(-2.16,6,d)];
  skin(panel(-1.15),panel(0),fold);
  for(let k=0;k<4;k++) beam(panel(0)[k],panel(0)[(k+1)%4],.16,patina);
  for(let k=0;k<4;k++) beam(slab(-1.42,4.8-k*.72,.06),slab(1.42,4.8-k*.72,.06),.08,patina);
  for(let k=0;k<4;k++) beam(slab(2.23,k*.36,0),slab(.64,k*.36,.28),.21,patina);
}

// Reference: toureiffel.paris/en/the-monument/painting-eiffel-tower and
// Wikimedia Commons "Tour Eiffel Wikimedia Commons (cropped)". Progressively
// lighter brown towards the sky. The arches are separate from the load paths.
function eiffel({box,beam,rect,tower,night,face}) {
  const dark=0x796c60, mid=0x93877a, high=0xb6ab99;
  const iron=y=>night ? (y<115 ? amber : 0xe3ad60) : y<57 ? dark : y<115 ? mid : high;
  const brace=night ? 0xab783d : 0x74695f;
  const glass=night ? amber : 0x38454b;
  function lattice(a,b,r,c) {
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      beam(a[i],b[i],r,iron(b[i][1]));
      beam(b[i],b[j],c,iron(b[i][1]));
      beam(a[i],b[j],c,brace);
      beam(a[j],b[i],c,brace);
    }
  }
  for (const sx of sides) for(const sz of sides) {
    box(54*sx,-6,54*sz,18,10,18,0xb9ac96,16,16);
    let prev;
    for(const [y,x,w] of [[3,54,16],[13,50,16],[23,45,16],[34,40,16],[44,36,15],[55,32,14],[64,29,14],[76,25,13],[88,22,12],[100,18,11],[111,16,11]]) {
      const next=rect(sx*x,y,sz*x,w,w);
      if (prev) lattice(prev,next,y<60?1.13:1,.58);
      prev=next;
    }
  }
  for(const side of sides) for(const flip of [0,1]) {
    const point=(x,y,z)=>flip?[z*side,y,x]:[x,y,z*side];
    const across=(y,w,r,col)=>beam(point(-w,y,w),point(w,y,w),r,col);
    const arc=(i,k)=>{
      const a=(i-12)*Math.PI/36;
      const x=(46+k)*Math.sin(a), y=(45+k)*Math.cos(a)-5;
      return point(x,y,59-.41*y);
    };
    for(let i=0;i<24;i++) {
      for(const k of [0,3.2]) beam(arc(i,k),arc(i+1,k),.91,iron(48));
      beam(arc(i,0),arc(i+1,3.2),.36,mid);
      beam(arc(i,3.2),arc(i+1,0),.36,mid);
      if(i>=4 && i<=20) {
        const x=(i-12)*3.8;
        beam(arc(i,3.2),point(x,48,39),.58,iron(53));
      }
    }
    // Open galleries surround a square void. Spandrels and brackets support
    // the projecting public promenade and its narrow canopy.
    for(const [y,w,depth] of [[57,36,11],[115,20.5,8]]) {
      const n=y===57 ? 18:10;
      for(const k of [-8,-3,0,6]) across(y+k,w+(k===6?1:0),k===6?.48:.78,iron(y));
      for(let i=0;i<n;i++) {
        const x=-w+i*2*w/n, X=x+2*w/n;
        beam(point(x,y,w),point(x,y+6,w),.32,mid);
        beam(point(x,y-8,w),point(X,y-3,w),.43,mid);
        beam(point(X,y-8,w),point(x,y-3,w),.43,mid);
        if(i%2===0) beam(point(x,y-5,w-1),point(x,y,w+1),.55,iron(y));
        if(i%4<2) face(glass,point(x,y+1,w-2),point(X,y+1,w-2),point(X,y+5,w-2),point(x,y+5,w-2));
      }
      const ledge=flip ? [depth,1.25,2*w] : [2*w,1.25,depth];
      box(...point(0,y-1,w-depth/2),...ledge,iron(y));
      box(...point(0,y+5.3,w-depth/2),...ledge,mid);
    }
  }
  let prev=rect(0,113,0,34,34);
  for(let j=1;j<=16;j++) {
    const t=j/16, w=10.6+23.4*(1-t)**2;
    const next=rect(0,113+152*t,0,w,w);
    lattice(prev,next,1.05,.55);
    prev=next;
  }
  // Lift run, upper gallery, flat service crown, rings and segmented antenna.
  box(0,107,0,4.5,159,4.5,0x584f48,3,3);
  for (const [y,w,h,c] of [[264,14,7,0x48635a],[271,17,1.4,high],[272.4,15,4,glass],[276,18,1.4,mid],
    [277.4,15,3,glass],[280.4,16,1,high],[281.4,11,2,mid]]) box(0,y,0,w,h,w,c);
  for(const x of [-6,0,6]) for(const z of [-6,6]) beam([x,271,z],[x,281,z],.38,high);
  for (const [y,w,h] of [[283,3.4,4],[287,2,9],[296,1.4,10],[306,1.05,12],[318,.62,11]]) {
    tower(0,y,0,w,h,w,high,8);
    tower(0,y,0,w+1.1,1,w+1.1,shadow,8);
  }
  tower(0,329,0,.8,1,.7,red);
}

function triumph({box,face,beam,tower,night}) {
  const stone=0xeadcc4, relief=0xd1bda2;
  // The great vault and the smaller transverse arch go through the piers.
  function vault(point,radius,spring,top) {
    const rim=(j,s,r=radius)=>point(r*Math.cos(j*Math.PI/20),spring+r*Math.sin(j*Math.PI/20),s);
    for(let i=0;i<20;i++) {
      for(const s of sides) {
        const a=rim(i,s), b=rim(i+1,s);
        face(stone,a,b,[b[0],top,b[2]],[a[0],top,a[2]]);
        beam(a,b,.42,limestone);
        beam(rim(i,s,radius+.91),rim(i+1,s,radius+.91),.19,relief);
      }
      face(0x998976,rim(i,-1),rim(i+1,-1),rim(i+1,1),rim(i,1));
    }
  }
  vault((x,y,s)=>[x,y,s*10.5],7.3,21.9,32);
  for (const sign of sides) {
    const cx=sign*14.9;
    vault((z,y,s)=>[cx+s*7.6,y,z],4.12,14.5,20);
    box(cx,20,0,15.2,12,21,stone);
    for(const s of sides) {
      box(cx,-8,s*7.31,15.2,28,6.38,stone);
      box(cx,21.3,s*10.7,15.6,.86,1.3,limestone);
      box(cx,23.9,s*10.59,11,5.8,.7,limestone);
      box(cx,24.5,s*10.98,10,4.6,.38,relief);
      box(cx,.3,s*10.62,10,5,2.5,stone);
      box(cx,5.1,s*10.62,10.5,.6,3,limestone);
      // Stepped groups stand out from the stone. Back figures are raised.
      for(let i=-2;i<=2;i++) {
        const x=cx+i*1.48, z=s*(i%2?11.72:10.97), y=5.65+(i%2?0:3.7);
        const col=i%2?limestone:relief;
        for(const k of sides) {
          beam([x+k*.85,y,z],[x,y+3.5,z],.52,col);
          beam([x,y+5.95,z],[x+k*1.68,y+5.8+k*sign,z],.45,col);
        }
        tower(x,y+2,z,1.29,4.6,.91,col,7);
        tower(x,y+6.5,z,.65,1.42,.56,col,7);
      }
      for(let j=-4;j<=4;j++) {
        const x=cx+j*1.1;
        beam([x-.3,24.8,s*11.2],[x+.4,27.7+Math.sin(j*3.65),s*11.25],.42,limestone);
      }
    }
  }
  box(0,32,0,45,18,21,stone);
  for(const y of [32,36,38,41,49]) box(0,y,0,47,1.2,23,night && y===38?amber:limestone);
  for(let j=-7;j<=7;j++) for(const side of sides) {
    box(j*2.9,43,side*10.5,1.95,4,1,relief);
    for(let k=0;k<3;k++) box(j*2.9+k-.98,36.5,side*11.5,.57,1.12,.43,stone);
  }
}

function elizabeth({box,beam,face,night,arch,tower}) {
  const sandstone=0xd6b581, roof=0x4d586a, navy=0x172f52;
  box(0,-8,0,12,73,12,sandstone);
  for (const y of [13,24,35,46,50,62,65,71,78]) box(0,y,0,y>=71?9:13,.69,y>=71?9:13,limestone);
  for(let j=0;j<4;j++) {
    const angle=j*TAU/4, c=Math.cos(angle), s=Math.sin(angle);
    const on=(x,y,r)=>[x*c+r*s,y,r*c-x*s];
    for(let i=-3;i<=3;i++) {
      arch(...on(i*1.38,5,6.07),angle,.61,40,shadow);
      for(const y of [47,62.6]) arch(...on(i*1.38,y,6.14),angle,.94,2.22,shadow,limestone);
      arch(...on(i*.97,72,4.09),angle,.74,5.75,shadow,brass);
      beam(on(i*1.38+.66,4,6.09),on(i*1.38+.66,46,6.09),.19,limestone);
    }
    const dial=(t,r,d=6.18)=>on(r*Math.sin(t*TAU/60),56.36+r*Math.cos(t*TAU/60),d);
    for(let i=0;i<60;i++) {
      face(night?amber:0xfff6df,on(0,56.36,6.18),dial(i+1,4.59),dial(i,4.59));
      for(const r of [3.1,4.35,4.66]) beam(dial(i,r,6.26),dial(i+1,r,6.26),.11,r>4.5?brass:navy);
      beam(dial(i,2.82,6.23),dial(i,3.03,6.23),.05,navy);
    }
    const glyphs=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    for(let k=0;k<12;k++) {
      const glyph=glyphs[k];
      for(let t=0;t<glyph.length;t++) {
        const n=k*5+(t-(glyph.length-1)/2)*.94;
        if(glyph[t]==='I') beam(dial(n,3.26,6.26),dial(n,4.23,6.26),.082,navy);
        else for(const dir of sides) beam(dial(n+(glyph[t]==='V'?0:dir*.4),3.26,6.26),dial(n-dir*.4,4.23,6.26),.077,navy);
      }
    }
    for(const t of [50.83,10]) beam(dial(t,-.53,6.46),dial(t,t>30?2.68:4.03,6.46),t>30?.22:.16,navy);
    for(const side of sides) {
      beam(on(side*4.94,51.4,6.18),on(side*4.94,61.36,6.18),.17,brass);
      beam(on(-4.94,56.36+4.96*side,6.18),on(4.94,56.36+4.96*side,6.18),.17,brass);
    }
    beam(on(5.63,0,5.63),on(5.63,66,5.63),.74,sandstone);
    tower(...on(5.63,65,5.63),.84,6.3,.06,brass,8);
    beam(on(4.1,78,4.1),[0,94,0],.23,brass);
    beam(on(6.1,65,6.1),on(4.1,71,4.1),.24,brass);
    for (let k=-1;k<=1;k++) {
      box(...on(k*2.7,66.6,5.42),.89,1.5,.89,shadow,.24,.24);
      box(...on(k*1.74,80,3.64),.78,1.63,.78,shadow,.17,.17);
    }
  }
  box(0,65,0,12,7,12,roof,8,8);
  box(0,72,0,8,7,8,sandstone);
  box(0,79,0,9,14,9,roof,.72,.72);
  tower(0,92.4,0,.59,3.6,.07,brass,8);
}

// Dimensions in metres. Group several courses into a single ledge for flight
// distances, then split the risers into uneven lengths of weathered masonry.
function giza({box,face,beam,night},site) {
  const tones=[0xd8b582,0xdcb987,0xd6af7e,0xe3c191,0xdab483,0xe1bf8e];
  function courses(x,z,base,width,original,h,rows,casement=false) {
    const radius=y=>width*.5*(1-y/original);
    const finish=casement?h*.77:h;
    box(x,base-17,z,width+4,17,width+4,0xbda078,width,width);
    for(let j=0;j<rows;j++) {
      const a=j*finish/rows, b=(j+1)*finish/rows;
      const r=radius(a), t=radius(b), count=Math.max(2,Math.ceil(r/6));
      for(let side=0;side<4;side++) {
        const c=Math.cos(side*TAU/4), s=Math.sin(side*TAU/4);
        const pt=(u,y,d)=>[x+c*u+s*d,base+y,z+c*d-s*u];
        const edge=(k,y,d)=>pt(d*(2*k/count-1),y,d);
        for(let i=0;i<count;i++) {
          const colour=tones[(i*13+j*j+side*7+Math.floor(i*j*.43))%tones.length];
          const granite=site.id==='menkaure' && a<9;
          face(granite?0xba876b:colour,edge(i,a,r),edge(i+1,a,r),edge(i+1,b,t+.46),edge(i,b,t+.46));
        }
        face(0xe0c495,pt(-t-.46,b,t+.46),pt(t+.46,b,t+.46),pt(t,b,t),pt(-t,b,t));
      }
    }
    if(casement) {
      const w=2*radius(finish);
      box(x,base+finish-.22,z,w+1.4,.7,w+1.4,0xab9173,w,w);
      box(x,base+finish+.48,z,w,h-finish-.48,w,0xf4e3c3,2*radius(h),2*radius(h));
    } else {
      const w=2*radius(h);
      box(x,base+h-.1,z,w,.1,w,0xb4916a);
    }
  }
  const {width,original,top,queens=[]}=site;
  courses(0,0,0,width,original,top,Math.round(top/2.5),site.id==='khafre');
  for(const [x,z,w,h,base] of queens) courses(x,z,base,w,w*.64,h,9);
  // Menkaure's north face has a conspicuous scar. Khufu's chevron entrance
  // sits slightly east of its centre axis.
  if(site.id!=='khafre') {
    const scar=site.id==='menkaure', x=scar?0:7, y=scar?23:15;
    const p=(u,v)=>[x+u,v,-width*.5*(1-v/original)-.64];
    const top=scar?44:20;
    face(0x71543b,p(-2,y),p(2,y),p(3.1,top),p(-2.4,top));
    if(!scar) for(const side of sides) beam(p(5*side,18),p(0,22),.89,limestone);
  }
  if(night) for(const x of sides) for(const z of sides) box(x*width*.5,1,z*width*.5,1,1,1,amber);
}

// Transport for NSW, Sydney Harbour Bridge arch maintenance units, section 2.
// Twin 28-panel trusses. Loads transfer to bearings, not the granite pylons.
function harbour({box,face,beam,night},site) {
  const w=site.halfWidth, span=site.span/2, steel=0x475461, trim=0x70808b, stone=0xbcae9d;
  const road=z=>58.7-3.8*(z/292)**2;
  const bend=z=>z< -314 ? -.00091*(z+314)**2 : 0;
  const at=(x,z,h=0)=>[x+bend(z),road(z)+h,z];
  const chord=(x,z,top)=>[x,top ? 134-86*(z/span)**2 : 116-104*(z/span)**2,z];
  for(let i=0;i<28;i++) {
    const a=(i-14)*span/14, b=(i-13)*span/14;
    for(const s of sides) {
      const x=s*18.2, up=z=>chord(x,z,true), low=z=>chord(x,z,false);
      beam(up(a),up(b),1.28,steel);
      beam(low(a),low(b),1.36,steel);
      beam(low(a),up(a),.89,steel);
      beam(up(i<14?a:b),low(i<14?b:a),.91,steel);
      beam(up(a),chord(-x,b,true),.5,trim);
      if(Math.abs(a)<191) beam(at(x,a),low(a),.67,steel);
      if(!i || i===27) {
        const z=i?b:a;
        box(x,-9,z,9,22,13,stone);
        if(i) beam(low(b),up(b),1.15,steel);
      }
    }
    beam(chord(-18.2,a,true),chord(18.2,a,true),.84,steel);
    if(Math.abs(a)<180) beam(chord(-18.2,a,false),chord(18.2,a,false),.78,steel);
  }
  for(let i=0;i<64;i++) {
    const a=site.ends[0]+i*1149/64, b=a+1149/64, mid=(a+b)*.5;
    face(0x59585a,at(-w,a),at(-w,b),at(w,b),at(w,a));
    face(steel,at(-w,a,-5),at(w,a,-5),at(w,b,-5),at(-w,b,-5));
    for(const s of sides) {
      const x=s*w;
      beam(at(x,a),at(x,b),.78,trim);
      beam(at(x,a,-5),at(x,b,-5),.7,steel);
      beam(at(x,a),at(x,mid,-5),.58,steel);
      beam(at(x,mid,-5),at(x,b),.58,steel);
      if(i%2===0) {
        beam(at(x,a),at(x,a,5),.21,trim);
        box(...at(x,a,5),1.16,.65,1.16,night?amber:limestone);
      }
    }
    beam(at(-w,a,-1),at(w,a,-1),.81,steel);
    for(const x of [-21,-17,-13,3,20]) beam(at(x,a,.14),at(x,b,.14),.15,limestone);
    for(const x of [-9,-5,-1,7,11,15]) {
      face(0xdfddd0,at(x-.15,a,.12),at(x+.15,a,.12),at(x+.15,mid,.12),at(x-.15,mid,.12));
    }
  }
  for(const s of sides) {
    const z=s*283, y=road(z);
    box(0,-10,z,59,y+4.8,48,stone,54,31);
    box(0,-10,s*269,58,21,49,stone,55,44);
    box(0,y-5.2,z,55,2,33,0x9d9385);
    for(const edge of sides) {
      const x=edge*20.9;
      box(x,y-4,z,12,89-y+2,27,0xd3c1a9,9,19);
      box(x,87,z,10,2,20,limestone);
      for(const f of sides) {
        for(let j=-1;j<=1;j++) {
          beam([x+j*2,y+8,z+f*11.99],[x+j*2,81,z+f*10.3],.37,shadow);
        }
      }
      box(x,81,z,10.9,1.6,22,night?amber:stone);
      for(const d of [358,431,504,574]) {
        const t=d*s;
        box(bend(t)+edge*17,-12,t,9,road(t)+7,10,stone,6,7);
      }
    }
    beam([s*10,132,0],[s*10,151,0],.34,trim);
    face(s>0?0x1d3772:0x9c4337,[s*10,151,0],[s*10+2,150,7],[s*10+2,146,7],[s*10,147,0]);
  }
}

// Two offset halls and a smaller restaurant. Each rib fans out from one
// springing point on the podium to a curved ridge. The curtain wall recedes
// behind the forward lip, keeping the underside of each shell visible.
function opera({box,skin,beam,face,night}) {
  const bronze=0x6b5945, tile=0xfffcf0, reveal=0x9a866e, glass=night?amber:0x3b4041;
  const outline=[[-65,72],[34,72],[44,36],[71,-54],[54,-65],[32,-70],[16,-65],
    [-12,-89],[-43,-67],[-51,-35]];
  function platform(from,to,scale,col) {
    const ring=y=>outline.map(([x,z])=>[x*scale,y,z*scale]);
    skin(ring(from),ring(to),col);
  }
  platform(-14,1,1.16,0xc5ae8e);
  platform(1,3,1.14,limestone);
  platform(3,11,1,0xc59b78);
  platform(11,12,1.012,0xe0c6a6);
  for(let i=0;i<14;i++) box(-1,1,91-i*1.47,60,2.66+i*.65,1.7,i%2?0xe5cdab:0xd3b791);
  for(let i=0;i<outline.length;i++) {
    const [x,z]=outline[i], [X,Z]=outline[(i+1)%outline.length];
    const n=Math.ceil(Math.hypot(x-X,z-Z)/3);
    for(let j=0;j<n;j++) {
      const a=1.005*(x+(X-x)*j/n), b=1.005*(z+(Z-z)*j/n);
      beam([a,3,b],[a,11,b],.16,reveal);
    }
  }
  function hall(x,z,angle,scale,small=false) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const pos=(u,y,v)=>[x+scale*(u*c-v*s),12+y*scale,z+scale*(u*s+v*c)];
    function shell(root,width,height,front,back,reverse=false) {
      const dir=reverse?-1:1;
      for(const side of sides) {
        function rib(t,v,inside=0) {
          const u=side*width*(1-.31*t-.69*t*t);
          const y=height*(1-.59*v**1.78)*Math.sin(t*1.47)/Math.sin(1.47);
          const along=dir*((v*(front+back)-front)*t**1.39+inside);
          return pos(u,y,root+along);
        }
        for(let j=0;j<8;j++) {
          const t=j/8, next=(j+1)/8;
          for(let i=0;i<9;i++) {
            const a=i/9, b=(i+1)/9;
            const p=rib(t,a), q=rib(next,a), r=rib(next,b), s=rib(t,b);
            const col=i%3===0?0xf5f0df:tile;
            if(dir*side<0) face(col,q,p,s,r);
            else face(col,q,r,s,p);
            if(i===4) beam(p,q,.093*scale,0xe0d9c4);
          }
          for(const v of [0,1]) {
            const edge=v?-1:1;
            const panel=t=>rib(t,v,t*edge*3.4);
            const foot=t=>{
              const p=panel(t);
              const recess=dir*edge*scale*(v?back:front)*t*t*.54;
              return [p[0]-s*recess,12.03,p[2]+c*recess];
            };
            const a=rib(t,v), b=rib(next,v);
            beam(a,b,.28*scale,tile);
            face(reveal,a,b,panel(next),panel(t));
            face(glass,panel(t),panel(next),foot(next),foot(t));
            if(j%2) beam(panel(t),foot(t),.23*scale,bronze);
            beam(panel(t),panel(next),.33*scale,bronze);
          }
        }
      }
    }
    function skirt(start,end,w,h) {
      const side=(t,y,d)=>pos(t*w,y,d);
      const corners=(y,r)=>[side(-r,y,end),side(r,y,end),side(r,y,start),side(-r,y,start)];
      skin(corners(.01,.88),corners(h,.94),glass);
      skin(corners(h,.97),corners(h+.64,.97),reveal);
      for(const dir of sides) {
        const high=dir>0?end:start;
        for(let i=-3;i<=3;i++) beam(side(i*.22,0,high),side(i*.22,h,high),.16,bronze);
      }
    }
    if(small) {
      skirt(-19,21,18,4);
      shell(-5,19,23,32,9);
      shell(4,19,27,34,10,true);
    } else {
      skirt(-65,32,20,7.1);
      // Low white fan vaults bridge the springing points of successive sails.
      for(const side of sides) for(const [from,to,width,depth] of [[-46,-24,22,26],[-24,4,26,25],[4,16,25,22]]) {
        const a=pos(width*side,0,from), b=pos(depth*side,0,to);
        const m=pos(21*side,9,(from+to)*.5), top=pos(12*side,21,(from+to)*.5);
        face(0xefebdc,a,m,top);
        face(0xf9f4e5,m,b,top);
        beam(a,m,.36,tile);
        beam(m,b,.36,tile);
      }
      shell(-46,22,29,33,15);
      shell(-24,26,41,36,17);
      shell(4,25,55,42,23);
      shell(16,22,25,28,15,true);
    }
  }
  hall(-16,0,.038,1);
  hall(29,.3,.38,.77);
  hall(-44,51,.02,.51,true);
}

const build = {
  'sydney-opera':opera,
  'sydney-harbour':harbour,
  khufu:giza, khafre:giza, menkaure:giza,
  'galata-tower': galata, 'galata-bridge': galataBridge, ayasofya: sanctuary, suleymaniye: sanctuary,
  bosphorus: crossing, 'golden-gate': crossing, transamerica: pyramid, liberty, 'one-wtc': worldTrade,
  eiffel, 'arc-de-triomphe': triumph, 'elizabeth-tower': elizabeth,
};

export function gameLandmarks(group, utm, nightK=0, getHeight=()=>0) {
  const night=T.MathUtils.clamp(Number(nightK)||0,0,1);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const sites=landmarkSites.map(site=>{
    const {lon,lat,bearing}=site;
    const [x,north]=utm.fwd(lon,lat);
    const [a,n]=utm.fwd(lon-.00001,lat), [b,N]=utm.fwd(lon+.00001,lat);
    const angle=Math.atan2(N-n,b-a), az=bearing*Math.PI/180;
    return {site,x,z:-north,angle,az,cos:Math.cos(angle-az),sin:Math.sin(angle-az),mesh:null};
  });
  // Exclusions are independent of mesh loading. A worker tile can arrive before
  // the first city frame, and is only cut once by the city geometry installer.
  function excludes(x,z) {
    for(const s of sites) {
      const dx=x-s.x, dz=z-s.z;
      if (Math.abs(dx)>1500 || Math.abs(dz)>1500) continue;
      const [w,d,offset=0]=s.site.bounds;
      const u=dx*s.cos-dz*s.sin, v=dx*s.sin+dz*s.cos;
      if(Math.abs(u)<=w && Math.abs(v-offset)<=d) return true;
      if(s.site.queens) for(const [east,south,width] of s.site.queens) {
        if(Math.max(Math.abs(u-east),Math.abs(v-south))<=width/2+2) return true;
      }
    }
    return false;
  }
  function remove(s) {
    s.mesh.removeFromParent();
    s.mesh.geometry.dispose();
    s.mesh=null;
  }
  function settle(s) {
    const height=getHeight(s.x,s.z);
    if(Number.isFinite(height)) s.mesh.position.y=height;
  }
  function update(point) {
    let next, closest=Infinity;
    for(const s of sites) {
      const d=(point.x-s.x)**2+(point.z-s.z)**2;
      if(s.mesh) {
        if(d>24000**2) { remove(s); continue; }
        s.mesh.visible=d<20000**2;
        if(s.mesh.visible) settle(s);
      } else if(d<18000**2 && d<closest) {
        next=s;
        closest=d;
      }
    }
    if(!next) return;
    const model=masonry(next.az,night);
    build[next.site.id](model,next.site);
    const mesh=next.mesh=new T.Mesh(model.finish(),material);
    mesh.name='world-landmark-'+next.site.id;
    mesh.position.set(next.x,0,next.z);
    mesh.rotation.y=next.angle;
    settle(next);
    group.add(mesh);
  }
  function dispose() {
    for(const s of sites) if(s.mesh) remove(s);
    sites.length=0;
    material.dispose();
  }
  return {update,excludes,dispose};
}
