// Lahore, Karachi, Islamabad, Amritsar, Hyderabad, Kolkata, Dhaka, Colombo
// and Kathmandu.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { ogive } from './landmark-ottoman.js';
import { figure, lot, shell } from './landmark-stonework.js';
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
  box(88,f,0,16.8,17.6,24,redstone);
  portal(m,g,0,f,14.4,16.6,.1,redstone,{band:.16,door:cream});
  portal(m,wall(79.6,0,-1,0),0,f,14.4,16.6,.1,redstone,{band:.16,door:cream});
  if(detail)for(let j=0;j<9;j++)for(const u of [80.4,95.6])onion(m,u,f+17.6,(j-4)*2,.8,1.4,marble,{n:6,tip:.5});
  for(const s of sides)for(const u of [81,95])chhatri(m,u,f+17.6,s*11.2,1.2,2,redstone,marble,{rise:1.6,tip:.7});
  for(let j=0;j<(detail?6:2);j++)box(100,-8,0,12-j*(detail?1.7:5),8+f*(j+1)/(detail?6:2)-.03,30,j%2?0xb0644a:0xa65a43);
  box(4,f,0,15,.4,15,marble);
}

// Nasreddin Murat-Khan's tower stands on a five-pointed star.
export function minarPakistan(m) {
  const {detail,face}=m,concrete=0xdcd6c8,pale=0xeeeae0;
  m.floodlight(0xf6f0dc,(code,x,y)=>.6-.002*Math.max(0,y));
  lathe(m,0,0,[[-4,28],[2.4,27,0xa77a62],[2.4,23,0xb9a48e],[4.6,22,0x8a8178]],detail?30:12);
  // Ten petals open around the foot.
  const n=10,R=t=>8.4+3.6*t**2,rows=detail?4:2;
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n,u=Math.sin(a),v=Math.cos(a);
    const at=(s,t)=>{const w=3*Math.sqrt(1-t*.98)*s,r=R(t)-.5*s*s;return [r*u+w*v,4.6+9.4*t,r*v-w*u];};
    for(let j=0;j<rows;j++)for(const s of [-1,0]) {
      const q=[at(s,j/rows),at(s+1,j/rows),at(s+1,(j+1)/rows),at(s,(j+1)/rows)];
      face(pale,...q);face(concrete,...q.toReversed().map(([x,y,z])=>[x-.2*u,y,z-.2*v]));
    }
  }
  // Fluted shaft of five sides, narrowing upwards.
  const k=detail?20:10,ring=(y,r)=>Array.from({length:k},(_,i)=>{const q=r*(detail?(i%4===0?1.12:i%2?.92:1):i%2?1.05:.96);return [q*Math.sin(i*tau/k),y,q*Math.cos(i*tau/k)];});
  const prof=[[4.6,6.6],[14,4.9],[24,4],[34,3.5],[44,3.15],[50,3]];
  for(let j=1;j<prof.length;j++)m.skin(ring(...prof[j-1]),ring(...prof[j]),j%2?concrete:0xd2cbbc,false);
  lathe(m,0,0,[[48,3.2],[50.4,5,concrete],[51.6,5,pale],[51.6,3.4,concrete],[54.4,3.3,m.night?glow(0xf5d796):0x5b6b70],[54.4,4.6,pale],[55.4,4.5,pale],[55.4,2.6,concrete],[58.2,2.5,concrete]],detail?20:10);
  onion(m,0,58.2,0,2.4,3.6,0xb9c2c4,{n:detail?16:8,tip:8.4,swell:1.04});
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
    m.box(v?0:X+(W+2.5)*u,-8,u?0:Z+(L+2.5)*v,i%2?7:22,10,i%2?22:7,0xc2b9a6);
  }
  const f=4.2,h=22.6,r=15.6,R=13.4;
  const foot=[[-r,r],[r,r],[r,-r],[-r,-r]],head=[[-R,R],[R,R],[R,-R],[-R,-R]];
  m.skin(foot.map(([x,z])=>[x,f,z]),head.map(([x,z])=>[x,f+h,z]),white);
  m.box(0,f+h,0,27.6,.9,27.6,shade);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a));
    // The portals follow the lean of the wall.
    const p=(x,y,d=0)=>{const q=r-(r-R)*(y-f)/h+d;return [v*x+u*q,y,-u*x+v*q];};
    ogive(m,p,0,f,13.4,17.6,.08,shade);ogive(m,p,0,f,11.6,16.2,.15,dark);
    if(detail)for(let j=-3;j<=3;j++)m.beam(p(j*1.55,f,.2),p(j*1.55,f+14.6-Math.abs(j)*1.6,.2),.09,0xb58a48);
  }
  shell(m,0,0,f+h+.9,11.4,11.6,white,{n:detail?32:14,rows:detail?8:4,top:.985});
  m.tower(0,f+h+12.3,0,.4,3.4,.05,gilded(m),5);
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
  m.box(107,1.6,3,34,.3,34,night?glow(0x2b5d74):0x5c98a8);
  for(const s of sides)m.box(118,1.6,s*62,110,5,14,shade);
}

