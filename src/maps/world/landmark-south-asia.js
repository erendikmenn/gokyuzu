// Lahore, Karachi, Islamabad, Amritsar, Hyderabad, Kolkata, Dhaka, Colombo
// and Kathmandu.
import { angle, glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { ogive } from './landmark-ottoman.js';
import { figure, ledge, lot, shell } from './landmark-stonework.js';
import { edges, outwards } from './landmark-tower-kit.js';
import { chhatri, cream, gilded, marble, onion, portal, redstone, rust } from './landmark-mughal.js';

// Aurangzeb's mosque in Lahore. The hall faces east (+X) over a court of
// 161 m, with a tapering minaret at each corner.
export function badshahi(m) {
  const {detail,box}=m,f=2.4;
  m.floodlight(0xffd29c,(code,x,y)=>.52-.004*Math.max(0,y));
  box(0,-8,0,178,8+f,176,0xb5745a);
  const half=88,court=80.6;
  // Low cells around the court.
  for(const [x,z,w,d] of [[0,-84.4,176,7.6],[0,84.4,176,7.6],[84.4,0,7.6,162],[-84.4,0,7.6,162]]) {
    box(x,f,z,w,5.6,d,redstone);
    for(const s of sides) {
      const p=w>d?wall(x,z+s*d/2,0,s):wall(x+s*w/2,z,s,0),l=Math.max(w,d),n=detail?26:7;
      for(let j=0;j<n;j++){const u=(j+.5)*l/n-l/2;if(x<0&&s>0&&Math.abs(u)<44||x>0&&Math.abs(u)<12)continue;(detail?ogive:panel)(m,p,u,f+.3,l/n*.56,4.2,.08,m.night?glow(0x8d5a30):0x5e3a2e);}
    }
  }
  for(const s of sides)for(const t of sides) {
    const x=s*half,z=t*half;
    lathe(m,x,z,[[-8,4.6],[f+18,4,redstone],[f+18.3,4.8,marble],[f+19.2,4.8,marble],[f+19.2,3.7,redstone],[f+36,3.2,redstone],[f+36.3,4,marble],[f+37.2,4,marble],[f+37.2,3,redstone],[f+48,2.7,redstone],[f+48.3,3.6,marble],[f+49.2,3.6,marble]],detail?8:5);
    chhatri(m,x,f+49.2,z,2.5,3.6,redstone,marble,{rise:3.4,tip:1.4});
  }
  // Prayer hall with corner turrets and three marble domes.
  const x=-70,p=wall(x+11.3,0,1,0);
  box(x,f,0,22.6,15.4,84,redstone);
  box(x,f+15.4,0,23,.6,84.4,marble);
  box(x+9.4,f,0,6,21.4,21,redstone);
  portal(m,wall(x+12.5,0,1,0),0,f,20,21,.1,redstone,{band:.15,door:cream});
  for(const s of sides) {
    for(let j=0;j<(detail?5:2);j++)portal(m,p,s*(detail?14.2+j*6:18+j*13),f,detail?5.6:11,13.6,.1,redstone,{door:cream});
    for(const u of sides) {
      lathe(m,x+u*11,s*42,[[f,2.6],[f+21,2.3,redstone]],detail?8:5,false);
      chhatri(m,x+u*11,f+21,s*42,2.1,2.8,redstone,marble,{rise:2.7,tip:1});
    }
    dome(s*25,7.6,3,12.4);
  }
  function dome(z,r,h,rise) {
    lathe(m,x-1,z,[[f+16,r],[f+16+h,r,redstone],[f+16.4+h,r*1.05,marble]],detail?24:10,false);
    onion(m,x-1,f+16.4+h,z,r,rise,marble,{n:detail?24:10,tip:rise*.3});
  }
  dome(0,10.2,4.4,15.4);
  // Gatehouse at the head of its steps.
  const g=wall(96.4,0,1,0);
  box(88,-8,0,16.8,25.6+f,24,redstone);
  portal(m,g,0,f,14.4,16.6,.1,redstone,{band:.16,door:cream});
  portal(m,wall(79.6,0,-1,0),0,f,14.4,16.6,.1,redstone,{band:.16,door:cream});
  if(detail)for(let j=0;j<9;j++)for(const u of [80.4,95.6])onion(m,u,f+17.6,(j-4)*2,.8,1.4,marble,{n:6,tip:.5});
  for(const s of sides)for(const u of [81,95])chhatri(m,u,f+17.6,s*11.2,1.2,2,redstone,marble,{rise:1.6,tip:.7});
  for(let j=0;j<(detail?6:2);j++)box(96.4+(12-j*(detail?1.7:5))/2,-8,0,12-j*(detail?1.7:5),8+f*(j+1)/(detail?6:2)-.03,30,j%2?0xb0644a:0xa65a43);
  box(4,f,0,15,.4,15,marble);
}

// Nasreddin Murat-Khan's tower: platforms rising to a star of five points,
// petals around the foot, an open lattice of ten ribs and a small dome.
export function minarPakistan(m) {
  const {detail}=m,concrete=0xdcd6c8,pale=0xeeeae0,dark=m.night?glow(0xa98a58):0x6f7472;
  m.floodlight(0xf6f0dc,(code,x,y)=>.6-.002*Math.max(0,y));
  lathe(m,0,0,[[-4,28],[2.4,27,0xa77a62],[2.4,23,0xb9a48e]],detail?30:12);
  prism(m,outwards(Array.from({length:10},(_,i)=>{const r=i%2?17:25;return [r*Math.sin(i*tau/10),r*Math.cos(i*tau/10)];})),0,5.2,0xc2ad94,0xb9a48e);
  lathe(m,0,0,[[5.2,16],[8,15.6,0xcabfac]],detail?30:12);
  // The petals sweep up from the foot and open again, arched below.
  const k=detail?40:10,R=[[8,14],[10,11.2],[12.4,9.1],[15,8.5],[17.4,9.2],[19,10.8],[19.5,12]];
  const rows=detail?R:[R[0],R[3],R[6]];
  const ring=([y,r],i)=>Array.from({length:k},(_,j)=>{const q=r*(1+(detail?.05*i/6*Math.cos(j*tau/k*10):0));return [q*Math.sin(j*tau/k),y+(detail&&i>4?.35*Math.cos(j*tau/k*10):0),q*Math.cos(j*tau/k)];});
  for(let j=1;j<rows.length;j++)m.skin(ring(rows[j-1],j-1),ring(rows[j],j),j%2?pale:concrete,false);
  lathe(m,0,0,[[19.9,12],[18.9,5,concrete]],k,false);
  if(detail)for(let i=0;i<10;i++) {
    const a=(i+.5)*tau/10,u=Math.sin(a),v=Math.cos(a);
    const at=y=>{let j=1;while(y>R[j][0])j++;const [b,r]=R[j-1],[c,s]=R[j];return r+(s-r)*(y-b)/(c-b);};
    ogive(m,(x,y,d=0)=>{const q=at(Math.min(19,y))+d;return [v*x+u*q,y,-u*x+v*q];},0,8,3.2,5,.22,dark);
  }
  // Ribs and rings stand before the dark well of the stairs.
  const prof=[[18,5.1],[28,4.1],[40,3.3],[52,2.8]],n=detail?10:8,core=detail?.84:1;
  lathe(m,0,0,prof.map(([y,r])=>[y,r*core,detail?dark:0xbdb9ae]),n,false);
  if(detail) {
    for(let i=0;i<n;i++)for(let j=1;j<prof.length;j++) {
      const a=(i+.5)*tau/n,at=([y,r])=>[r*.94*Math.sin(a),y,r*.94*Math.cos(a)];
      m.beam(at(prof[j-1]),at(prof[j]),.42,pale);
    }
    for(const [y,r] of [[23.6,4.4],[28.6,3.95],[33.4,3.6],[38.2,3.3],[43,3.1],[47.6,2.9]])lathe(m,0,0,[[y,r*.9],[y,r,concrete],[y+.9,r*.98,concrete],[y+.9,r*.9,concrete]],n,false);
  }
  // Two balconies, each with a slimmer stage above it.
  const c=detail?16:8;
  lathe(m,0,0,[[50.8,2.8],[52.8,3.8,concrete],[54,3.8,pale],[54,2.2,concrete],[60.6,2.1,concrete],[61.4,2.8,concrete],[62.3,2.8,pale],[62.3,1.6,concrete],[66.6,1.5,concrete],[66.6,1.8,pale],[67.1,1.8,pale]],c);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,p=wall(0,0,Math.sin(a),Math.cos(a));
    panel(m,p,0,54.8,.8,5,2.21,dark);ogive(m,p,0,62.8,.6,3.2,1.62,dark);
  }
  onion(m,0,67.1,0,1.5,2,0xb9c2c4,{n:detail?16:8,tip:1,swell:1.04});
}

