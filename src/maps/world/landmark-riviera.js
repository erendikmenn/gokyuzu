// Marseille, Cannes and Nice: Notre-Dame de la Garde, La Major, Château d'If,
// the Vélodrome, the Carlton and the Negresco.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, figure, gilt, glow, inset, lathe, oval, pane, panel, prism, range, ridged, shell, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const dark=0x2c2f33, white=0xddd6c6, green=0x6d7a70, blend=0xaeac9f, trim=0xe8e2d3, lead=0x8d979b;

// A block in alternating courses of white and green stone. From afar the
// courses merge into one tone.
function banded(m,x,z,w,d,y,top,{h=1.6,roof=white}={}) {
  const base=Math.max(0,y),n=m.detail?Math.max(1,Math.round((top-base)/h)):1;
  const ring=v=>[[x-w/2,v,z+d/2],[x+w/2,v,z+d/2],[x+w/2,v,z-d/2],[x-w/2,v,z-d/2]];
  if(y<base)m.skin(ring(y),ring(base),white,false);
  for(let i=0;i<n;i++)m.skin(ring(base+(top-base)*i/n),ring(base+(top-base)*(i+1)/n),n===1?blend:i%2?green:white,false);
  m.face(roof,...ring(top));
}

// The same courses on a round or many-sided drum.
function drum(m,x,z,r,y,top,n,{h=1.6}={}) {
  const c=m.detail?Math.max(1,Math.round((top-y)/h)):1,s=[[y,r]];
  for(let i=0;i<c;i++)s.push([y+(top-y)*(i+1)/c,r,c===1?blend:i%2?green:white]);
  lathe(m,x,z,s,n);
}

const around=(x,z,r,n,draw)=>{for(let i=0;i<n;i++){const a=(i+.5)*tau/n;draw(wall(x+r*Math.sin(a),z+r*Math.cos(a),Math.sin(a),Math.cos(a)),i,a);}};

// The bell tower with the gilded Virgin is at +Z, the dome at -Z.
export function notreDameGarde(m) {
  const {box,beam,detail}=m, gold=gilt(m), rock=0xb6aa94, dome=0xa9aaa2;
  wash(m,[dark],.95,0xffe6bc,.002);
  // Terrace and ramparts of the old fort.
  prism(m,[[-12,-27.9],[12,-27.9],[15.4,-12],[15.4,20],[9,33],[-9,33],[-15.4,20],[-15.4,-12]],-13,1,rock,0xc9c0ae);
  if(detail)range(m,[-15.2,-12],[-15.2,20],.6,1,2.1,0,rock,rock),range(m,[15.2,20],[15.2,-12],.6,1,2.1,0,rock,rock);
  // Nave with side chapels, transept and apse.
  banded(m,0,3.4,17,26.8,.9,12.4);
  banded(m,0,3.4,11,26.8,12.4,16.4);
  ridged(m,0,3.4,27,11.6,16.4,3.2,'z',lead,{end:white});
  for(const s of sides) {
    const p=wall(s*8.5,3.4,s,0),q=wall(s*5.5,3.4,s,0);
    windows(m,p,{w:26,n:4,rows:[[5.4,4.4]],size:.34,trim,shape:'round'});
    windows(m,q,{w:26,n:6,rows:[[13.2,2.2]],size:.3,trim,shape:'round'});
    if(detail)for(let i=0;i<=4;i++)panel(m,p,(i-2)*6.5,1,1.1,11.6,.35,white);
    box(s*7.2,12.4,3.4,3.4,.7,27,trim);
  }
  banded(m,0,-15.6,17.4,12,.9,16.8);
  box(0,16.8,-15.6,18,.7,12.6,trim);
  for(const s of sides){const p=wall(s*8.7,-15.6,s,0);windows(m,p,{w:9,n:3,rows:[[7,5.4]],size:.36,trim,shape:'round'});}
  ridged(m,0,-15.6,17.4,9.4,17.4,3.1,'x',lead,{end:white});
  lathe(m,0,-21.4,[[.9,5.2],[13.4,5.2,white],[14,5.6,trim],[14.6,5.4,trim],[17,.6,lead]],detail?14:8);
  around(0,-21.4,5.06,detail?14:8,(p,i,a)=>{if(Math.cos(a)<-.2)windows(m,p,{w:2.2,n:1,rows:[[6,4.4]],size:.5,trim,shape:'round'});});
  // Dome on its tall octagonal drum.
  box(0,17.5,-16.6,11.2,1.6,11.2,white);
  drum(m,0,-16.6,5,19.1,27,detail?16:8);
  around(0,-16.6,4.94,8,(p,i)=>{if(detail)m.arch(...p(0,20.8,.12),angle(p),1.7,5,pane(m,p,i,21),trim);else if(i%2)panel(m,p,0,20.8,1.9,4.6,.2,dark);});
  lathe(m,0,-16.6,[[27,5.3],[27.7,5.4,trim],[28,4.9,trim]],detail?16:8);
  shell(m,0,-16.6,28,4.8,6.6,dome,{n:detail?16:8,rows:detail?5:3,rib:trim,ribs:2,top:.86});
  lathe(m,0,-16.6,[[34.5,1.2],[37,1.1,white],[37.3,1.4,trim],[39,.2,dome],[39.2,.1,gold]],8);
  beam([0,39,-16.6],[0,42,-16.6],.12,gold);beam([-.8,41,-16.6],[.8,41,-16.6],.12,gold);
  // Bell tower, 41 m to its terrace.
  const z=21.6,w=9;
  banded(m,0,z,w,w,-4,30);
  box(0,16.6,z,w+.8,.8,w+.8,trim);box(0,29.6,z,w+1,.9,w+1,trim);
  banded(m,0,z,w-.9,w-.9,30.5,39.4);
  box(0,39.4,z,w+.7,1,w+.7,trim);
  for(const [p] of walls(0,z,w,w)) {
    if(detail) {
      m.arch(...p(0,18.6,.1),angle(p),2.8,4.4,dark,trim);
      for(const u of [-2.4,0,2.4])m.arch(...p(u,24.6,.1),angle(p),1.3,3.8,dark,trim);
      for(const u of [-1.8,1.8])m.arch(...p(u,31.4,-.35),angle(p),2.4,6.6,dark,trim);
      for(let i=0;i<7;i++)panel(m,p,(i-3)*1.35,40.4,.8,1,.25,trim);
    } else {panel(m,p,0,18.4,5,9,.1,dark);panel(m,p,0,31.4,5.6,6,-.3,dark);}
  }
  for(const a of sides)for(const b of sides) {
    box(a*4,40.2,z+b*4,1.4,3,1.4,white);
    if(detail)figure(m,a*4,43.2,z+b*4,2.6,trim);
  }
  // Great west door with its flight of stairs.
  const d=wall(0,z+w/2,0,1);
  if(detail){m.arch(...d(0,1,.1),angle(d),4,8,pane(m,d,0,1),trim);for(let i=0;i<5;i++)box(0,-4,z+w/2+1+i*1.1,7,4.8-i*.9,1.2,trim);}
  else panel(m,d,0,1,3.6,7,.1,dark);
  // Round pedestal, 12.5 m, and the statue of Mary and the Child, 11.2 m.
  lathe(m,0,z,[[40.4,3.5],[43,3.4,white],[43.3,3.7,trim],[43.5,2.5,trim],[50.4,2.3,white],[51,2.8,trim],[53.5,2,white]],detail?16:8);
  if(detail)around(0,z,2.42,8,p=>m.arch(...p(0,44.4,.06),angle(p),1,4.6,dark,trim));
  lathe(m,0,z,[[53.5,1.7],[57,1.35,gold],[60,1.55,gold],[62,1.25,gold],[62.6,.5,gold],[63.2,.62,gold],[64.1,.55,gold],[64.7,.25,gold]],detail?12:6);
  beam([.9,61,z+.5],[1.1,59,z+1.9],.42,gold);
  m.tower(.5,59.2,z+1.7,.55,1.8,.4,gold,6);m.tower(.5,61,z+1.7,.38,.7,.25,gold,6);
}

