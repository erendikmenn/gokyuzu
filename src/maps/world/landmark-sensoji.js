// Sensō-ji in Asakusa: main hall, Hōzōmon gate and five-storey pagoda. Sizes
// from the temple's own description, places from OpenStreetMap.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const red=0x9c4030, dark=0x6b2c23, plaster=0xe9e2d4, titanium=0x8f9698, seam=0xaab0b1;
const stone=0xb4afa5, gold=0x9a8250, shade=0x40302a, green=0x4d6b57;

/** A tiled roof with rising corners. w and d at the eaves, tw and td at the
 * top. With a knee below 1 the ends stop there and carry on as gables. */
function eaves(m,x,z,y,w,d,tw,td,h,{lift=1,knee=1,ribs=0,under=dark,soffit=.3}) {
  const {detail,face,beam}=m, n=detail?10:2;
  const levels=knee<1?(detail?[0,knee/2,knee,(1+knee)/2,1]:[0,knee,1]):detail?[0,.5,1]:[0,1];
  const rise=t=>h*(.5*t+.5*t*t);
  for(const s of sides)for(const end of [false,true]) {
    const p=end?wall(x,z,s,0):wall(x,z,0,s);
    const at=(u,t,off=0)=>{
      const a=(w+(tw-w)*Math.min(1,t/knee))/2,b=(d+(td-d)*t)/2;
      return p(u*(end?b:a),y+rise(t)+lift*(1-t)**2*Math.abs(u)**5+off,end?a:b);
    };
    const last=end?levels.filter(t=>t<=knee):levels;
    for(let i=0;i<n;i++) {
      const u=2*i/n-1,v=2*(i+1)/n-1;
      for(let j=1;j<last.length;j++)face(titanium,at(u,last[j-1]),at(v,last[j-1]),at(v,last[j]),at(u,last[j]));
      face(m.night?glow(0xd98a4c):under,at(v,0,-.5),at(u,0,-.5),at(u,soffit,-.9),at(v,soffit,-.9));
      face(m.night?glow(0xe9a763):red,at(u,0,-.5),at(v,0,-.5),at(v,0),at(u,0));
    }
    if(!end&&detail)for(const k of sides)for(let j=1;j<last.length;j++)beam(at(k,last[j-1],.1),at(k,last[j],.1),.3,seam);
    if(end&&knee<1) {
      const a=at(-1,knee),b=at(1,knee),c=at(0,1);
      face(plaster,a,b,c);
      for(const [e,f] of detail?[[a,c],[b,c],[a,b]]:[[a,c],[b,c]])beam(e,f,.42,red);
      if(detail)for(const k of [-.5,0,.5]) {
        const foot=at(k,knee);beam(foot,[c[0]+(foot[0]-c[0])*Math.abs(k*2)*.5,foot[1]+(c[1]-foot[1])*(1-Math.abs(k)),c[2]+(foot[2]-c[2])*Math.abs(k*2)*.5],.26,red);
      }
    }
    if(detail)for(let i=1;i<ribs;i++) {
      const u=2*i/ribs-1,e=.16/(end?d:w);
      for(let j=1;j<last.length;j++)face(seam,at(u-e,last[j-1],.07),at(u+e,last[j-1],.07),at(u+e,last[j],.07),at(u-e,last[j],.07));
    }
  }
  if(knee<1) {
    m.box(x,y+h-.3,z,tw+.8,1.1,1.1,seam);
    for(const s of sides)m.box(x+s*(tw/2+.1),y+h+.5,z,.9,1.7,1.2,titanium,.3,.5);
  }
}
// Posts and white panels between a floor and an eaves beam.
function bays(m,x,z,w,d,y,h,nx,nz,fill) {
  const {detail,night}=m;
  for(const s of sides)for(const [p,n,l] of [[wall(x,z+s*d/2,0,s),nx,w],[wall(x+s*w/2,z,s,0),nz,d]]) {
    for(let i=0;i<=n;i++)if(detail||i%2===0)panel(m,p,l*(i/n-.5),y,.75,h,.4,red);
    if(detail)panel(m,p,0,y+h*.74,l,h*.07,.45,red);
    panel(m,p,0,y+h-.7,l,.7,.45,red);
    for(let i=0;i<n;i++) {
      const c=l*((i+.5)/n-.5),b=l/n-.9;
      panel(m,p,c,y+.2,b,h*.68,.15,night?glow(0xf0b060):fill[(i+n)%fill.length]);
      if(detail&&b>1.4)for(const k of [-.25,.25])panel(m,p,c+b*k,y+.3,b*.06,h*.64,.22,dark);
    }
  }
}
function railing(m,x,z,w,d,y,gap=0) {
  if(!m.detail)return;
  for(const s of sides) {
    for(const h of [.45,1.05]) {
      m.box(x+s*w/2,y+h,z,.2,.18,d,red);
      if(gap&&s>0)for(const k of sides)m.box(x+k*(w+gap)/4,y+h,z+d/2,(w-gap)/2,.18,.2,red);
      else m.box(x,y+h,z+s*d/2,w,.18,.2,red);
    }
  }
}
const lantern=(m,x,z,y,r,h)=>lathe(m,x,z,[[y,r*.6],[y+h*.08,r*.75,0x2a2422],[y+h*.3,r,m.night?glow(0xe2502c):0xc23a26],[y+h*.7,r,m.night?glow(0xe2502c):0xc23a26],[y+h*.92,r*.75,m.night?glow(0xe2502c):0xc23a26],[y+h,r*.6,0x2a2422]],m.detail?12:6);