// Yahya Merchant's tomb of Jinnah: a cube of leaning marble walls under a
// plain dome, on a square terrace.
export function mazarQuaid(m) {
  const {detail,night,face}=m,white=0xeeebe2,shade=0xd6d2c6,dark=night?glow(0xdba75c):0x6d675c;
  m.floodlight(0xfff2da,(code,x,y)=>.7-.004*Math.max(0,y));
  // Marble walks a step above the gardens, then the terrace. The dome stands
  // off the middle of both, towards the north-east.
  prism(m,[[-77.2,-37.8],[-77.4,-54],[-61,-53.8],[-60.6,-55],[-31.2,-54.8],[-31.2,-40],[32.9,-40],[32.9,-55.4],[36.2,-55.4],[36.2,-37.6],[24.8,-37.1],[24.8,-18.2],[53,-18.2],[59.2,-5],[54.6,-1.5],[54.6,21.3],[58.5,24],[54,27.3],[53.8,75],[-58.3,71],[-60.5,70.2],[-78.2,69.6],[-78.2,56],[-78.6,46],[-78.4,-33.6]],-8,2,0xd8d2c4,0xddd7ca);
  const X=-19.6,Z=8.8,W=41.4,L=45.7;
  m.box(X,-8,Z,2*W,12.2,2*L,0xcfc7b6);
  if(detail)for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(X+W*u,Z+L*v,u,v),n=i%2?16:14;
    for(let j=0;j<n;j++)panel(m,p,(j-n/2+.5)*5.6,.4,4,3,.05,0xb0a794);
    m.box(v?0:X+(W+2.5)*u,-8,u?0:Z+(L+2.5)*v,i%2?7:22,11,i%2?22:7,0xc2b9a6);
  }
  const f=4.2,h=22.6,r=15.6,R=13.4;
  const foot=[[-r,r],[r,r],[r,-r],[-r,-r]],head=[[-R,R],[R,R],[R,-R],[-R,-R]];
  m.skin(foot.map(([x,z])=>[x,f,z]),head.map(([x,z])=>[x,f+h,z]),white);
  m.box(0,f+h-.2,0,26.6,.5,26.6,shade);
  for(const s of sides)for(const t of sides)m.box(s*10.8,f+h+.3,t*10.8,4.8,1.5,4.8,white);
  const drum=f+h+.3;
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a));
    // The portals follow the lean of the wall.
    const p=(x,y,d=0)=>{const q=r-(r-R)*(y-f)/h+d;return [v*x+u*q,y,-u*x+v*q];};
    ogive(m,p,0,f,8.4,13.4,.08,shade);ogive(m,p,0,f,7.4,12.4,.15,dark);
    if(detail)for(let j=-2;j<=2;j++)m.beam(p(j*1.3,f,.2),p(j*1.3,f+11.2-Math.abs(j)*1.9,.2),.09,0xb58a48);
    const c=a+tau/8,q=wall(0,0,Math.sin(c),Math.cos(c));
    if(detail)for(let j=-1;j<=1;j++)ogive(m,q,j*1.5,drum+1.9,1.1,2.1,11.3-j*j*.1,dark);
  }
  lathe(m,0,0,[[drum,11.2],[drum+4.4,11.2,white]],detail?32:14,false);
  shell(m,0,0,drum+4.4,11.2,7.8,white,{n:detail?32:14,rows:detail?8:4,top:.985});
  m.tower(0,drum+12.1,0,.4,4.1,.05,gilded(m),5);
}

