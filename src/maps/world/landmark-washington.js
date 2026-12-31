// Washington, D.C. -Z is north, and the Capitol turns its steps to the east.
import { gable, glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, edges, outwards, rect } from './landmark-tower-kit.js';

const marble=0xe8e5da, trim=0xf2efe6, shadow=0xb9b6ab, glass=0x4b545b, roof=0x9aa09f, dome=0xefeee8, bronze=0x57655c;

// A row of columns with its entablature in front of a wall. foot: where the
// projecting basement under it starts, if nothing else carries the columns.
function order(m,p,w,y,h,n,out,foot) {
  const {detail}=m;
  for(let i=0;i<n;i++) {
    const u=((i+.5)/n-.5)*w,[x,,z]=p(u,0,out);
    if(detail)m.tower(x,y,z,.62,h,.52,trim,6);
    else panel(m,p,u,y,1.2,h,out,trim);
  }
  const a=p(0,0,out/2),turned=Math.abs(p(1,0)[0]-p(0,0)[0])<.5;
  const size=turned?[out+1.6,w+.6]:[w+.6,out+1.6];
  m.box(a[0],y+h,a[2],size[0],2.1,size[1],trim);
  if(foot!==undefined)m.box(a[0],foot,a[2],size[0],y-foot,size[1],marble);
}

export function usCapitol(m) {
  const {detail,night,face,box}=m;
  m.floodlight(0xfff0d6,(code,x,y)=>code===glass||code===roof?.03:y>27?.86:.42);
  const wing={wall:marble,roof,glass:[glass,0x545e65],floor:9.2,sill:.4,band:marble,bay:4.6,open:.36,pier:marble,deep:.35,lit:.25,foot:1.6,cope:1.4,far:1};
  // Local origin: the axis of the dome. The older centre, two links, two wings.
  const centre=[[-39.7,15.6],[-43.4,15.6],[-43.4,-16.9],[-39.7,-16.9],[-39.7,-27.2],[-17.9,-27.2],[-17.9,-54.1],[29.5,-54.1],[30.4,-26.2],[34.1,-12.8],[36.9,-12.8],[36.9,10.9],[33.7,10.9],[29.9,24.8],[29.9,52.7],[-17.9,52.7],[-17.9,25.8],[-39.7,25.8]];
  block(m,centre,-9,22,wing,1);
  for(const s of sides) {
    block(m,s<0?rect(-7.2,23.6,-69,-54.1):rect(-7.7,23.4,52.7,67),-9,21,wing,3);
    const z=s*90.3+(s>0?-.5:-1.6);
    block(m,rect(-39.2,40.8,z-21,z+21),-9,25,wing,5+s);
    prism(m,rect(-15,17,z-12,z+12),25,28,marble,roof);
    // Porticoes to the east and colonnades on the other three sides.
    const front=wall(40.8,z,1,0);
    order(m,front,34,8.4,12.6,detail?10:6,5.2);
    gable(m,wall(46.8,z,1,0),35.4,8,23.1,5.4,roof,trim);
    order(m,wall(0,z+s*21,0,s),50,8.4,12.6,detail?14:7,3.2,-9);
    order(m,wall(-39.2,z,-1,0),30,8.4,12.6,detail?9:5,2.6,1);
    for(let i=0;i<(detail?9:3);i++) {
      const k=detail?9:3,h=8.4*(1-i/k);
      box(48+(i+.5)*14/k,-5,z,14/k,5+h,31,shadow);
    }
    box(43.8,-5,z,6.4,13.4,36,marble);
    // Low domes of the old chambers.
    const r=s<0?10.4:11.3,Z=s<0?-39.7:37.8;
    lathe(m,0,Z,[[22,r+1.4],[23.2,r+1.2,marble],[23.3,r,marble],[26.2,r*.78,bronze],[28,r*.4,bronze],[28.6,2.2,bronze],[30.4,2,glass],[31.4,.2,bronze]],detail?20:9,true);
  }
  const main=wall(36.9,-1,1,0);
  order(m,main,48,8.4,12.6,detail?14:7,5.4);
  gable(m,wall(43.2,-1,1,0),26,10,23.1,5,roof,trim);
  for(let i=0;i<(detail?9:3);i++){const k=detail?9:3;box(44+(i+.5)*14/k,-3,-1,14/k,3+8.4*(1-i/k),27,shadow);}
  box(39.8,-3,-1,6.6,11.4,50,marble);
  // Olmsted's terrace on the west side.
  prism(m,[[-39,-112],[-71,-112],[-71,-26],[-76,-18],[-76,17],[-71,25],[-71,117],[-39,117]],-12,1.4,shadow,0xa9aa9f);
  if(detail)edges(outwards([[-39,-112],[-71,-112],[-71,-26],[-76,-18],[-76,17],[-71,25],[-71,117],[-39,117]]),(p,w)=>panel(m,p,0,1.4,w,1,-.3,trim));
  // The iron dome: skirt, peristyle of 36 columns, attic, ribbed shell, tholos.
  const n=detail?36:12,ring=(r,y,i,k=n)=>{const a=(i+.5)*tau/k;return [r*Math.sin(a),y,r*Math.cos(a)];};
  block(m,[[18.6,-12.8],[12.1,-18.8],[12.1,-21.6],[-12.3,-21.6],[-12.3,-18.8],[-18.8,-12.8],[-18.8,11.4],[-12.3,17.9],[-12.3,20.2],[12.1,20.2],[12.1,17.4],[18.6,11.4]],22,28,{...wing,floor:6,open:.25,foot:22},9);
  lathe(m,0,0,[[27,18.6],[31,18.5,dome],[31.4,17.6,dome],[31.5,15,dome],[40.6,15,night?glow(0x9c8a63):0x8f9294],[40.7,18,dome],[42.4,18.2,dome],[42.6,16.4,dome],[49.6,15.9,dome],[50.2,16.6,dome],[51.6,16.4,dome],[51.8,14.4,dome]],n,false);
  for(let i=0;i<n;i++) {
    const a=ring(17,31.4,i),b=ring(17,40.8,i);
    if(detail)m.beam(a,b,.42,trim);
    else m.beam(a,b,.7,trim);
    const t=(i+.5)*tau/n,w=wall(0,0,Math.sin(t),Math.cos(t));
    if(detail||i%2)panel(m,w,0,43.6,detail?1.2:2.4,4.4,16.35*Math.cos(Math.PI/n)+.15,glass);
  }
  const shell=[];
  for(let j=0;j<=(detail?9:5);j++){const t=j/(detail?9:5)*1.22;shell.push([51.6+17.2*Math.sin(t)/Math.sin(1.22),14.4*Math.cos(t)**.86,dome]);}
  lathe(m,0,0,shell,n,true);
  if(detail)for(let i=0;i<36;i+=1)for(let j=0;j<shell.length-1;j++) {
    if(i%2)continue;
    const [y,r]=shell[j],[Y,R]=shell[j+1],a=ring(r+.12,y,i),b=ring(R+.12,Y,i);
    m.beam(a,b,.24,shadow);
  }
  const top=shell.at(-1)[0];
  lathe(m,0,0,[[top-.4,5.2],[top+1.2,5,dome],[top+1.3,3.2,dome],[top+6.6,3.1,night?glow(0xffe2a0):0x767b7c],[top+6.7,4.2,dome],[top+7.8,4,dome],[top+9.4,2,dome],[top+11.2,1.3,dome],[82.2,1.1,dome]],detail?16:8,true);
  if(detail)for(let i=0;i<12;i++)m.beam(ring(3.9,top+1.2,i,12),ring(3.9,top+6.8,i,12),.22,trim);
  // The Statue of Freedom.
  lathe(m,0,0,[[82,1.05],[83.2,1,bronze],[85.4,.8,bronze],[86.6,.5,bronze],[87.2,.55,bronze],[87.8,.1,bronze]],7,true);
}