// The twin towers and the great porch are at -Z, the apse at +Z.
export function laMajor(m) {
  const {box,face,beam,detail}=m, gold=gilt(m), dome=0xb9b7ab, stone=0xcfc6b3;
  wash(m,[dark,lead],.8,0xffe2b6,.003);
  const cupola=(x,z,r,y,mid,top,n=detail?18:6)=>{
    // Drum with windows, dome in a scale pattern, lantern and cross.
    drum(m,x,z,r,y,mid,n);
    around(x,z,r*Math.cos(Math.PI/n),r>8?12:8,(p,i)=>{if(detail)m.arch(...p(0,y+(mid-y)*.18,.18),angle(p),r*(r>8?.24:.3),(mid-y)*.66,pane(m,p,i,y),r>8?trim:undefined);else if(r>8&&i%4===0)panel(m,p,0,y+(mid-y)*.2,r*.34,(mid-y)*.6,.3,dark);});
    lathe(m,x,z,[[mid,r*1.05],[mid+.8,r*1.07,trim],[mid+1,r*.98,trim]],n);
    const h=(top-mid)*.68;
    shell(m,x,z,mid+1,r*.97,h,dome,{n,rows:detail?5:2,rib:r>8?trim:0,ribs:3,top:.88});
    const t=mid+1+h;
    lathe(m,x,z,[[t-.2,r*.19],[t+(top-t)*.4,r*.17,white],[t+(top-t)*.44,r*.22,trim],[t+(top-t)*.62,.2,dome],[t+(top-t)*.66,.1,gold]],8);
    beam([x,t+(top-t)*.6,z],[x,top,z],.13,gold);beam([x-r*.09,top-(top-t)*.14,z],[x+r*.09,top-(top-t)*.14,z],.12,gold);
  };
  // Nave between its aisles.
  banded(m,0,-33.8,29.6,39.6,-4,24);
  box(0,23.6,-33.8,30.4,.9,40.2,trim);
  banded(m,0,-33.8,22.4,39.6,24.4,33);
  ridged(m,0,-33.8,40,23,33,6.6,'z',lead,{end:white});
  for(const s of sides) {
    const p=wall(s*14.8,-33.8,s,0),q=wall(s*11.2,-33.8,s,0);
    for(let i=0;i<3;i++) {
      const u=(i-1)*13.2;
      if(detail){m.arch(...p(u,3,.15),angle(p),7,17,stone,trim);for(const k of [-1.5,1.5])m.arch(...p(u+k,6,.25),angle(p),2.2,8,pane(m,p,u+k,6),trim);m.arch(...p(u,15,.25),angle(p),2.4,3.4,pane(m,p,u,15),trim);}
      else panel(m,p,u,6,5,11,.2,pane(m,p,u,6));
      windows(m,q,{x:u,w:9,n:3,rows:[[26,4.4]],size:.44,shape:'round'});
    }
    if(detail)for(let i=0;i<4;i++){const u=(i-1.5)*13.2,o=p(u,0,.5);box(o[0],-4,o[2],1.6,30,1.8,white);spire(m,o[0],o[2],26,1,2.6,trim,4,trim);}
  }
  // Crossing, transept arms and choir.
  banded(m,0,10.6,22.6,38,-4,33);
  box(0,33,10.6,23.2,.8,38.6,trim);
  for(const s of sides) {
    banded(m,s*19.7,0,17,17,-4,30);box(s*19.7,30,0,17.6,.8,17.6,trim);
    cupola(s*19.7,0,6.6,30.8,37,50);
    for(const [p,l] of walls(s*19.7,0,17,17).filter((_,i)=>s>0?i!==3:i!==1)) {
      if(detail){m.arch(...p(0,5,.15),angle(p),9,18,stone,trim);for(const u of [-2.6,0,2.6])m.arch(...p(u,8,.25),angle(p),1.7,9,pane(m,p,u,8),trim);m.arch(...p(0,18.4,.25),angle(p),2.6,3.4,pane(m,p,0,18),trim);}
      else panel(m,p,0,8,l*.4,12,.2,pane(m,p,0,8));
    }
    // Vestries beside the choir with their round corner turrets.
    banded(m,s*18.6,19.6,14.6,22.4,-4,19);box(s*18.6,19,19.6,15,.7,22.8,trim);
    windows(m,wall(s*25.9,19.6,s,0),{w:21,n:5,rows:[[3,5],[11,5]],size:.36,trim,shape:'round'});
    lathe(m,s*19.2,31.3,[[-4,3.9],[17.6,3.9,white],[18.2,4.3,trim],[21.4,.3,lead]],detail?12:7);
    // Stair turrets around the crossing.
    for(const z of detail?[-10.9,11,23.4]:[-10.9]) {
      box(s*11.5,-4,z,4.6,38,4.6,white);box(s*11.5,34,z,5.2,.7,5.2,trim);
      lathe(m,s*11.5,z,[[34.7,2.2],[36.6,1.7,dome],[38,.3,dome]],8);
    }
  }
  cupola(0,0,10.7,33.8,46,70,detail?30:9);
  cupola(0,19.2,6.6,33.8,39,50);
  // Apse, its ambulatory and the ring of chapels.
  lathe(m,0,29.6,[[-4,11],[30,11,white],[30.7,11.5,trim],[31.4,11.2,trim],[35,.5,lead]],detail?20:8);
  lathe(m,0,33,[[-4,14.4],[17.4,14.4,white],[18.2,15,trim],[18.8,14.6,trim],[21,10.6,lead]],detail?22:9);
  around(0,29.6,10.95,detail?20:8,(p,i,a)=>{if(Math.cos(a)>0)windows(m,p,{w:3,n:1,rows:[[22.6,5]],size:.55,trim,shape:'round'});});
  for(const [x,z] of [[13,42],[8,48.5],[-8,48.5],[-13,42],[14.6,34],[-14.6,34]].slice(0,detail?6:4)) {
    lathe(m,x,z,[[-4,4.1],[11,4.1,white],[11.6,4.5,trim],[14.4,.3,lead]],detail?9:5);
    if(detail)around(x,z,3.9,9,(p,i,a)=>{if(Math.sin(a)*x+Math.cos(a)*(z-33)>9)m.arch(...p(0,3.4,.1),angle(p),1.4,5,pane(m,p,i,3));});
  }
  lathe(m,0,59.8,[[-4,6.3],[15,6.3,white],[15.8,6.8,trim],[17,5,lead],[17.2,4,trim],[19,4,white],[22,.4,dome]],detail?14:8);
  box(0,-4,51.6,7.4,15,7,white);
  if(detail)around(0,59.8,6.2,14,(p,i,a)=>{if(Math.cos(a)>-.5)m.arch(...p(0,4,.1),angle(p),1.5,7,pane(m,p,i,4),trim);});
  // West front: twin towers joined by the monumental porch.
  for(const s of sides) {
    const x=s*10.9,z=-66.4;
    banded(m,x,z,10,10,-4,36);
    for(const y of [17,27.4,35.6])box(x,y,z,10.7,.8,10.7,trim);
    walls(x,z,10,10).forEach(([p],i)=>{
      if(detail) {
        m.arch(...p(0,19.4,.12),angle(p),3,6,dark,trim);
        for(const u of [-2,2])m.arch(...p(u,29,.12),angle(p),1.8,5,dark,trim);
        if(i===2)m.arch(...p(0,2,.12),angle(p),3.4,9,stone,trim);
      } else panel(m,p,0,19,4,14,.12,dark);
    });
    // Round belfry and stone cap, 60 m to the cross.
    drum(m,x,z,4.3,36.4,46,detail?16:8);
    around(x,z,4.24,8,(p,i)=>{if(detail)m.arch(...p(0,38,.12),angle(p),1.9,6,dark,trim);else if(i%2)panel(m,p,0,38,2,5.4,.2,dark);});
    lathe(m,x,z,[[46,4.7],[46.8,4.8,trim],[47,4.2,trim]],detail?16:8);
    shell(m,x,z,47,4.1,7,dome,{n:detail?16:8,rows:detail?5:2,rib:trim,ribs:4,top:.9});
    lathe(m,x,z,[[53.8,.8],[56.4,.7,white],[57.4,.2,dome]],8);beam([x,57,z],[x,60,z],.12,gold);beam([x-.7,59,z],[x+.7,59,z],.12,gold);
    banded(m,s*11,-57.4,8,8.2,-4,34);
    box(s*16,-4,-57.4,5,17,8,white);lathe(m,s*16,-57.4,[[13,3],[15.4,.3,dome]],8);
  }
  const z0=-70.6,z1=-61.4,r=4.8,spring=20,n=detail?12:5,at=(i,o=0)=>[(r+o)*Math.cos(Math.PI*i/n),spring+(r+o)*Math.sin(Math.PI*i/n)];
  const p=wall(0,z0,0,-1);
  for(let i=0;i<n;i++) {
    const [a,b]=at(i),[c,d]=at(i+1);
    face(white,p(a,b),p(a,30.4),p(c,30.4),p(c,d));
    face(i%2?green:white,[a,b,z1],[c,d,z1],[c,d,z0],[a,b,z0]);
    if(detail){const [e,g]=at(i,.9),[h,l]=at(i+1,.9);face(i%2?green:trim,p(a,b,.15),p(e,g,.15),p(h,l,.15),p(c,d,.15));}
  }
  for(const s of sides)box(s*5.4,-4,(z0+z1)/2+.2,1.2,34.4,z1-z0+.4,white);
  box(0,30.4,(z0+z1)/2,12.4,1,z1-z0+.8,trim);
  box(0,31.4,(z0+z1)/2,11.6,3,z1-z0-.6,white);
  if(detail)for(let i=-3;i<=3;i++){const o=p(i*1.6,31.6,.5);figure(m,o[0],o[1],o[2],2.8,trim);}
  const q=wall(0,z1,0,-1);
  panel(m,q,0,-3,9.8,33,.05,stone);
  if(detail){m.arch(...q(0,1,.2),angle(q),4.4,9,dark,trim);for(const u of [-2.6,0,2.6])m.arch(...q(u,13.4,.2),angle(q),1.5,5,pane(m,q,u,13),trim);}else panel(m,q,0,1,4.4,8,.3,dark);
  for(let i=0;i<(detail?6:2);i++)box(0,-4,-72-i*(detail?1.2:3),26-i*(detail?1:2.4),5-i*(detail?.75:1.8),detail?1.3:3.2,stone);
}