// Vedat Dalokay's mosque: a tent of eight folded concrete planes between
// four pencil minarets. The court lies to the east (+X).
export function faisalMosque(m) {
  const {detail,face,night}=m,white=0xe8e6df,shade=0xd4d2ca,pane=night?glow(0xf4d292):0x5d6f7a;
  m.floodlight(0xf3f0e4,(code,x,y)=>.62-.003*Math.max(0,y));
  prism(m,[[-50,-55],[55,-57.4],[55,-81.8],[204.7,-82.3],[215.4,-70.6],[216,-6.6],[232,-6.4],[231.6,5.3],[216,9.9],[216.6,68],[205,78.9],[48,80.9],[44.5,62.7],[52,57],[-50,55]],-9,1.6,0xbab4a6,0xd7d3c8);
  const top=41.5,A=40.2,B=37.8;
  // Corners stand on the ground, the ridges between them float over glass.
  for(let i=0;i<4;i++) {
    const c=[[A,B],[A,-B],[-A,-B],[-A,B]],[a,b]=[c[i],c[(i+1)%4]],mid=[(a[0]+b[0])/2*1.06,(a[1]+b[1])/2*1.06];
    const low=1.6,high=17.4,tip=[0,top,0],P=[a[0],low,a[1]],Q=[b[0],low,b[1]],M=[mid[0],high,mid[1]];
    const k=detail?6:2,mix=(p,q,t)=>p.map((v,j)=>v+(q[j]-v)*t);
    for(const [e,s] of [[P,1],[Q,-1]])for(let j=0;j<k;j++) {
      const q=[mix(e,tip,j/k),mix(M,tip,j/k),mix(M,tip,(j+1)/k),mix(e,tip,(j+1)/k)],col=j%2&&detail?0xe2e0d8:white;
      const t=j===k-1?q.slice(0,3):q;
      face(col,...(s>0?t:t.toReversed()));
    }
    // Glazed gable under the ridge.
    const g=p=>[p[0]*.93,p[1]-.6,p[2]*.93];
    face(pane,g(P),g(Q),g(M));
    if(detail) {
      for(const t of [.2,.35,.5,.65,.8]) {
        const y=t<.5?t*2:2-2*t,d=mix(g(P),g(Q),t);
        m.beam(d,[d[0]+(g(M)[0]-(g(P)[0]+g(Q)[0])/2)*y,1+(high-1.6)*y,d[2]+(g(M)[2]-(g(P)[2]+g(Q)[2])/2)*y],.2,shade);
      }
      m.beam(P,M,.5,shade);m.beam(M,Q,.5,shade);m.beam(M,tip,.45,shade);
    }
    // Concrete girders over the corners, and a minaret beyond each.
    m.beam([a[0]*1.03,1.6,a[1]*1.03],[0,top+.9,0],detail?.9:1,shade);
    const x=Math.sign(a[0])*47,z=Math.sign(a[1])*46;
    lathe(m,x,z,[[-9,2.7],[66,2.1,white],[66,3,shade],[67.4,3,shade],[67.4,2,white],[80,1.8,white],[90,.12,0xcaccc8]],detail?10:5);
    if(detail)for(let j=0;j<5;j++){const t=j*tau/5;m.beam([x+2.5*Math.sin(t),2,z+2.5*Math.cos(t)],[x+2.1*Math.sin(t),65,z+2.1*Math.cos(t)],.16,shade);}
  }
  onion(m,0,top+.6,0,1.1,2,gilded(m),{n:8,tip:4});
  // Pool and low porticoes of the court.
  prism(m,[[109.4,-11],[109.5,9],[117.6,17.2],[137.4,16.8],[144.3,9.1],[144.2,-10.9],[137,-18.8],[117,-18.8]],0,1.9,0xd7d3c8,night?glow(0x2b5d74):0x5c98a8);
  for(const s of sides)m.box(118,1.6,s*62,110,5,14,shade);
}