function hall(m,x,z) {
  const {detail,box}=m,back=z-1.5;
  box(x,-5,back,43,6.2,41,stone);
  box(x,1.2,back,40.5,2.7,38.5,0x8d6a5c);
  box(x,3.9,back,41.4,.5,39.4,red);
  railing(m,x,back,41,39,4.4,19);
  // Stair along the middle of the south front.
  const steps=detail?12:4,run=8.5/steps;
  for(let i=0;i<steps;i++)box(x,-4,back+19.7+run*(steps-i-.5),18,4+4.4*(i+1)/steps,run,stone);
  if(detail)for(const k of [-9,-3,3,9])m.beam([x+k,1.2,back+28],[x+k,5.4,back+20],.14,shade);
  box(x,4.4,back,33.9,8.8,32.1,plaster);
  bays(m,x,back,34.5,32.7,4.4,8.8,7,6,[0x5a2f25,plaster,0x6a372b]);
  // Porch posts under the deep front eaves.
  for(const i of [-2.5,-1.5,-.5,.5,1.5,2.5]) {
    box(x+i*5.6,4.4,back+20.4,.9,8.2,.9,red);
    if(detail)box(x+i*5.6,11.4,back+20.4,2.4,.8,1.2,gold);
  }
  box(x,11.8,back+20.4,31,.9,1,red);
  lantern(m,x,back+18.6,6.6,1.9,4.9);
  // Closes the attic between the walls and the soffit, below the tiles above it.
  box(x,13,back+1.5,33.9,2.5,32.1,dark);
  eaves(m,x,z,13.1,47.6,46.4,22.6,0,15.5,{lift:1.7,knee:.5,ribs:26,soffit:.31});
}
function gate(m,x,z) {
  const {detail,box}=m;
  box(x,-5,z,24,5.6,11.5,stone);
  // Three open passages, and a room for a guardian at each end.
  for(const s of sides) {
    box(x+s*8.4,.6,z,4.2,6.4,8.3,dark);
    for(const t of sides) {
      const p=wall(x+s*8.4,z+t*4.15,0,t);
      panel(m,p,0,1.6,3.2,4.4,.1,m.night?glow(0xe2a050):shade);
      if(detail)for(let i=-3;i<=3;i++)panel(m,p,i*.5,1.6,.14,4.4,.18,red);
    }
    for(const i of [-2.5,-1.5,-.5,.5,1.5,2.5])box(x+i*4.22,.6,z+s*4.15,.85,6.6,.85,red);
    box(x,6.3,z+s*4.15,21.9,.9,.9,red);
    for(const i of sides)if(detail)lathe(m,x+i*4.2,z+s*3.6,[[3.4,.6],[3.8,.85,gold],[5.8,.85,gold],[6.1,.5,gold]],8);
  }
  box(x,6.8,z,21,1.15,8.4,dark,25.2,12.6);
  lantern(m,x,z+3.2,2.9,1.5,3.7);
  eaves(m,x,z,7.7,30.4,17.4,20.6,8.4,2.5,{lift:.9,ribs:20,soffit:.55});
  box(x,9.4,z,19.6,5.2,7.4,plaster);
  box(x,10.2,z,22,.35,9.8,red);railing(m,x,z,21.6,9.4,10.5);
  bays(m,x,z,20,7.8,10.5,4.1,5,2,[plaster,0x6a372b]);
  box(x,14.5,z,19.6,2.2,7.4,dark);
  eaves(m,x,z,14.7,30.8,17.8,18.4,0,6.2,{lift:1.1,knee:.5,ribs:20,soffit:.57});
  // A pair of straw sandals hangs on the north side.
  if(detail)for(const s of sides)box(x+s*8.4,1.7,z-4.6,1.5,4.5,.35,0xb79a5e);
}
function pagoda(m,x,z) {
  const {detail,box,beam}=m,top=38.25;
  box(x,-5,z,13.5,10,13.5,plaster);box(x,4.7,z,14.6,.5,14.6,stone);
  railing(m,x,z,14,14,5.2);
  let y=5.2;
  for(let i=0;i<5;i++) {
    const w=7.5-i*.55,e=17.6-i*1.1,h=3.75-i*.12,roof=i===4?top-y-h:2.35;
    box(x,y-1.2,z,w-.3,h+1.6,w-.3,plaster);
    if(i) { box(x,y,z,w+2.4,.3,w+2.4,red);railing(m,x,z,w+2.2,w+2.2,y+.2); }
    for(const s of sides)for(const p of [wall(x,z+s*w/2,0,s),wall(x+s*w/2,z,s,0)]) {
      for(const k of detail?[-.5,-.17,.17,.5]:[-.5,.5])panel(m,p,k*w,y,.45,h,.25,red);
      panel(m,p,0,y+h-.8,w,.8,.3,red);
      panel(m,p,0,y+.5,w*.26,h-1.4,.12,m.night?glow(0xf0b060):shade);
      if(detail)for(const k of sides)panel(m,p,k*w*.335,y+.8,w*.22,h-2,.14,green);
    }
    // Bracket course below the eaves.
    box(x,y+h-.7,z,w+.4,1.25,w+.4,dark,w+3.4,w+3.4);
    eaves(m,x,z,y+h+.2,e,e,i===4?.9:6.95-i*.55,i===4?.9:6.95-i*.55,roof-.2,{lift:.75,ribs:detail?6:0,soffit:.64});
    y+=h+roof;
  }
  // Bronze spire of nine rings.
  const s=top-.2;
  box(x,s,z,1.7,.9,1.7,gold);
  lathe(m,x,z,[[s+.9,.8],[s+1.7,.95,gold],[s+2.1,.25,gold]],8);
  beam([x,s+1.5,z],[x,53.32,z],.17,gold);
  for(let i=0;i<(detail?9:3);i++)lathe(m,x,z,[[s+3+i*(detail?.95:3),.2],[s+3.1+i*(detail?.95:3),.95-i*(detail?.04:.12),gold],[s+3.4+i*(detail?.95:3),.95-i*(detail?.04:.12),gold],[s+3.5+i*(detail?.95:3),.15,gold]],detail?8:5);
  lathe(m,x,z,[[51.6,.1],[52.2,.42,gold],[52.8,.05,gold]],6);
}
export function sensoji(m) {
  hall(m,.9,-82.4);gate(m,1.2,7.2);pagoda(m,-56.5,-5.9);
}
