// The Sagrada Família as it stands at the end of 2026. -Z is the apse, +X the
// Nativity front, -X the Passion front. The origin is the axis of the tower
// of Jesus Christ. Fourteen of the eighteen towers exist: the four over the
// Glory front at +Z are still missing. Heights count from the street.
// https://sagradafamilia.org and https://www.vaticannews.va/en/church/news/2026-02/basilica-sagrada-familia-cross-completed-tower-of-jesus-christ.html
import { angle, gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const old=0xb39a7a, worn=0x94795c, sand=0xc3ae8c, pale=0xd3c4a8, buff=0xb49d7b, grey=0xaaa297;
const dark=0x3a332d, pane=0x4d5a66, white=0xf1efe8, gold=0xd9a83c, scarlet=0xb8472f, leaf=0x4d7a4c;
const crossGlass=0xf4f7f8, plinth=0xa99a84;

// Radius at height y of a turned outline [[y,r,colour], ...].
function radius(sections,y) {
  for(let i=1;i<sections.length;i++) {
    const [a,p]=sections[i-1],[b,q]=sections[i];
    if(y<=b)return b===a?q:p+(q-p)*(y-a)/(b-a);
  }
  return sections.at(-1)[1];
}

// An opening which follows the slope of a turned wall of n sides.
function slot(m,x,z,sections,n,side,y,h,w,col,out=.07) {
  const a=(side+.5)*tau/n,s=Math.sin(a),c=Math.cos(a),k=Math.cos(Math.PI/n);
  const at=(u,y)=>{const r=radius(sections,y)*k+out;return [x+s*r+c*u,y,z+c*r-s*u];};
  m.face(col,at(-w/2,y),at(w/2,y),at(w*.4,y+h),at(-w*.4,y+h));
}

function centralTower(m) {
  const {detail,night,beam,box}=m,n=12;
  const shell=[[52,11.6],[84,10.9,sand],[85.2,11.3,pale],[98,10.2,sand],[110,9.2,sand],[122,8,sand],
    [133,6.7,sand],[142.5,5.5,pale],[143.3,5.9,white],[149,4.1,white],[153.6,3.2,pale],[155.8,1.7,white]];
  const outline=detail?shell:[[52,11.6],[85,11,sand],[110,9.2,sand],[133,6.7,sand],[142.5,5.6,sand],[149,4.1,white],[155.8,1.7,white]];
  lathe(m,0,0,outline,detail?n:8);
  if(detail)for(let i=0;i<n;i++) {
    // Triangular lights in twelve rings of stone panels, between ribs.
    for(let j=0;j<6;j++) {
      const y=87+j*9.2;
      slot(m,0,0,shell,n,i,y,5.6-j*.28,2.7-j*.24,(i+j)%3&&night?glow(0xd9b26a):pane);
    }
    slot(m,0,0,shell,n,i,143.9,3.6,1.1,i%2?gold:pane);
    const a=i*tau/n,at=y=>{const r=radius(shell,y)+.12;return [Math.sin(a)*r,y,Math.cos(a)*r];};
    for(const [y,Y] of [[84,110],[110,133],[133,149]])beam(at(y),at(Y),.27,pale);
  }
  // The cross has four arms in plan, 13.5 m from tip to tip.
  const light=night?glow(0xf4f1df):crossGlass;
  box(0,155.5,0,2.3,8.6,2.3,light,2.9,2.9);
  box(0,164.1,0,2.9,8.4,2.9,light,4.5,4.5);
  for(const s of sides) {
    const root=[[1.4,162.4,1.4],[1.4,162.4,-1.4],[1.4,165.6,-1.4],[1.4,165.6,1.4]];
    const tip=[[6.75,161.8,2.2],[6.75,161.8,-2.2],[6.75,166.3,-2.2],[6.75,166.3,2.2]];
    for(const f of [([x,y,z])=>[s*x,y,s*z],([x,y,z])=>[-s*z,y,s*x]])m.skin(root.map(f),tip.map(f),light);
  }
}

function evangelist(m,x,z,k) {
  const {detail,night,beam,box}=m,n=detail?8:6;
  const shell=[[50,4],[86,3.75,sand],[104,3.15,sand],[117,2.35,sand],[123,1.7,pale],[126.4,1.15,white]];
  lathe(m,x,z,detail?shell:[[50,4],[90,3.6,sand],[117,2.35,sand],[127,1.1,white]],n);
  if(detail)for(let i=0;i<n;i++) {
    for(let j=0;j<6;j++)slot(m,x,z,shell,n,i,68+j*8.2,4.8,1.35-j*.12,pane);
    if(i%2)slot(m,x,z,shell,n,i,119.3,2.6,.8,[gold,scarlet,leaf,gold][k]);
  }
  // Winged figures of the four gospels, white, on a globe with a light.
  const w=night?glow(0xe9ecf2):white,f=Math.atan2(x,z),s=Math.sin(f),c=Math.cos(f);
  m.tower(x,126.4,z,1.2,5.4,.55,w,detail?6:4);
  m.tower(x,131.8,z,.75,3.2,.1,w,detail?6:4);
  for(const e of sides) {
    m.face(w,[x+s*.6,127,z+c*.6],[x+e*c*3.4,132.3,z-e*s*3.4],[x+e*c*1.3,126.7,z-e*s*1.3]);
    if(detail)beam([x,128,z],[x+e*c*3.2,132.2,z-e*s*3.2],.22,w);
  }
  if(detail)box(x*1.05,130.2,z*1.05,.9,1.3,.9,w);
}

function mary(m) {
  const {detail,night,beam}=m,n=12,z=-23.3;
  const shell=[[36,8.7],[70,8.3,sand],[88,7.3,sand],[104,5.7,sand],[116,3.9,sand],[121,3,pale],[122,3.3,white],[128,1.5,0xb9cfdd],[133.4,.5,white]];
  lathe(m,0,z,detail?shell:[[36,8.7],[72,8.2,sand],[104,5.7,sand],[121,3,sand],[133.4,.5,white]],detail?n:7);
  if(detail)for(let i=0;i<n;i++) {
    for(let j=0;j<7;j++)slot(m,0,z,shell,n,i,57+j*8.6,4.7,2-j*.17,pane);
    const a=i*tau/n,at=y=>{const r=radius(shell,y)+.08;return [Math.sin(a)*r,y,z+Math.cos(a)*r];};
    beam(at(70),at(104),.22,pale);beam(at(104),at(121),.2,pale);
  }
  // The star, lit since 8 December 2021.
  const star=night?glow(0xffffff):0xeaf2f6;
  for(let i=0;i<(detail?12:6);i++) {
    const a=i*tau/12*(detail?1:2),t=(i%3-1)*.8,c=Math.cos(t);
    beam([0,134.7,z],[Math.sin(a)*3.4*c,134.7+3.3*Math.sin(t)+(i%2?.4:0),z+Math.cos(a)*3.4*c],.33,star);
  }
}

// Bell towers: a square foot which turns round, louvred lights between
// twelve ribs, and a pinnacle in Venetian mosaic.
function bellTower(m,x,z,top,out,stone) {
  const {detail,beam,box,tower}=m,n=detail?12:6,h=top-20;
  const shell=[[18,4],[36,3.85,stone],[h*.62,3.55,stone],[h*.8,2.95,stone],[h*.92,2.2,stone],[h,1.5,stone]];
  lathe(m,x,z,detail?shell:[[18,4],[h*.62,3.55,stone],[h,1.4,stone],[top-4,.7,gold],[top,.5,scarlet]],n,!detail);
  if(!detail)return;
  const rows=9,first=33,step=(h-4-first)/rows;
  for(let i=0;i<n;i++) {
    for(let j=0;j<rows;j++)slot(m,x,z,shell,n,i,first+j*step+(i%2)*step*.18,step*.68,1.15-j*.07,dark);
    const a=i*tau/n,at=y=>{const r=radius(shell,y)+.1;return [x+Math.sin(a)*r,y,z+Math.cos(a)*r];};
    beam(at(26),at(h*.7),.2,stone);beam(at(h*.7),at(h),.18,stone);
  }
  lathe(m,x,z,[[h,1.5],[h+2.2,1.75,gold],[h+3,1.15,pale],[h+9.5,.85,gold],[h+10.4,1.25,scarlet],[h+13.4,.8,gold]],8);
  // Mitre with its white balls and the cross of the bishop.
  const v=wall(x+out*.2,z,out,0);
  m.skin(m.rect(x,h+13.4,z,.9,2.1),m.rect(x,h+16,z,1,3.7),scarlet);
  m.skin(m.rect(x,h+16,z,1,3.7),m.rect(x,h+18.8,z,.8,1.6),gold);
  tower(x,h+18.6,z,.55,1.4,.15,white,6);
  for(const s of sides) {
    tower(x,h+15.2,z+s*2,.42,.85,.42,white,5);
    panel(m,v,s*.55,h+14.2,.5,3,.42,white);
  }
  box(x,h+10.4,z,2.9,.5,2.9,white,2.2,2.2);
}

// A steep parabolic hood over a porch, open in front.
function porch(m,p,u,w,h,deep,stone,inside) {
  const steps=m.detail?6:3,curve=i=>{const t=i/steps-1;return [u+t*w/2,h*(1-Math.abs(t)**1.75)];};
  for(let i=0;i<2*steps;i++) {
    const [a,y]=curve(i),[b,Y]=curve(i+1);
    m.face(inside,p(u,0,.12),p(a,y*.9,.12),p(b,Y*.9,.12));
    m.face(stone,p(a,y,deep),p(b,Y,deep),p(b,Y,0),p(a,y,0));
    m.face(stone,p(b,Y,deep),p(a,y,deep),p(u+(a-u)*.8,y*.83,deep*.72),p(u+(b-u)*.8,Y*.83,deep*.72));
  }
}

function nativity(m) {
  const {detail,tower,beam,box}=m,p=wall(31,0,1,0);
  box(31.5,-5,0,8,35,37,old,7,35);
  porch(m,p,0,13,46,8.5,worn,dark);
  for(const s of sides)porch(m,p,s*13.4,9.6,34,7.2,worn,dark);
  if(!detail)return tower(35.5,44,0,2.2,18,.3,leaf,5);
  for(let k=0;k<3;k++) {
    // Sculpture hangs like icicles under the gables.
    const u=(k-1)*13.4,h=k===1?46:34,w=k===1?13:9.6;
    for(let i=0;i<9;i++) {
      const t=(i-4)/4.6,y=h*(1-Math.abs(t)**1.75);
      const [a,,b]=p(u+t*w*.5,0,k===1?8.4:7.1);
      tower(a,y*.84-2.6,b,.12,2.9+(i%3)*.5,.75,i%2?old:worn,4);
    }
    panel(m,p,u,0,w*.36,h*.2,.3,0x5b6650);
    panel(m,p,u,h*.33,w*.3,h*.2,.32,m.night?glow(0xb98a4d):pane);
    for(const s of sides){const [a,,b]=p(u+s*w*.52,0,k===1?7.4:6.2);lathe(m,a,b,[[-5,.85],[h*.22,.8,old],[h*.27,1.25,worn]],6);}
  }
  // The Tree of Life: a green cypress with white doves under a red cross.
  for(let j=0;j<4;j++)tower(36.4,46+j*4,0,2.5-j*.5,5,.7-j*.12,j%2?0x3f6b40:leaf,7);
  for(let i=0;i<10;i++) {
    const a=i*2.4,r=2.3-i*.17;
    box(36.4+Math.sin(a)*r,47.4+i*1.4,Math.cos(a)*r,.55,.5,.55,white);
  }
  beam([36.4,61,0],[36.4,66,0],.3,scarlet);
  beam([36.4,64,-1.5],[36.4,64,1.5],.3,scarlet);
  for(const s of sides)beam([34.4,42,s*7.3],[34.4,42,s*15],.7,old);
}

function passion(m) {
  const {detail,beam,box,face}=m,p=wall(-32.4,0,-1,0);
  box(-33.6,-5,0,7.6,37,34,buff,6.6,31);
  // Six leaning columns like bones carry the porch, eighteen small ones the
  // pediment above it.
  for(let i=0;i<6;i++) {
    const u=(i-2.5)*6.6,a=p(u*1.16,-5,17.4),b=p(u*.86,17.6,9.2);
    if(detail) {
      const [x,,z]=p(u*1.16,0,17.4);
      beam(a,b,.78,sand);m.tower(x,-5,z,1.7,2.2,.9,sand,6);
    } else beam(a,b,.95,sand);
  }
  const ridge=p(0,37.5,12.2),roof=[p(-20.5,20.8,13.6),p(20.5,20.8,13.6)];
  face(sand,roof[0],roof[1],p(16.5,18.4,8.5),p(-16.5,18.4,8.5));
  face(pale,roof[0],roof[1],p(20.5,20.8,2),p(-20.5,20.8,2));
  for(const s of sides) {
    const e=p(s*20.5,21.3,13.6);
    beam(e,ridge,.75,pale);
    beam(p(s*15.5,20.8,12.4),p(0,31.6,11.6),.5,pale);
    const slope=[e,ridge,p(0,37.5,3),p(s*20.5,21.3,3)];
    face(sand,...(s<0?slope:slope.reverse()));
  }
  if(detail)for(let i=0;i<18;i++) {
    const u=(i-8.5)*1.95,k=1-Math.abs(u)/20.5;
    beam(p(u,21,12.7),p(u*.97,21+15.4*k,12.3),.27,sand);
  }
  panel(m,p,0,0,7,13,4.1,m.night?glow(0xa77c45):0x5a564a);
  for(const s of sides)panel(m,p,s*11.6,0,4.6,10,4.1,dark);
  if(!detail)return;
  const cross=p(0,41.6,11.8);
  beam(ridge,cross,.35,grey);beam([cross[0],40.4,-1.4],[cross[0],40.4,1.4],.3,grey);
  for(const s of sides)for(const u of [6,10.8])panel(m,p,s*u,14.4,2.2,3.2,4.1,grey);
  // The gilded Ascension hangs on the bridge between the middle towers.
  beam([-36,60,-6.6],[-36,60,7],.8,buff);
  box(-37.3,60.7,.2,.7,2.6,1.1,gold);
}

// Nave of five aisles, transept, and the ring of chapels round the apse.
function body(m) {
  const {box,detail,night,tower,beam}=m;
  const lit=night?glow(0xc98f4a):pane;
  box(0,-5,31.5,45,33,42,buff);
  box(0,28,31.5,28,17.5,42,sand);
  box(0,-5,0,58,50,30,buff,56,29);
  box(0,45,0,34,12,31,sand,24,24);
  for(const s of sides) {
    // Pointed gables over every bay of the nave, crowned with bowls of fruit.
    const low=wall(s*22.5,31.5,s,0),high=wall(s*14,31.5,s,0),bay=(x,u)=>wall(s*x,31.5-s*u,s,0);
    for(let i=0;i<5;i++) {
      const u=(i-2)*7.7;
      for(const [p,x,y,h,r] of [[low,22.75,28,7.6,5.2],[high,14.25,45.5,7.2,4.6]]) {
        gable(m,bay(x,u),7.3,r,y,h,pale,sand);
        if(!detail)continue;
        const [a,,b]=p(u,0,-.5),fruit=[scarlet,gold,leaf,0xc77b2f,0x7d4a73][(i+(s>0?2:0))%5];
        tower(a,y+h-.4,b,.45,1.5,.3,pale,5);
        lathe(m,a,b,[[y+h+1,.5],[y+h+2.2,1.05,fruit],[y+h+3.6,.25,fruit]],6);
      }
      if(detail) {
        m.arch(...low(u,7,.12),angle(low),3.7,18.5,lit,pale);
        m.arch(...high(u,30.5,.12),angle(high),3.4,13,lit,pale);
        const b=low(u+3.85,0,.9);
        box(b[0],-5,b[2],1.7,35,1.5,pale,.8,.8);
      } else {
        panel(m,low,u,8,3.6,17,.15,pane);panel(m,high,u,31,3.2,12,.15,pane);
      }
    }
    for(const z of [-12,12]) {
      const q=wall(s*28.6,z*.93,s,0);
      if(detail)m.arch(...q(0,34,.15),angle(q),3.2,9,lit,pale);
    }
  }
  // Glory front: the bare back of the narthex, four stumps for the towers.
  box(0,-5,54.4,50,34,5.4,buff);
  const g=wall(0,57.1);
  for(let i=0;i<(detail?7:3);i++)panel(m,g,(i-(detail?3:1))*(detail?6.7:15),2,3.7,22,.12,i%2?dark:grey);
  // Apse with seven chapels, their pinnacles of herbs and ears of corn.
  const n=detail?18:9;
  lathe(m,0,-21.5,[[-5,20.8],[24,20.8,buff],[24.4,16.3,pale],[37,15.7,sand],[39.5,9.4,pale]],n);
  for(let i=0;i<9;i++) {
    const a=Math.PI*(i+.5)/9+Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    const q=wall(20.6*s,-21.5+20.6*c,s,c),r=wall(16*s,-21.5+16*c,s,c);
    if(!detail){panel(m,q,0,4,3,16,.15,pane);continue;}
    m.arch(...q(0,4.5,.12),angle(q),3.3,15.5,lit,pale);
    panel(m,r,0,27,2.2,7,.25,lit);
    const e=a+Math.PI/18,x=21.2*Math.sin(e),z=-21.5+21.2*Math.cos(e);
    if(i<8){box(x,-5,z,1.6,31,1.6,pale,1,1);tower(x,26,z,.95,9.5,.15,worn,6);tower(x,34,z,.55,2,.12,leaf,5);}
    const X=16.4*Math.sin(e),Z=-21.5+16.4*Math.cos(e);
    if(i<8)tower(X,36,Z,.8,11,.12,i%2?worn:pale,5);
  }
  // West sacristy, a folded dome under a lantern.
  lathe(m,-31,-43.2,detail?[[-5,10.6],[17,10.4,sand],[18,10.9,pale],[26,9.7,sand],[32,7.2,sand],[36,4.2,sand],[38.5,1.5,pale],[42,.3,white]]:
    [[-5,10.6],[18,10.6,sand],[29,8.6,sand],[38,1.6,sand]],detail?12:8);
  if(detail)for(let i=0;i<12;i++) {
    const a=(i+.5)*tau/12,s=Math.sin(a),c=Math.cos(a),q=wall(-31+10.2*s,-43.2+10.2*c,s,c);
    panel(m,q,0,3,2.4,10,.14,pane);
    const t=i*tau/12,at=(y,r)=>[-31+r*Math.sin(t),y,-43.2+r*Math.cos(t)];
    beam(at(18,10.9),at(32,7.3),.3,pale);beam(at(32,7.3),at(38.5,1.5),.25,pale);
  }
  for(const s of sides)box(s*24.5,-5,-33.5,3,16,24,plinth);
  box(-1.6,-6,2,83.6,7.5,106,plinth);
}

export function sagradaFamilia(m) {
  m.floodlight(0xffd49a,(code,x,y)=>code===dark?.05:y>120?.62:y>60?.46:.34);
  body(m);
  nativity(m);
  passion(m);
  for(const [z,h] of [[-15.2,98],[-7.4,107],[7.7,107],[15.2,98]])bellTower(m,34.2,z,h,1,old);
  for(const [z,h] of [[-13.9,107],[-6.8,112],[7.3,112],[14.5,107]])bellTower(m,-36.2,z,h,-1,buff);
  mary(m);
  [[-11,-11.1],[-11.1,10.6],[10.9,10.7],[11.2,-11.1]].forEach(([x,z],k)=>evangelist(m,x,z,k));
  centralTower(m);
}