// The gate looks east to the city, towards -Z. The keep is the tall tower.
export function chateauIf(m) {
  const {box,detail}=m, stone=0xc3b594, pale=0xd6caac, floor=0xb4a789;
  wash(m,[dark],.6,0xffdca8,.004);
  const h=13.4;
  // Four ranges around the small court.
  for(const [x,z,w,d] of [[-7.5,-1.5,11,32],[11.2,-1.5,10.8,32],[1.9,9.6,8,9.8],[1.9,-11.6,8,11.8]])box(x,-9,z,w,h+9,d,stone);
  box(1.9,-9,-.7,7.9,9.2,10.6,floor);
  // Rounded parapet with wide gaps for the guns.
  const c=[[-13,-17.5],[-13,14.5],[16.6,14.5],[16.6,-17.5]];
  for(let i=0;i<4;i++) {
    const a=c[i],b=c[(i+1)%4],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=detail?5:1,g=n>1?1.4:0,s=(l-g*(n-1))/n,at=t=>[a[0]+(b[0]-a[0])*t/l,a[1]+(b[1]-a[1])*t/l];
    for(let j=0;j<n;j++)range(m,at(j*(s+g)),at(j*(s+g)+s),1.6,h,h+1.7,.5,pale,pale);
    const p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,-(b[1]-a[1])/l,(b[0]-a[0])/l);
    windows(m,p,{w:l-10,n:4,rows:detail?[[3.4,1.5],[8.4,1.6]]:[[8,2]],size:.2,trim:pale});
    if(detail)panel(m,p,0,h-1.2,l,.5,.25,pale);
  }
  const tower=(x,z,r,top)=>{
    const n=detail?24:10;
    lathe(m,x,z,[[-9,r*1.08],[1,r,stone],[top-1.4,r,stone],[top-1,r*1.03,pale],[top+.4,r*1.03,pale],[top+1.3,r*.93,pale],[top+1.3,r*.84,pale],[top+.1,r*.84,pale]],n);
    if(!detail)return;
    around(x,z,r*Math.cos(Math.PI/12),12,(p,i,a)=>{
      if(Math.sin(a)*(x-1.8)+Math.cos(a)*(z+1.5)<2)return;
      if(i%2)panel(m,p,0,top*.32,1,1.1,.08,dark);else panel(m,p,0,top*.68,1.5,1.2,.08,dark);
      if(i%2)panel(m,p,0,top-.4,1.4,1,.4,dark);
    });
  };
  tower(-14.1,16.6,7.9,20.7);tower(-14.6,-19.3,5.2,15.8);tower(16.5,-18.7,5.6,15.8);
  // Watch house and beacon on the keep.
  box(-14.1,20.8,16.6,4,3.4,4,stone,3.6,3.6);
  // Gate in the middle of the east front, with its box machicolation.
  const g=wall(1.8,-17.5,0,-1);
  if(detail) {
    m.arch(...g(0,.2,.1),angle(g),2.6,4.2,dark,pale);
    box(1.8,8.6,-18.2,3.4,3.2,1.5,pale);for(const s of sides)box(1.8+s*1.3,7.4,-17.9,.5,1.3,.9,pale);
    box(1.8,-.6,-21.6,2.4,.6,8,pale);
  } else panel(m,g,0,.2,2.6,4,.1,dark);
  // Arcaded gallery and well in the court.
  if(detail)for(const [x,z,nx,nz,l] of [[-1.98,-.7,1,0,10],[5.78,-.7,-1,0,10],[1.9,4.68,0,-1,7],[1.9,-5.68,0,1,7]]) {
    const p=wall(x,z,nx,nz);
    for(let i=0;i<3;i++)for(const y of [.4,5])m.arch(...p((i-1)*l/3,y,.06),angle(p),1.7,3.2,dark,pale);
  }
}