// The Golden Temple stands in its pool, on a causeway from the west (-X).
// The shrine is 12.3 m wide and ends in half a hexagon to the east, where
// steps lead to the water. The dome stands over its western part.
export function harmandir(m) {
  const {detail,box,night}=m,gold=night?glow(0xe9ad48):0xdca63a,deep=night?glow(0xa9701f):0xb07c22,pane=night?glow(0xffe2a0):0x5a4320,X=-2.9;
  m.floodlight(0xffdf9c,(code,x,y)=>.55-.004*y);
  box(1.5,-6,0,26,6.6,20,0xe5dfd2);
  const plan=o=>outwards([[X-6.15-o,-6.15-o],[X-6.15-o,6.15+o],[X+10+o*.4,6.15+o],[X+14.5+o,2.1+o*.4],[X+14.5+o,-2.1-o*.4],[X+10+o*.4,-6.15-o]]);
  // Marble below, gilt copper above, its parapet 9.4 m over the floor.
  prism(m,plan(0),.6,4.4,marble);
  prism(m,plan(0),4.4,9.7,gold);
  prism(m,plan(.6),4.2,4.55,gold);prism(m,plan(.5),9.5,9.95,gold);
  const bay=(p,w,xs)=>{
    ogive(m,p,0,.7,w*.78,3.2,.1,0xb9b2a4);ogive(m,p,0,.7,w*.56,2.7,.18,pane);
    panel(m,p,0,5.2,w,3.4,.4,deep);panel(m,p,0,5.6,w*.78,2.5,.46,pane);
    if(detail)for(const s of sides)for(const x of xs){panel(m,p,s*x,5.5,1.1,2.7,.1,deep);panel(m,p,s*x,5.9,.7,1.8,.16,pane);panel(m,p,s*x,1.2,1,2.4,.08,0xcfc6b4);}
    if(detail)for(let j=xs.length?-3:-1;j<=(xs.length?3:1);j++){const e=p(j*(xs.length?xs.at(-1)/3.4:1.3),0,-.1);onion(m,e[0],9.95,e[2],.3,.7,gold,{n:6,tip:.3});}
  };
  bay(wall(X-6.15,0,-1,0),3.2,[3,4.9]);
  bay(wall(X+14.5,0,1,0),2.6,[]);
  for(const s of sides) {
    bay(wall(X+1.9,s*6.15,0,s),3.2,[3,5,7]);
    bay(wall(X+12.25,s*4.125,.669,s*.743),2.2,[]);
    chhatri(m,X-5.5,9.95,s*5.5,1.1,1.8,gold,gold,{rise:1.6,tip:1,lotus:gold});
    chhatri(m,X+11.3,9.95,s*3.9,1.1,1.8,gold,gold,{rise:1.6,tip:1,lotus:gold});
  }
  box(X,9.95,0,5.9,2,5.9,gold);
  if(detail)for(let i=0;i<4;i++){const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(X+2.95*u,2.95*v,u,v);for(const x of [-1.8,0,1.8])ogive(m,p,x,10.2,1.05,1.5,.08,pane);}
  lathe(m,X,0,[[11.95,2.55],[12.35,2.65,gold]],detail?20:8,false);
  onion(m,X,12.35,0,2.45,3,gold,{n:detail?20:8,tip:1.85,lotus:gold});
  // Causeway and its gate, the Darshani Deori.
  box(-42.2,-6,0,61.6,6.5,6.4,0xe8e2d5);
  for(const s of sides)for(let j=0;j<(detail?13:4);j++) {
    const x=-12-j*(detail?4.9:18);
    m.beam([x,.5,s*2.9],[x,3.4,s*2.9],.12,gold);
  }
  box(-77,-6,0,9,16,17,marble);
  portal(m,wall(-72.5,0,1,0),0,.4,6.4,9,.1,marble,{trim:cream,door:cream});
  portal(m,wall(-81.5,0,-1,0),0,.4,6.4,9,.1,marble,{trim:cream,door:cream});
  for(const s of sides)for(const u of sides)chhatri(m,-77+u*3.4,10,s*7,1.2,1.8,marble,marble,{rise:1.6,tip:.8});
}

