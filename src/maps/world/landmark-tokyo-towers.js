// Two towers of western Shinjuku in Tokyo. Outlines from OpenStreetMap,
// heights published by the city and by the school.
import { glow, panel, tau } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, curtain, edges, outwards, rect } from './landmark-tower-kit.js';

const granite=0xbbb5a9, granites=0xa7a196, slit=0x515d66;
const office={wall:granite,roof:0x8c8a85,glass:[0x55636c,0x5f6d75,0x4d5a63],floor:4,sill:.46,band:granites,bay:3.2,open:.52,pier:0xc5bfb3,deep:.35,lit:.24,far:4,blind:0x7a878e};
const turned=(x,z,ring,a)=>ring.map(([u,v])=>[x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a)]);
const cut=(h,c)=>[[-h+c,h],[h-c,h],[h,h-c],[h,-h+c],[h-c,-h],[-h+c,-h],[-h,-h+c],[-h,h-c]];

// Two towers 64 metres apart share one body up to 133 metres. Each turns by
// 45 degrees on its way up and ends in an open frame full of aerials.
export function tokyoGovernment(m) {
  const {detail,face,night}=m;
  // Grey stone with a dark window slot down the middle of every wall.
  const shaft=(ring,y,top,share=.34)=>{
    const plan=outwards(ring);
    m.skin(plan.map(([x,z])=>[x,y,z]),plan.map(([x,z])=>[x,top,z]),granite);
    edges(plan,(p,w,i)=>{
      if(w<4)return;
      if(detail)curtain(m,p,w*share,Math.max(1,y),top-2,{...office,bay:w*share,open:1,pier:undefined,lit:.3},i);
      else panel(m,p,0,Math.max(1,y),w*share,top-2-Math.max(1,y),.1,slit);
    });
  };
  block(m,rect(-19,19,-13,13),-5,133,office,1);
  for(const [k,z] of [[0,-32],[1,32]]) {
    block(m,turned(0,z,rect(-20.6,20.6,-20.6,20.6),0),-5,168,office,k*5);
    // Corner shafts carry the megastructure. They stop at different heights.
    for(const x of [-1,1])for(const v of [-1,1])
      shaft(turned(x*17.4,z+v*17.4,rect(-5,5,-5,5),0),-5,x*v>0?176:160);
    block(m,turned(0,z,rect(-16.4,16.4,-16.4,16.4),0),168,207,office,2+k);
    shaft(turned(0,z,cut(15.2,3.4),Math.PI/4),176,213,.4);
    // Open frame: four piers, a dark core with aerials, and a ring beam.
    const top=turned(0,z,cut(15.2,3.4),Math.PI/4),core=outwards(turned(0,z,rect(-9.4,9.4,-9.4,9.4),Math.PI/4));
    m.skin(core.map(([x,v])=>[x,213,v]),core.map(([x,v])=>[x,238,v]),0x6c6f70,false);
    edges(core,(p,w)=>{
      const n=detail?9:1;
      for(let i=0;i<n;i++)panel(m,p,(i+.5)*w/n-w/2,213,w/n*.55,24,.12,night?glow(0x3f63d8):0x8d9191);
      if(!detail)return;
      for(const [u,y] of [[-3,217],[3.4,219],[-1,223.5],[3.8,227],[-4,229]]) {
        // Dishes face out through the opening.
        const c=p(u,y,.4);
        for(let i=0;i<8;i++) {
          const a=tau*i/8,b=tau*(i+1)/8,r=1.35;
          face(0xe6e6e2,c,p(u+r*Math.cos(a),y+r*Math.sin(a),1.1),p(u+r*Math.cos(b),y+r*Math.sin(b),1.1));
        }
      }
    });
    for(const a of [0,1,2,3]) {
      const q=turned(0,z,[[10.2,15.2],[11.8,15.2],[15.2,11.8],[15.2,8.2],[8.2,8.2],[8.2,15.2]],Math.PI/4+a*Math.PI/2);
      const plan=outwards(q);
      m.skin(plan.map(([x,v])=>[x,213,v]),plan.map(([x,v])=>[x,238,v]),granite,false);
      if(detail)edges(plan,(p,w)=>{ if(w>4)panel(m,p,0,214,w*.45,22,.1,slit); });
    }
    m.skin(outwards(top).map(([x,v])=>[x,238,v]),outwards(top).map(([x,v])=>[x,243.4,v]),granite);
    const under=outwards(top).map(([x,v])=>[x,238,v]).reverse();
    face(0x77787a,...under.slice(0,4));face(0x77787a,under[0],under[3],under[4],under[7]);face(0x77787a,...under.slice(4));
  }
  // Glass wall of the entrance hall on the plaza.
  const front=(u,y,d=0)=>[19+d,y,-u];
  panel(m,front,0,2,17,22,.5,night?glow(0xe8c684):0x64757e);
  if(detail) {
    for(let i=0;i<=5;i++)panel(m,front,i*3.4-8.5,2,.45,22,.7,0xd0cdc5);
    for(const y of [2,9,16,23.4])panel(m,front,0,y,17.4,.6,.75,0xd0cdc5);
  }
  m.box(20,-4,0,6,8,26,granites);
}