// The pitch runs along Z. The white roof hangs in waves over four stands.
export function velodrome(m) {
  const {box,face,beam,detail,night}=m, sheet=night?0xb8c8dc:0xe3e6e6, rib=0xb8bec2, concrete=0xb5b3ad, seat=0x2f86c1, pale=0xdfe4e8, grass=0x4c8a3c;
  wash(m,[dark],1,0xc4dcff,.0004);
  const n=detail?96:36,at=(i,f)=>f(i*tau/n);
  // Rounded rectangle: half width a, half length b, exponent k.
  const edge=(a,b,k)=>t=>{const s=Math.sin(t),c=Math.cos(t),r=(Math.abs(s/a)**k+Math.abs(c/b)**k)**(-1/k);return [r*s,r*c];};
  const inner=edge(41,65,4),outer=edge(125,129,2.1),field=edge(39,59,9);
  // High over the middle of each stand, low where they meet.
  const wave=t=>{const [x,z]=inner(t),u=Math.abs(x)/41,v=Math.abs(z)/65,q=Math.min(u,v)/Math.max(u,v);return .5+.5*Math.cos(Math.PI*Math.min(1,q*1.05));};
  const point=(t,k)=>{
    const [a,b]=inner(t),[c,d]=outer(t),w=wave(t),rise=[[0,40+12*w],[.25,41.5+16*w],[.5,40.5+19.5*w],[.72,34.5+20.5*w],[.88,24+22*w],[1,9+19*w]];
    let i=1;while(i<rise.length-1&&k>rise[i][0])i++;
    const [k0,y0]=rise[i-1],[k1,y1]=rise[i],y=y0+(y1-y0)*(k-k0)/(k1-k0),o=1-.045*(1-w)*k;
    return [(a+(c-a)*k)*o,y,(b+(d-b)*k)*o];
  };
  // Height of the roof where the line at angle t reaches the plan edge f.
  const heights=new Map();
  const under=(t,f)=>{
    if(!heights.has(f))heights.set(f,new Map());
    const seen=heights.get(f);
    if(!seen.has(t)) {
      const r=Math.hypot(...f(t));
      let k=0,p=point(t,0);while(k<1&&Math.hypot(p[0],p[2])<r)p=point(t,k+=.02);
      seen.set(t,p[1]);
    }
    return seen.get(t);
  };
  const rows=[0,.25,.5,.72,.88,1];
  for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++) {
    const p=(q,k)=>at(q,t=>point(t,k));
    face(sheet,p(i,rows[j]),p(i+1,rows[j]),p(i+1,rows[j-1]),p(i,rows[j-1]));
    if(detail&&i%2===0)beam(p(i,rows[j-1]),p(i,rows[j]),.32,rib);
    if(j===1)beam(p(i,0),p(i+1,0),detail?.7:1,night?glow(0xd8e8ff):rib);
    if(j===rows.length-1)beam(p(i,1),p(i+1,1),.5,rib);
  }
  // Two tiers of seats, the wall behind them and the pitch.
  const level=(f,g,y0,y1,colour)=>{for(let i=0;i<n;i++) {
    const [a,b]=at(i,f),[c,d]=at(i+1,f),[u,v]=at(i,g),[w,e]=at(i+1,g);
    const y=(v,q)=>typeof v==='function'?at(q,v):v;
    face(typeof colour==='function'?colour(i):colour,[u,y(y1,i),v],[w,y(y1,i+1),e],[c,y(y0,i+1),d],[a,y(y0,i),b]);
  }};
  const mix=i=>i%8<5?seat:pale,mid=edge(66,86,3),high=edge(94,106,2.4),skin=edge(108,117,2.2),rim=t=>Math.min(34,under(t,high)-3);
  level(t=>field(t),mid,1.4,13,mix);
  level(mid,t=>mid(t).map(v=>v*1.01),13,17,concrete);
  level(t=>mid(t).map(v=>v*1.01),high,17,rim,mix);
  level(high,t=>high(t).map(v=>v*1.01),rim,t=>rim(t)+2,concrete);
  for(let i=0;i<n;i++) {
    const [a,b]=at(i,skin),[c,d]=at(i+1,skin),y=k=>Math.min(28,at(k,t=>under(t,skin))-1.5),l=Math.hypot(c-a,d-b);
    face(concrete,[a,-5,b],[c,-5,d],[c,y(i+1),d],[a,y(i),b]);
    if(i%2)continue;
    const p=wall((a+c)/2,(b+d)/2,(b-d)/l,(c-a)/l);
    for(const v of detail?[4,10,16]:[8])if(v+5<Math.min(y(i),y(i+1)))panel(m,p,0,v,l*.8,detail?3.4:8,.2,pane(m,p,i,v,0x59646c));
  }
  const pitch=[];for(let i=0;i<n;i++)pitch.push(at(i,field));
  prism(m,pitch,-4,1,concrete,0x77926a);
  box(0,1,0,68,.06,105,grass);
  if(!detail)return;
  for(let i=0;i<6;i++)box(0,1.07,-43.75+i*17.5,68,.02,8.75,0x5a9a48);
  for(const [x,z,w,d] of [[0,0,68,.3],[0,52.5,68,.3],[0,-52.5,68,.3],[34,0,.3,105],[-34,0,.3,105]])box(x,1.1,z,w,.02,d,0xf0f2f0);
}