// The Charminar of 1591: four minarets of 49 m on four open arches.
export function charminar(m) {
  const {detail,night}=m,plaster=0xdcc49e,pale=0xead9b8,shade=0xb79a72,pane=night?glow(0xf1b866):0x5a4836,W=9.8;
  m.floodlight(0xffd08c,(code,x,y)=>.62-.004*Math.max(0,y));
  const top=15.4,w=11,h=12.6,n=detail?12:4;
  m.box(0,-6,0,25,6.3,25,0xa0907c);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(W*u,W*v,u,v),q=wall((W-3)*u,(W-3)*v,-u,-v);
    // Pointed arches seen from outside and from within.
    const arc=j=>{const t=2*j/n-1;return [t*w/2,h-5.6*Math.abs(t)**1.7];};
    for(const [f,wide] of [[p,2*W],[q,2*W-6]]) {
      if(wide>w)for(const s of sides)panel(m,f,s*(wide+w)/4,.3,(wide-w)/2,top-.3,0,plaster);
      for(let j=0;j<n;j++){const [x,y]=arc(j),[X,Y]=arc(j+1);m.face(plaster,f(x,y),f(X,Y),f(X,top),f(x,top));}
    }
    for(let j=0;j<n;j++){const [x,y]=arc(j),[X,Y]=arc(j+1);m.face(shade,p(x,y),p(x,y,-3),p(X,Y,-3),p(X,Y));}
    for(const s of sides){const f=[p(s*w/2,.3),p(s*w/2,.3,-3),p(s*w/2,h-5.6,-3),p(s*w/2,h-5.6)];m.face(shade,...(s<0?f:f.toReversed()));}
    // Two galleries above the arches, the upper one a mosque.
    for(let j=0;j<(detail?9:3);j++) {
      const k=detail?2:6,x=(j-(detail?4:1))*k;
      ogive(m,p,x,16.4,k*.66,3.6,.1,pane);
      if(detail){ogive(m,p,x,21,k*.6,2.6,.1,pane);panel(m,p,x,24.2,1.1,1.1,.1,shade);}
    }
    if(detail)for(const y of [15.4,20.3,23.8])panel(m,p,0,y,2*W,.4,.5,pale);
    if(detail)dial(m,wall((W+.2)*u,(W+.2)*v,u,v),18.3,1,night?glow(0xfff0cc):0xf0e8d4,shade,0x2c2a28);
    const c=a+tau/8,x=W*Math.sign(Math.sin(c))*1.08,z=W*Math.sign(Math.cos(c))*1.08,s=[[-6,2.6],[15.4,2.4,plaster]];
    for(const y of [15.4,24,32.4,40]) {
      const r=2.25-(y-15)*.016;
      s.push([y,r+1.1,pale],[y+1.3,r+1.1,pale],[y+1.3,r,plaster]);
      if(y<40)s.push([y+(y<20?8.6:y<30?8.4:7.6),r-.12,plaster]);
    }
    s.push([43.6,1.7,plaster],[43.8,2.1,pale]);
    lathe(m,x,z,s,detail?12:5);
    onion(m,x,43.8,z,1.75,2.9,pale,{n:detail?12:5,tip:2.2});
  }
  m.box(0,top,0,2*W,9.6,2*W,plaster);
  m.box(0,25,0,2*W+1,.6,2*W+1,pale);
}

// Sir William Emerson's memorial to Victoria in white Makrana marble.
export function victoriaMemorial(m) {
  const {detail,box,night}=m,white=0xebe7dc,shade=0xd1ccbf,pane=night?glow(0xe9c98c):0x6a6b6a,X=7.6,Z=16.8;
  m.floodlight(0xfff3de,(code,x,y)=>.68-.0045*Math.max(0,y));
  const plan=[[4.7,-43.8],[34.3,-43.8],[34.6,-52],[44.5,-52],[44.3,-42.7],[37.3,-42.6],[37.3,-26.4],[8.6,-26.4],[8.6,-6.6],[33.5,-6.4],[37.6,-1.4],[43.4,10],[43.3,18.9],[34.6,18.8],[34.4,16],[-1.8,16],[-1.8,22.7],[-14.7,22.7],[-14.7,16],
    [-49.4,15.8],[-50.2,18],[-60.2,17.8],[-60.1,8.7],[-53.4,8.6],[-49.6,-1.5],[-49.3,-6.4],[-23.2,-6.4],[-23.4,-25.6],[-52.5,-25.4],[-52.6,-41.8],[-59.7,-42.2],[-59.4,-52.2],[-50.9,-51.8],[-50.8,-44],[-19.9,-43.8],[-19.9,-53.4],[-14.2,-56],[-2.4,-56],[4.7,-53.3]].map(([x,z])=>[x+X,z+Z]);
  lot(m,plan,-5,14.6,white,shade,{bay:5.4,rows:[[1.6,5],[8.6,3.6]],shape:'round',trim:shade,size:.42,day:0x6a6b6a,warm:0xe9c98c,shortest:9});
  edges(outwards(plan),(p,w)=>{if(w>5)ledge(m,p,w,13.7,.8,.5,white);});
  // Corner towers with their own domes.
  for(const [x,z] of [[39.4,-47.4],[-55,-47.4],[39,14],[-55,13.2]]) {
    box(x+X,14.6,z+Z,8.4,4.4,8.4,white);
    lathe(m,x+X,z+Z,[[19,3.6],[23.6,3.5,white],[23.8,4.1,white]],detail?8:5,false);
    onion(m,x+X,23.8,z+Z,3.3,4.4,white,{n:detail?12:6,tip:1.8,swell:1.02});
  }
  // Portals to the north and south with round pediments.
  for(const [z,s] of [[-39.9,-1],[40.2,1]]) {
    const x=0,p=wall(x,z,0,s);
    box(x,-5,z-s*4,18.6,24,8,white);
    if(detail){m.arch(...p(0,.5,.1),angle(p),8.6,13.6,pane,shade);panel(m,p,0,.5,8.6,5.2,.16,shade);for(const t of [-2.6,0,2.6])panel(m,p,t,.5,1.7,4.4,.22,pane);}
    else {panel(m,p,0,.5,8.2,9.6,.1,pane);m.face(pane,p(-4.1,10.1,.1),p(4.1,10.1,.1),p(2.6,13.1,.1),p(-2.6,13.1,.1));}
    if(detail)panel(m,p,0,17.6,18.6,.7,.4,shade);
    for(const t of sides)chhatri(m,t*7.4,19,z-s*4,1.6,2.4,white,white,{rise:2,tip:.8});
  }
  // Central hall and the dome under the turning Angel of Victory: 56 m.
  box(0,14.6,0,31,8.4,31,white);box(0,22.6,0,32,.7,32,shade);
  for(const s of sides)for(const t of sides) {
    lathe(m,s*13,t*13,[[23.3,2.9],[28.6,2.8,white],[28.8,3.4,white]],detail?8:5,false);
    onion(m,s*13,28.8,t*13,2.6,3.4,white,{n:detail?12:6,tip:1.4,swell:1.02});
  }
  const n=detail?32:12;
  lathe(m,0,0,[[23.3,11],[34.4,10.8,white],[34.4,11.8,shade],[35.6,11.8,white],[35.6,10.4,white]],n,false);
  if(detail)for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,p=wall(0,0,Math.sin(a),Math.cos(a));
    ogive(m,p,0,25.4,2.2,7,10.84,pane);
    m.box(11.6*Math.sin(a+tau/32),23.3,11.6*Math.cos(a+tau/32),.8,11.1,.8,white);
  }
  shell(m,0,0,35.6,10.3,11,white,{n,rows:detail?8:4,rib:shade,ribs:4,top:.86});
  lathe(m,0,0,[[46,2.4],[49,2,white],[49.2,2.5,shade],[50.8,.5,white]],detail?12:6);
  figure(m,0,50.6,0,4.9,night?glow(0x5d5a50):0x35373a);
}