// The Golden Temple stands in its pool, on a causeway from the west (-X).
export function harmandir(m) {
  const {detail,box,night}=m,gold=night?glow(0xe9ad48):0xdca63a,deep=night?glow(0xa9701f):0xb07c22,pane=night?glow(0xffe2a0):0x5a4320,water=night?glow(0x1e3440):0x3f6f78;
  m.floodlight(0xffdf9c,(code,x,y)=>.55-.004*y);
  box(0,-6,0,28,6.6,28,0xe5dfd2);
  if(water)box(0,-6,0,19.6,6.9,19.6,marble);
  // Marble below, gilt copper above.
  box(0,.9,0,16.6,5,16.6,marble);
  box(0,5.9,0,16.6,7.4,16.6,gold);
  box(0,5.7,0,18.4,.45,18.4,gold);box(0,12.9,0,18,.6,18,gold);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(8.3*u,8.3*v,u,v);
    ogive(m,p,0,1,3.4,4.3,.1,0xb9b2a4);ogive(m,p,0,1,2.4,3.6,.18,pane);
    panel(m,p,0,7,4.4,4.6,.5,deep);panel(m,p,0,7.6,3.4,3.4,.56,pane);
    if(detail)for(const s of sides)for(const x of [4,6.6]){panel(m,p,s*x,7.4,1.5,3.6,.1,deep);panel(m,p,s*x,8,.9,2.4,.16,pane);panel(m,p,s*x,1.6,1.4,3.2,.08,0xcfc6b4);}
    const c=a+tau/8;
    chhatri(m,8.2*Math.sign(Math.sin(c)),13.5,8.2*Math.sign(Math.cos(c)),1.5,2.4,gold,gold,{rise:2.1,tip:1.3});
    if(detail)for(let j=-3;j<=3;j++){const q=p(j*1.7,0,.2);onion(m,q[0],13.5,q[2],.42,.9,gold,{n:6,tip:.4});}
  }
  box(0,13.5,0,9.4,3.4,9.4,gold);
  if(detail)for(let i=0;i<4;i++){const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(4.7*u,4.7*v,u,v);for(const x of [-2.8,0,2.8])ogive(m,p,x,13.9,1.7,2.6,.08,pane);}
  lathe(m,0,0,[[16.9,4.3],[17.6,4.5,gold]],detail?20:8,false);
  onion(m,0,17.6,0,4.1,4.9,gold,{n:detail?20:8,tip:3.2,lotus:gold});
  // Causeway and its gate, the Darshani Deori.
  box(-43,-6,0,60,6.5,6.4,0xe8e2d5);
  for(const s of sides)for(let j=0;j<(detail?13:4);j++) {
    const x=-15-j*(detail?4.6:17);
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
    for(let j=0;j<n;j++){const [x,y]=arc(j),[X,Y]=arc(j+1);m.face(shade,p(X,Y),p(X,Y,-3),p(x,y,-3),p(x,y));}
    for(const s of sides){const f=[p(s*w/2,.3),p(s*w/2,.3,-3),p(s*w/2,h-5.6,-3),p(s*w/2,h-5.6)];m.face(shade,...(s<0?f:f.toReversed()));}
    // Two galleries above the arches, the upper one a mosque.
    for(let j=0;j<(detail?9:3);j++) {
      const k=detail?2:6,x=(j-(detail?4:1))*k;
      ogive(m,p,x,16.4,k*.66,3.6,.1,pane);
      if(detail){ogive(m,p,x,21,k*.6,2.6,.1,pane);panel(m,p,x,24.2,1.1,1.1,.1,shade);}
    }
    if(detail)for(const y of [15.4,20.3,23.8])panel(m,p,0,y,2*W,.4,.5,pale);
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
  edges(outwards(plan),(p,w)=>{if(w>5)panel(m,p,0,13.7,w,.8,.5,white);});
  // Corner towers with their own domes.
  for(const [x,z] of [[39.4,-47.4],[-55,-47.4],[39,14],[-55,13.2]]) {
    box(x+X,14.6,z+Z,8.4,4.4,8.4,white);
    lathe(m,x+X,z+Z,[[19,3.6],[23.6,3.5,white],[23.8,4.1,white]],detail?8:5,false);
    onion(m,x+X,23.8,z+Z,3.3,4.4,white,{n:detail?12:6,tip:1.8,swell:1.02});
  }
  // Portals to the north and south with round pediments.
  for(const [z,s] of [[-39.2,-1],[39.5,1]]) {
    const x=0,p=wall(x,z,0,s);
    box(x,-5,z-s*4,18.6,24,8,white);
    ogive(m,p,0,.5,9.4,15,.1,shade);ogive(m,p,0,.5,7.8,13.6,.2,pane);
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
  const {detail}=m,concrete=0xb0aca3,band=0xd6d3ca,dark=m.night?glow(0xc99a58):0x4b4a48,water=0x54705f;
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
  prism(m,[[-80,-81.5],[76,-81.5],[76,62],[-80,62]],-7,.8,0x8e5b47,0xa0644d);
  prism(m,[[-24,62],[24,62],[24,98],[-24,98]],-7,.8,0x8e5b47,0xa0644d);
  // Assembly hall rising from the middle, eight light wells at its corners.
  const oct=(r,o=tau/16)=>Array.from({length:8},(_,i)=>[r*Math.sin(i*tau/8+o),r*Math.cos(i*tau/8+o)]);
  mass(oct(27),.8,37);
  mass(oct(18),37,46.6,(p,w)=>{if(detail)panel(m,p,0,38,w*.5,6,.1,dark);});
  for(let i=0;i<8;i++) {
    const a=i*tau/8+tau/16;
    mass([[-4,-3.4],[4,-3.4],[4,3.4],[-4,3.4]].map(([x,z])=>[25.5*Math.sin(a)+x*Math.cos(a)+z*Math.sin(a),25.5*Math.cos(a)-x*Math.sin(a)+z*Math.cos(a)]),20,41);
  }
  // Four office blocks on the diagonals.
  for(const s of sides)for(const t of sides) {
    const x=s*36,z=t*35;
    mass([[x-21,z],[x,z-21],[x+21,z],[x,z+21]],.8,33.5,(p,w)=>{
      if(detail)for(const u of [-1,1])panel(m,p,u*w*.26,3,2.6,27,.1,dark);
      tri(p,0,6,w*.34,19);
    });
  }
  // Ministers' lounges and the dining hall behind walls with round openings.
  mass([[45,-20],[72,-20],[72,14],[45,14]],.8,33.5,(p,w)=>{disc(p,0,15,w>30?8:7);});
  for(const s of sides)mass(Array.from({length:7},(_,i)=>[-58-17*Math.sin(i*Math.PI/6),-1+s*(1.2+10*(1-Math.cos(i*Math.PI/6)))]),.8,33.5);
  mass([[-49,-10],[-58,-10],[-58,8],[-49,8]],.8,33.5);
  mass([[-18,-80],[14,-80],[14,-34],[-18,-34]],.8,33.5,(p,w,i)=>{if(p(0,0,1)[2]<-80)disc(p,0,16,9);else tri(p,0,4,14,20);});
  // The mosque over the south entrance, turned a little towards Mecca.
  mass([[-12,47],[10,47],[10,90],[-12,90]],.8,31);
  for(const s of sides)for(const t of sides) {
    lathe(m,s*12-1,77+t*10.5,[[-7,5.4],[31,5.4,concrete]],detail?16:7);
    if(detail)for(let h=2.4;h<30;h+=3.05)lathe(m,s*12-1,77+t*10.5,[[h,5.48],[h+.32,5.48,band]],12,false);
  }
  for(const s of sides)m.box(s*96-2,-7,-12,34,7.2,112,water);
}

// Nelum Kuluna in Colombo, 350 m: a lotus bud on a green stem.
export function lotusTower(m) {
  const {detail,night,face}=m,stem=0x8fa48f,rose=[0xb8468e,0xa83a86,0xc85a9c],glass=night?glow(0xf3cf96):0x51687a;
  m.floodlight(0xe8d8ff,(code,x,y)=>y>205&&y<262?.75:.3);
  const n=detail?32:12;
  lathe(m,0,0,[[-6,41.4],[5,41.2,0x6d8499],[5,39,0xb8c4cc],[11,38,0x5f7a90],[11,36,0xb8c4cc],[17,32,0x5f7a90],[20,22,0xb8c4cc],[21,14,0xb8c4cc]],n);
  // Eight petals of the base lie open over the hall.
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,at=(r,s,y)=>[r*Math.sin(a+s),y,r*Math.cos(a+s)];
    face(rose[2],at(24,-.3,20.6),at(37,-.2,14.6),at(43,0,11.6),at(24,0,22.4));
    face(rose[1],at(24,0,22.4),at(43,0,11.6),at(37,.2,14.6),at(24,.3,20.6));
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
  m.box(0,21,0,7.4,1.2,7.4,white);
  m.box(0,22,0,6,4.2,6,gold);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.round(Math.sin(a)),v=Math.round(Math.cos(a)),p=wall(3*u,3*v,u,v);
    for(const s of sides) {
      panel(m,p,s*1.35,23.9,1.7,.75,.06,0xf4f1e8);
      if(detail){panel(m,p,s*1.35,24,.6,.5,.1,0x274a86);panel(m,p,s*1.35,24.9,1.9,.25,.1,0x274a86);}
    }
    if(detail){panel(m,p,0,22.8,.35,1,.1,0xb23a2c);panel(m,p,0,25.4,.4,.4,.1,0xb23a2c);}
  }
  const steps=detail?13:4;
  for(let j=0;j<steps;j++) {
    const w=6.4*(1-j/steps*.72),h=5.2/steps;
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