// A grand hotel: rows of balconied windows below a mansard roof.
function hotel(m,outline,{top,ridge,wallColour,trimColour,roof,rows,balcony,bay=3.6,deep=2.6}) {
  const area=outline.reduce((s,[x,z],i)=>{const [u,v]=outline[(i+1)%outline.length];return s+x*v-u*z;},0),plan=area>0?outline.toReversed():outline;
  prism(m,plan,-5,top,wallColour,roof);
  const inner=inset(plan,deep),up=(q,y)=>q.map(([x,z])=>[x,y,z]);
  m.skin(up(plan,top),up(inner,ridge),roof,false);
  prism(m,inner,ridge-.4,ridge,roof,0xa9a59c);
  plan.forEach(([x,z],i)=>{
    const [u,v]=plan[(i+1)%plan.length],w=Math.hypot(u-x,v-z);
    if(w<2.4)return;
    const p=wall((x+u)/2,(z+v)/2,(z-v)/w,(u-x)/w),n=Math.max(1,Math.round((w-.6)/bay)),pitch=(w-.6)/n;
    panel(m,p,0,top-1,w,1.1,.4,trimColour);
    windows(m,p,{w:w-.6,n,rows:m.detail?rows:[[rows[0][0],rows.at(-1)[0]+rows.at(-1)[1]-rows[0][0]]],size:m.detail?.4:.34,trim:trimColour,d:.12,lip:.22});
    if(!m.detail)return;
    panel(m,p,0,rows[1][0]-1,w,.5,.3,trimColour);
    for(const y of balcony) {
      const l=p(-w/2+.4,y,.95),r=p(w/2-.4,y,.95);
      m.face(trimColour,p(-w/2+.4,y,.1),l,r,p(w/2-.4,y,.1));
      m.beam(p(-w/2+.4,y+1,.9),p(w/2-.4,y+1,.9),.07,0x3b4442);
      m.face(trimColour,p(-w/2+.4,y-.3,.95),p(w/2-.4,y-.3,.95),r,l);
    }
    // Dormers in the mansard.
    if(w>6)for(let j=0;j<n;j+=2) {
      const s=(j+.5)*pitch-(w-.6)/2,h=ridge-top;
      const o=p(s,top+.5,-deep*.45);
      const a=angle(p),c=Math.cos(a),e=Math.sin(a),corner=(q,d,y)=>[o[0]+c*q+e*d,y,o[2]-e*q+c*d];
      m.skin([[-.9,.8],[.9,.8],[.9,-1.6],[-.9,-1.6]].map(([q,d])=>corner(q,d,top+.4)),[[-.9,.8],[.9,.8],[.9,-1.6],[-.9,-1.6]].map(([q,d])=>corner(q,d,top+h*.72)),trimColour);
      panel(m,p,s,top+.9,1.1,h*.45,-deep*.45+.86,pane(m,p,s,top));
    }
  });
}