// Three white shells close around a tower of blue glass like a bud. The
// lattice bands on them cross at slanted angles.
export function cocoonTower(m) {
  const {detail,face,night}=m,H=203.65;
  const radius=y=>{ const t=Math.max(0,y)/H; return t<.36?18.6+4.9*Math.sin(t/.36*Math.PI/2):23.5*Math.max(.02,1-((t-.36)/.655)**2.5)**.62; };
  const P=(a,y,out)=>{ const r=Math.max(.2,radius(y)+out); return [r*Math.sin(a),y,r*Math.cos(a)]; };
  const rows=detail?42:14,top=200;
  const glass=[0x3d556b,0x46607a,0x354c61],white=0xe6e8e6;
  // The glass body seen between the shells.
  const n=detail?18:9;
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const y=j?top*j/rows:-5,Y=top*(j+1)/rows,a=tau*i/n,b=tau*(i+1)/n;
    face(night&&(i*5+j*3)%7<3?glow(0xbfd2e6):[0x5b86a6,0x6791ae,0x527c9c][(i+j)%3],P(a,y,-2.6),P(b,y,-2.6),P(b,Y,-2.6),P(a,Y,-2.6));
  }
  // Shell centres from the survey: the walls between the three corners. A shell
  // is 24 metres wide, as the classrooms behind it.
  [2.68,.52,-1.65].forEach((mid,k)=>{
    const cols=detail?8:4,half=y=>Math.min(.95,Math.asin(Math.min(1,12/radius(y)))),rise=top+(k===1?3.4:k===2?1.6:0);
    const Y=j=>j?rise*j/rows:-5,A=(i,j)=>mid+half(Y(j))*(2*i/cols-1),q=(i,j,o=0)=>P(A(i,j),Math.min(Y(j),203.4),o);
    for(let j=0;j<rows;j++) {
      for(let i=0;i<cols;i++) {
        const lit=night&&(i*3+j*7+k*2+i*j)%8<3;
        face(lit?glow((i+j)%2?0xf1dcae:0xdce6e8):glass[(i*2+j+k)%3],q(i,j),q(i+1,j),q(i+1,j+1),q(i,j+1));
      }
      // Edges of the shell.
      face(white,q(0,j,-3),q(0,j),q(0,j+1),q(0,j+1,-3));
      face(white,q(cols,j),q(cols,j,-3),q(cols,j+1,-3),q(cols,j+1));
      const strip=(i,e,j,J,o)=>face(white,q(i,j,o),q(i+e,j,o),q(i+e,J,o),q(i,J,o));
      strip(0,.3,j,j+1,.35);strip(cols-.3,.3,j,j+1,.35);
    }
    // Bands climb three bays in five storeys, to the left and to the right.
    const w=detail?.36:.3,step=1,run=rows*.42;
    const count=detail?7:5;
    for(const turn of [1,-1])for(let b=-3*count;b<count;b++)for(let j=0;j<rows;j+=step) {
      const at=v=>{ const i=(b/count+v/run)*cols; return turn>0?i:cols-i; };
      const J=Math.min(rows,j+step),a=at(j),c=at(J);
      if(Math.min(a,c)<w||Math.max(a,c)>cols-w)continue;
      face(white,q(a-w/2,j,.3),q(a+w/2,j,.3),q(c+w/2,J,.3),q(c-w/2,J,.3));
    }
    // Slanted window of the lounge under the top.
    const c=P(mid,176,.7),N=detail?12:6,o=i=>P(mid+.3*Math.cos(tau*i/N),176+9*Math.sin(tau*i/N),.75);
    for(let i=0;i<N;i++)face(night?glow(0xf3dfb4):0x2f4457,c,o(i),o(i+1));
  });
  lathe(m,0,0,[[198,5.5],[203.65,.6,0x7d99ab]],detail?12:6);
  // Lecture hall under a dome of triangles, and the low link between them.
  m.box(20,-4,-1,16,14,17,0xa9b0b3);
  const D=detail?16:8,L=detail?7:3,O=(i,j)=>{ const t=j/L*Math.PI/2,r=Math.cos(t)**.8; return [37.3+14*r*Math.sin(tau*(i+(j%2)/2)/D),-2+(j?31.7*Math.sin(t)**.9:-3),-2.6+24*r*Math.cos(tau*(i+(j%2)/2)/D)]; };
  for(let j=0;j<L;j++)for(let i=0;i<D;i++) {
    const c=k=>[0xdfe2e0,0xc3c9c9,0x8ba0ac][(i+j*2+k)%3],[a,b,d,e]=[O(i,j),O(i+1,j),O(i,j+1),O(i+1,j+1)];
    if(j===L-1) { face(c(0),a,b,[37.3,29.7,-2.6]);continue; }
    if(j%2) { face(c(0),a,b,e);face(c(1),a,e,d); }
    else { face(c(0),a,b,d);face(c(1),b,e,d); }
  }
}