// Louis Kahn's parliament: an octagon of concrete banded with marble, with
// circles, triangles and slots cut out of its outer walls.
export function jatiyaSangsad(m) {
  const {detail}=m,concrete=0xb0aca3,band=0xd6d3ca,dark=m.night?glow(0xc99a58):0x4b4a48;
  m.floodlight(0xffe6c0,(code,x,y)=>.5-.004*Math.max(0,y));
  const bands=(p,w,y,top)=>{if(detail)for(let h=y+1.6;h<top-.4;h+=3.05)panel(m,p,0,h,w,.32,.06,band);};
  const mass=(ring,y,top,draw)=>{
    const r=outwards(ring);
    prism(m,r,y,top,concrete,0x9c9890);
    edges(r,(p,w,i)=>{if(w<3)return;bands(p,w,Math.max(0,y),top);draw?.(p,w,i);});
  };
  const disc=(p,u,y,r)=>{
    const n=detail?20:8,at=i=>p(u+r*Math.cos(i*tau/n),y+r*Math.sin(i*tau/n),.12);
    for(let i=0;i<n;i++)m.face(dark,p(u,y,.12),at(i),at(i+1));
  };
  const tri=(p,u,y,w,h)=>m.face(dark,p(u-w/2,y,.12),p(u+w/2,y,.12),p(u,y+h,.12));
  // One building on the surveyed outline, its walls standing in the lake. A
  // ring of roof, lit from below through its slots, ties nine blocks to the
  // assembly in the middle.
  const roof=0x8d8577,brick=0x9a6a55;
  prism(m,outwards([[-20.5,-48.2],[14,-49.1],[44.3,-19],[48,-17],[48,14.5],[45.7,15.6],[15.6,46.9],[-19.5,47.2],[-49.8,17.1],[-54,14],[-54,-15],[-49.5,-17.9]]),-7,27,concrete,roof);
  if(detail)for(let i=0;i<8;i++) {
    // Beams of the roof over the walk.
    const a=i*tau/8;
    for(let j=-4;j<5;j++) {
      const at=r=>[r*Math.sin(a)+j*2.6*Math.cos(a),27.1,r*Math.cos(a)-j*2.6*Math.sin(a)];
      m.beam(at(33),at(i%2?44:45.5),.5,0xa8a092);
    }
  }
  // Assembly hall: light wells around it, then the octagon of the chamber.
  mass([[-30.9,5.8],[-22.1,5.4],[-21.8,-6.1],[-30.6,-6.7],[-26.5,-18],[-19.8,-12],[-11.6,-19.7],[-18.2,-26.7],[-6.9,-31.4],[-7,-22.1],[4.5,-21.8],[4.6,-31.7],[16.3,-25.9],[9.7,-18.7],[17.4,-10.5],[25,-17.1],[29.6,-5.8],[19.2,-5.4],
    [19.5,6.1],[28.8,5.6],[24.2,17.4],[17.5,10.9],[9.3,19.1],[15.4,26.1],[4.7,30.2],[4.2,20.9],[-7.3,21.2],[-7.4,31],[-18,25.9],[-11.5,18.7],[-19.7,10.5],[-26.2,17.1]],27,43.5,p=>{
    const q=p(0,0);
    if(Math.hypot(q[0],q[2])>24)disc(p,0,36,4.3);
  });
  const oct=r=>Array.from({length:8},(_,i)=>[-1.3+r*Math.sin((i+.5)*tau/8),-.3+r*Math.cos((i+.5)*tau/8)]);
  mass(oct(22.5),27,43.5,(p,w)=>{if(detail)panel(m,p,0,37.6,w*.5,5,.1,dark);});
  // Its white parasol of concrete hangs behind the parapet.
  const rim=[[43.5,22.5],[46.6,22.5],[46.6,20.4],[43.6,20.4]].map(([y,r])=>oct(r).map(([x,z])=>[x,y,z]));
  for(let i=0;i<3;i++)m.skin(rim[i],rim[i+1],concrete,false);
  lathe(m,-1.3,-.3,[[43.4,16.5],[44.2,16,0xd9d7cf],[45.7,9,0xe6e4dc],[46.3,1.5,0xe6e4dc]],detail?16:8);
  // Four office blocks on the diagonals, open to the sky over their courts.
  for(const r of [[[-32.2,-61.6],[-20.5,-48.2],[-49.5,-17.9],[-61.2,-30.8]],[[-61.6,29.4],[-49.8,17.1],[-19.5,47.2],[-29.7,59.6]],[[59.1,27.5],[45.7,15.6],[15.6,46.9],[29,58.2]],[[27.6,-62.4],[14,-49.1],[44.3,-19],[58.3,-32.3]]]) {
    mass(r,-7,33.5,(p,w)=>{
      if(w<25)return;
      // One slot from top to bottom between two triangles over square openings.
      panel(m,p,0,1.5,2.2,31,.1,dark);
      for(const u of [-1,1]){tri(p,u*w*.385,11,6.6,17);if(detail)panel(m,p,u*w*.385,3,5.4,5.4,.12,dark);}
    });
    const at=(u,v)=>[0,1].map(k=>(r[0][k]*(1-u)+r[1][k]*u)*(1-v)+(r[3][k]*(1-u)+r[2][k]*u)*v);
    for(const [v,V,col] of [[.05,.36,0x6a675f],[.4,.6,brick],[.64,.95,0x6a675f]])prism(m,outwards([at(.1,v),at(.9,v),at(.9,V),at(.1,V)]),33.4,33.7,col);
  }
  // Ministers' lounges to the east, behind walls with round openings, and the
  // round stair towers of the dining hall to the west.
  mass([[46,-15],[46.3,-17.2],[51,-20.8],[54.9,-21.6],[58,-21.4],[58,-18.4],[72.7,-18.7],[72.7,13.1],[58.4,13.7],[58.7,17.6],[51.1,16.5],[46,13]],-7,33.5,(p,w)=>{if(w>28)disc(p,0,15,8);});
  mass([[-77.4,-3.4],[-76.1,-13.8],[-74.7,-17.5],[-69,-21.5],[-65.6,-22.3],[-61.3,-21.5],[-58.7,-19.7],[-55.6,-16.2],[-53,-9.5],[-53,-2.6]],-7,33.5);
  mass([[-77.1,1],[-53,1.2],[-53,8.1],[-54.3,11.3],[-56.2,15],[-61.4,19],[-66.9,19.2],[-70.1,18.4],[-75.8,13.1],[-76.7,10.3]],-7,33.5);
  prism(m,outwards([[-62,-3],[-53,-3],[-53,1.1],[-62,1.1]]),-7,27.3,dark);
  // North entrance from the presidential plaza.
  mass([[-19.3,-47],[-18.4,-79.3],[-5.7,-79.5],[-5.6,-74],[1,-74.1],[1.4,-79.6],[14,-79.2],[12.5,-47]],-7,33.5,(p,w)=>{
    if(w>25)tri(p,0,4,14,20);
    else if(w<8)panel(m,p,0,0,w,33.5,.12,dark);
  });
  // The mosque over the south entrance, turned a little towards Mecca, and
  // the half-round hall before it.
  mass([[13.3,46],[13.2,49.5],[11.1,55.3],[8.7,58.5],[5.3,61],[-10.5,60],[-15.1,54.1],[-17,50.6],[-16.8,46]],-7,30.4);
  mass([[-13.1,59],[8.7,59],[8.8,87.6],[-13.4,87.2]],-7,31);
  for(const [x,z] of [[-13.1,66],[8.7,67.6],[-13.3,86.4],[8.6,87.6]]) {
    lathe(m,x,z,[[-7,6.9],[31.3,6.9,concrete],[31.3,6.1,band],[30.9,6.1,dark]],detail?20:8);
    if(detail)for(let h=2.4;h<30;h+=3.05)lathe(m,x,z,[[h,6.96],[h+.32,6.96,band]],20,false);
  }
}