// The Promenade des Anglais is at -Z, the pink dome at the eastern corner.
export function negresco(m) {
  const {box,beam,detail}=m, ivory=0xece6da, edge=0xf7f3ea, slate=0x7e888c, pink=0xd98f8c, gold=gilt(m);
  wash(m,[dark,slate],.95,0xffe6c4,.003);
  hotel(m,[[-29,-21.8],[-26.4,-21.4],[-27.4,-25.8],[-25.5,-30.4],[-22.4,-32.8],[-19.4,-33.4],[-16,-32.3],[-12.9,-31.5],[-12.9,-33.4],[33.9,-33.5],[37.8,-31.4],[39.8,-27.7],[40.2,-24.4],[25.3,25.2],[26.8,29.2],[25.2,33.2],[21.4,35.2],[16.1,30.9],[-36,31.9],[-41.4,29.9],[-42.9,24.5]],
    {top:20.6,ridge:26,wallColour:ivory,trimColour:edge,roof:slate,rows:[[.6,3.6],[5.4,2.8],[9.4,2.6],[13.2,2.5],[16.9,2.3]],balcony:[5.2,9.2,13]});
  // Oval glass roof of the Salon Royal in the court.
  box(-.6,26,-2.2,29,.05,23,0x4a4c4e);
  oval(m,-.6,-2.2,12.2,9.4,[[26.05,1],[27.4,.98,edge],[29.6,.72,m.night?glow(0xd8c690):0x8fa6a8],[31,.3,m.night?glow(0xd8c690):0x9db3b4],[31.3,.02,edge]],detail?20:10);
  // Middle of the front with its curved gable and flags.
  box(7.6,-4,-33.2,13.6,26,3,ivory);
  const p=wall(7.6,-34.7,0,-1);
  windows(m,p,{w:12.6,n:3,rows:detail?[[.6,3.6],[5.4,2.8],[9.4,2.6],[13.2,2.5],[16.9,2.3]]:[[1,18]],size:.42,trim:edge});
  box(7.6,21.4,-33.2,14.2,.8,3.6,edge);
  if(detail) {
    for(const y of [5.2,9.2,13]){box(7.6,y-.3,-35.2,12.8,.3,1.1,edge);beam([1.3,y+1,-35.7],[13.9,y+1,-35.7],.07,0x3b4442);}
    m.arch(...p(0,22.2,-.1),angle(p),8,6.4,ivory,edge);
    for(const s of sides){const q=p(s*2,17,.4);figure(m,q[0],22.2,q[2]-.2,2.6,edge);}
    // Canopy over the entrance.
    box(7.6,3.8,-37,7,.3,4.4,0x4d6c86);for(const s of sides)beam([7.6+s*3.2,-4,-39],[7.6+s*3.2,3.8,-39],.09,gold);
  } else box(7.6,22.2,-33.4,7.6,3.6,2.4,edge,3,2);
  for(const x of [-6,2,13.4,21])beam([x,26,-31],[x,32,-31],.07,edge);
  // Corner rotunda and its rose-coloured dome.
  const [x,z]=[-19.8,-26.2],n=detail?24:12;
  lathe(m,x,z,[[19,6.9],[22.4,6.7,ivory],[23,7.2,edge],[23.5,6.7,edge]],n);
  around(x,z,6.62,8,(q,i)=>{if(detail)m.arch(...q(0,19.6,.1),angle(q),1.7,2.6,pane(m,q,i,20),edge);});
  lathe(m,x,z,[[23.5,6.5],[25.6,6.45,pink],[27.4,5.9,pink],[29,4.9,pink],[30.4,3.4,pink],[31.2,1.8,pink],[31.6,1.5,edge],[33.4,1.3,edge],[33.8,1.7,edge],[35,.3,pink],[36.4,.06,gold]],n);
  if(detail)around(x,z,6.3,8,(q,i,a)=>{
    const rib=[[23.6,6.55],[25.6,6.5],[27.4,5.95],[29,4.95],[30.4,3.45],[31.2,1.85]].map(([y,r])=>[x+r*Math.sin(a),y,z+r*Math.cos(a)]);
    for(let j=1;j<rib.length;j++)beam(rib[j-1],rib[j],.13,edge);
    const b=a+Math.PI/8,o=wall(x+6.3*Math.sin(b),z+6.3*Math.cos(b),Math.sin(b),Math.cos(b));
    panel(m,o,0,24.4,1.1,1.4,.2,dark);
  });
  // The smaller rotunda at the western corner.
  lathe(m,34.6,-28.6,[[20,4.6],[22,4.4,ivory],[22.5,4.8,edge],[26,3.2,slate],[27.6,1.2,slate],[29.6,.08,gold]],detail?14:8);
}