export function washingtonMonument(m) {
  const {box,night,detail}=m,low=0xddd8ca,high=0xd2cbbb;
  m.floodlight(0xfff3dc,(code,x,y)=>.92-.0012*y);
  // Two marbles meet at 46 m, where work stopped in 1854.
  const w=y=>16.8-6.3*y/152.4;
  box(0,-6,0,17.1,6,17.1,low,16.8,16.8);
  box(0,0,0,w(0),46,w(0),low,w(46),w(46));
  box(0,46,0,w(46),106.4,w(46),high,w(152.4),w(152.4));
  box(0,152.4,0,10.5,16.9,10.5,low,.2,.2);
  for(const [nx,nz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const p=wall(0,0,nx,nz);
    for(const s of sides) {
      m.face(0x30343a,p(s*1.7-.5,153.2,5.05),p(s*1.7+.5,153.2,5.05),p(s*1.7+.5,154,4.82),p(s*1.7-.5,154,4.82));
      m.face(night?glow(0xff3020):0x7c2a22,p(s*2.6-.2,154.3,4.75),p(s*2.6+.2,154.3,4.75),p(s*2.6+.2,154.8,4.6),p(s*2.6-.2,154.8,4.6));
    }
    if(detail)for(let y=12;y<150;y+=12)panel(m,p,0,y,w(y)-.05,.1,w(y)/2+.03,0xbdb6a6);
  }
  panel(m,wall(0,0,1,0),0,0,2.6,4.6,8.5,0x4a4d4f);
  // The lodge of steel and glass at the east door.
  box(13.7,-2,.1,10.6,6,9.2,glass);
  box(13.7,4,.1,11.4,.4,10,trim);
  // Fifty flags on a circle 80 m wide.
  const k=detail?50:0;
  for(let i=0;i<k;i++) {
    const a=i*tau/k,x=39.6*Math.sin(a),z=39.6*Math.cos(a);
    m.beam([x,-1.5,z],[x,7.6,z],.07,0xd9dcdc);
    for(const s of sides) {
      const p=wall(x+1,z,0,s);
      panel(m,p,0,6,2,.8,.01,0xb23a3e);
      panel(m,p,0,6.8,2,.6,.01,0xe8e6e0);
    }
  }
}