// Nelum Kuluna in Colombo, 350 m: a lotus bud on a green stem.
export function lotusTower(m) {
  const {detail,night,face}=m,stem=0x7fa89b,rose=[0xb8468e,0xa83a86,0xc85a9c],glass=night?glow(0xf3cf96):0x51687a;
  m.floodlight(0xe8d8ff,(code,x,y)=>y>205&&y<262?.75:.3);
  const n=detail?32:12;
  lathe(m,0,0,[[-6,41.4],[5,41.2,0x6d8499],[5,39,0xb8c4cc],[11,38,0x5f7a90],[11,36,0xb8c4cc],[17,32,0x5f7a90],[20,22,0xb8c4cc],[21,14,0xb8c4cc]],n);
  // Eight petals of the base lie open over the hall.
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,at=(r,s,y)=>[r*Math.sin(a+s),y,r*Math.cos(a+s)];
    face(rose[2],at(24,-.3,21.4),at(37,-.2,15.2),at(43,0,11.9),at(24,0,22.9));
    face(rose[1],at(24,0,22.9),at(43,0,11.9),at(37,.2,15.2),at(24,.3,21.4));
  }
  lathe(m,0,0,[[20,10.4],[34,9,stem],[120,7.6,stem],[205,7.2,stem]],detail?16:8,false);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8;
    m.beam([10*Math.sin(a),22,10*Math.cos(a)],[7.6*Math.sin(a),205,7.6*Math.cos(a)],.5,0xb9c6b4);
  }
  // The bud: petals of steel around seven round floors.
  const prof=t=>9+13*Math.sin(Math.PI*Math.min(1,.12+t*.62))**1.3,rows=detail?7:3,k=detail?24:8;
  for(let j=0;j<rows;j++)for(let i=0;i<k;i++) {
    const at=(i,j)=>{const t=j/rows,q=prof(t)*(detail?(i%3===0?.95:1.01):1),a=i*tau/k;return [q*Math.sin(a),204+44*t,q*Math.cos(a)];};
    face(rose[(Math.floor(i/3)+(j>4?1:0))%3],at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
  }
  lathe(m,0,0,[[204,7.2],[204.4,prof(0),0x8a3a74]],k,false);
  // Tips stand free above the viewing gallery.
  const r=prof(1);
  for(let i=0;i<8;i++) {
    const at=(o,y,q)=>{const a=(i+o)*tau/8;return [q*Math.sin(a),y,q*Math.cos(a)];};
    face(rose[i%3],at(0,248,r),at(1,248,r),at(.5,258,r*.93));
    face(rose[(i+1)%3],at(1,248,r-.3),at(0,248,r-.3),at(.5,258,r*.93-.3));
  }
  lathe(m,0,0,[[248,r-.6],[248.4,13.4,0x9aa4a8],[254,13.4,glass],[254,14,0xd5dadd],[256,14,0xd5dadd],[256,12,glass],[261,12,glass],[261,12.8,0xd5dadd],[263,12.4,0xd5dadd],[268,5,0xc3cace],[268,2.6,0xc3cace],[290,2.2,0xe4e6e6],[290,1.8,0xc33b32],[305,1.6,0xc33b32],[305,1.3,0xe4e6e6],[322,1.1,0xe4e6e6],[322,.8,0xc33b32],[338,.6,0xc33b32],[350,.12,night?glow(0xff3a28):0xe4e6e6]],detail?20:8);
}