// The Croisette is at -Z. A dark dome stands at each end of the front.
export function carltonCannes(m) {
  const {box,beam,detail}=m, ivory=0xece7dc, edge=0xf8f5ed, slate=0x6d757b, night=m.night;
  wash(m,[dark,slate],.95,0xffe8ca,.003);
  hotel(m,[[45.1,-54.4],[45.2,48.7],[27.6,47.8],[27.5,-37.9],[-22.4,-38.6],[1.3,52.8],[-15.9,57.9],[-43.7,-50.7],[-45.1,-55.4],[-38.5,-57.9],[42.9,-55.2]],
    {top:24.4,ridge:29,wallColour:ivory,trimColour:edge,roof:slate,rows:[[.6,3.8],[5.6,2.8],[9.4,2.6],[13.2,2.6],[17,2.5],[20.6,2.2]],balcony:[5.4,9.2,13,16.8]});
  // New garden wings of 2023, one behind each side.
  hotel(m,[[45.2,48.9],[45.3,56.3],[42.6,61.8],[25.1,73.3],[1.5,85.1],[-9.8,81.3],[-15.8,58.1],[1.4,53],[3.6,59.8],[7.2,61.5],[26.5,51.6],[27.6,48]],
    {top:22.4,ridge:25.6,wallColour:ivory,trimColour:edge,roof:slate,rows:[[.6,3.8],[5.6,2.8],[9.4,2.6],[13.2,2.6],[17,2.5]],balcony:[5.4,9.2,13]});
  // Projecting middle of the front with columns and the name of the house.
  const at=u=>-57.9+(u+38.5)*2.7/81.4,mid=2;
  box(mid,-4,at(mid)+1,26,29.4,4.4,ivory);box(mid,25.4,at(mid)+1,27,1,5.2,edge);
  const p=wall(mid,at(mid)-1.2,0,-1);
  windows(m,p,{w:24.6,n:7,rows:detail?[[.6,3.8],[5.6,2.8],[9.4,2.6],[13.2,2.6],[17,2.5],[20.6,2.2]]:[[1,20]],size:.42,trim:edge});
  if(detail) {
    for(const y of [5.4,9.2,13,16.8]){box(mid,y-.3,at(mid)-1.8,25,.3,1.2,edge);beam([mid-12.4,y+1,at(mid)-2.3],[mid+12.4,y+1,at(mid)-2.3],.07,0x3b4442);}
    for(let i=0;i<=7;i++)panel(m,p,(i-3.5)*3.5,5,.6,19.6,.35,edge);
    m.arch(...p(0,26.4,-.3),angle(p),11,5.4,ivory,edge);
    for(let i=0;i<7;i++)panel(m,p,(i-3)*1.3,28,.8,1.2,-.1,night?glow(0xfff0cf):0x8b7b50);
  } else box(mid,26.4,at(mid)+1,11,4.6,2,edge,5,1.6);
  // Low restaurant terrace towards the sea.
  box(mid,-4,-62.6,60,4.6,8,edge);if(detail){for(let i=0;i<14;i++)box(mid+(i-6.5)*4.2,.6,-65.8,.3,2.6,.3,edge);box(mid,3.2,-62.8,60,.25,7,0xe9e4d6);}
  // Corner domes.
  const n=detail?24:12;
  for(const [x,z] of [[-39,-52.2],[39.6,-49.6]]) {
    lathe(m,x,z,[[-4,6.7],[24.2,6.6,ivory],[24.8,7.2,edge],[25.6,7,edge],[25.6,6.1,edge],[28.4,6,ivory],[28.9,6.5,edge],[29.3,6,edge]],n);
    for(const [y,h] of detail?[[.6,3.8],[5.6,2.8],[9.4,2.6],[13.2,2.6],[17,2.5],[20.6,2.2]]:[[1,20]])
      around(x,z,6.55,12,(q,i,a)=>{if(-Math.cos(a)*2+Math.sin(a)*Math.sign(x)>.4)panel(m,q,0,y,1.5,h,.14,pane(m,q,i,y));});
    if(detail)around(x,z,5.95,12,(q,i)=>m.arch(...q(0,25.9,.1),angle(q),1.3,2.1,pane(m,q,i,26),edge));
    lathe(m,x,z,[[29.3,5.9],[31,5.95,slate],[33,5.3,slate],[34.8,3.9,slate],[36,2.2,slate],[36.6,1,slate],[37,1.1,edge],[38.4,.7,edge],[39,.2,slate],[41,.05,edge]],n);
    if(detail)around(x,z,5.9,8,(q,i,a)=>{const rib=[[29.4,6],[31,6.05],[33,5.4],[34.8,4],[36,2.3],[36.6,1.05]].map(([y,r])=>[x+r*Math.sin(a),y,z+r*Math.cos(a)]);for(let j=1;j<rib.length;j++)beam(rib[j-1],rib[j],.12,edge);});
  }
}