// The stupa of Boudha: three terraces of twenty corners, the white dome, and
// the eyes of the Buddha under thirteen gilt steps.
export function boudhanath(m) {
  const {detail,night}=m,white=0xeeebe1,wash=0xd9d3c4,gold=gilded(m);
  m.floodlight(0xffe3b0,(code,x,y)=>.55-.004*y);
  const plan=(r)=>{
    // A square with stepped corners.
    const a=r*.44,b=r*.72,c=r,q=[[a,c],[b,c*.88],[b,b],[c*.88,b],[c,a]],out=[];
    for(let i=0;i<4;i++)for(const [x,z] of q)out.push([[x,z],[z,-x],[-x,-z],[-z,x]][i]);
    return outwards(out);
  };
  [[41.5,-5,3.6],[32,3.6,6.8],[25.4,6.8,9.4]].forEach(([r,y,top],i)=>{
    prism(m,plan(r),y,top,i?white:wash,wash);
    if(detail)edges(plan(r),(p,w)=>{panel(m,p,0,top-.5,w,.45,.15,i%2?0xc9a45c:0xb9573f);});
  });
  const n=detail?36:14;
  lathe(m,0,0,[[9.4,19],[10.6,19,wash],[10.6,17.6,white]],n,false);
  // Low swelling dome, streaked with saffron.
  shell(m,0,0,10.6,17.4,11,white,{n,rows:detail?8:4,top:.9});
  if(detail)for(let i=0;i<16;i++) {
    const a=i*tau/16,t=.62*Math.PI/2,u=.78*Math.PI/2,at=(k,w)=>[17.5*Math.cos(k)*Math.sin(a+w),10.75+11*Math.sin(k)/Math.sin(.9*Math.PI/2),17.5*Math.cos(k)*Math.cos(a+w)];
    m.face(0xd9a24a,at(t,-.05),at(t,.05),at(u,.1),at(u,-.1));
  }
  m.box(0,21,0,8.6,1.2,8.6,white);
  m.box(0,22,0,7.4,4.2,7.4,gold);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(3.7*u,3.7*v,u,v);
    for(const s of sides) {
      panel(m,p,s*1.35,23.9,1.7,.75,.06,0xf4f1e8);
      if(detail){panel(m,p,s*1.35,24,.6,.5,.1,0x274a86);panel(m,p,s*1.35,24.9,1.9,.25,.1,0x274a86);}
    }
    if(detail){panel(m,p,0,22.8,.35,1,.1,0xb23a2c);panel(m,p,0,25.4,.4,.4,.1,0xb23a2c);}
  }
  const steps=detail?13:4;
  for(let j=0;j<steps;j++) {
    const w=7.8*(1-j/steps*.76),h=5.2/steps;
    m.box(0,26.2+j*h,0,w,h,w,gold,w*.93,w*.93);
  }
  lathe(m,0,0,[[31.1,.7],[31.6,2,gold],[32,2,gold],[32.2,.6,gold],[33.6,.8,gold],[36,.05,gold]],detail?12:6);
  // Strings of prayer flags.
  if(detail)for(let i=0;i<12;i++) {
    const a=(i+.5)*tau/12,end=[33*Math.sin(a),7.7,33*Math.cos(a)],start=[1.2*Math.sin(a),31.3,1.2*Math.cos(a)];
    const at=t=>{const k=1-t;return [start[0]*k+end[0]*t,start[1]*k+end[1]*t-4*t*k,start[2]*k+end[2]*t];};
    const c=[0x2f5fa8,0xf2efe6,0xc23a30,0x3a8a4a,0xe0b83a];
    for(let j=0;j<10;j++) {
      const p=at((j+.1)/10),q=at((j+.9)/10);
      const f=[[p[0],p[1]-.75,p[2]],[q[0],q[1]-.75,q[2]],q,p];
      m.face(c[(i+j)%5],...f);m.face(c[(i+j)%5],...f.toReversed().map(([x,y,z])=>[x+.03*Math.cos(a),y,z-.03*Math.sin(a)]));
    }
  }
}
