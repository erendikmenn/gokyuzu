// The White Tower, the keep of the Tower of London. The origin lies in the
// middle of the plan, -Z is the north side and +X the side of the chapel.
import { gable, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const rag=0xc9bda0, caen=0xe0d8c2, ash=0xa79b82, lead=0x7f868b, black=0x23211e, glass=0x353c42, gold=0xd9a83a;
const W=16.3, L=17.7, top=24.6;

// Merlons along a wall frame.
function battlements(m,p,length,y,step=2.5) {
  panel(m,p,0,y,length,1.1,.02,rag);
  const n=Math.max(2,Math.round(length/step));
  for(let i=0;i<n;i++) {
    const [x,,z]=p((i+.5)*length/n-length/2,0,-.35), a=p(0,0),b=p(0,0,1), deep=Math.abs(b[0]-a[0])>.5;
    m.box(x,y,z,deep?.7:length/n*.58,2,deep?length/n*.58:.7,caen);
  }
}

// The clear wall between two turrets: flat buttresses and one window a bay.
// The bay of the entrance has no window on the lowest floor.
function side(m,p,length,bays,door) {
  const {detail}=m, step=length/bays;
  for(let i=0;i<bays;i++) {
    const u=(i+.5)*step-length/2;
    for(const [y,w,h] of [[5.2,1.5,2.6],[11.4,1.9,3.6],[18.2,1.9,3.6]]) {
      if(i===door&&y<6)continue;
      if(!detail) {
        panel(m,p,u,y,w,h,.1,glass);
        continue;
      }
      // Wren's round-headed windows in pale surrounds.
      const at=p(u,y,.12), f=p(0,0), g=p(0,0,1);
      m.arch(at[0],at[1],at[2],Math.atan2(g[0]-f[0],g[2]-f[2]),w,h,glass,caen);
    }
  }
  for(let i=1;i<bays;i++)panel(m,p,i*step-length/2,-4,1.3,top+3.4,.3,caen);
  for(const y of detail?[9.6,16.8,23.4]:[16.8])panel(m,p,0,y,length,.4,.36,ash);
}

export function whiteTower(m) {
  const {box,detail}=m;
  m.floodlight(0xffe0b0,(code,x,y)=>code===glass||code===black||code===lead?.03:.52-.006*y);
  box(0,-5,0,2*W+1.6,9,2*L+1.6,rag,2*W+.5,2*L+.5);
  box(0,4,0,2*W,top-4,2*L,rag);
  // Two leaded roofs behind the parapet.
  for(const s of sides)gable(m,wall(s*7.6,L-1.2),14.6,2*L-2.4,top,2.1,lead,lead);
  // The round turret and the apse leave less of the north and the east wall.
  const faces=[[wall(0,L),20.9,4,0],[wall(-.5,-L,0,-1),19.8,4],[wall(-W,0,-1,0),23.7,4],[wall(W,-2.6,1,0),16.2,3]];
  for(const [p,length,bays,door] of faces) {
    side(m,p,length,bays,door);
    battlements(m,p,length,top);
  }
  // The apse of the chapel of St John.
  const k=detail?14:8, r=4.9, z=11;
  lathe(m,W,z,[[-5,r+.5],[4,r+.2,rag],[top,r,rag],[top+1.6,r,caen],[top+1.7,r-1,lead]],k,true);
  // One window to a facet of the round. The wall leans in by .2 m.
  if(detail)for(const i of [1,2,4,5]) {
    const a=(i+.5)*tau/k;
    for(const y of [11.4,18.2]) {
      const q=(r+.2*(top-y)/(top-4))*Math.cos(Math.PI/k)+.12;
      m.arch(W+q*Math.sin(a),y,z+q*Math.cos(a),a,1.3,3.4,glass,caen);
    }
  }
  // Corner turrets under ogee caps with gilt vanes. The north-east one is round.
  for(const s of sides)for(const t of sides) {
    const round=s>0&&t<0, x=s*(W-2.6), v=t*(L-2.6), high=33.4;
    if(round)lathe(m,x,v,[[-5,4.3],[high,4,rag],[high+.5,4.3,caen],[high+1.8,4.2,caen],[high+1.85,3,lead]],detail?14:8,true);
    else {
      box(x,-5,v,6.5,high+5,6.5,rag,6.2,6.2);
      box(x,high,v,6.7,.6,6.7,caen);
      if(!detail)box(x,high+.6,v,6.3,1,6.3,caen);
    }
    for(const [a,b] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      const d=round?4.05:3.15, p=wall(x+a*d,v+b*d,a,b);
      if(!detail) {
        panel(m,p,0,28.4,1.6,3.2,.15,black);
        continue;
      }
      const at=p(0,28.2,.14);
      m.arch(at[0],at[1],at[2],Math.atan2(a,b),1.4,3.2,black,caen);
      if(!round) {
        for(const u of sides)panel(m,p,u*2.6,-4,1,high+4,.16,caen);
        for(const u of [-2.3,0,2.3]) {
          const q=p(u,0,-.35);
          box(q[0],high+.6,q[2],a?.6:1.3,1.3,a?1.3:.6,caen);
        }
      }
    }
    lathe(m,x,v,[[high+.6,2.5],[high+1.6,2.75,lead],[high+2.8,2.5,lead],[high+4,1.5,lead],[high+5,.6,lead],[high+6.6,.12,lead]],detail?12:6,false);
    m.beam([x,high+6.4,v],[x,high+9.4,v],.12,gold);
    if(detail)m.face(gold,[x,high+8.2,v],[x+1.5,high+8.2,v],[x+1.5,high+9,v],[x,high+9,v]);
    if(detail)m.face(gold,[x,high+9,v+.02],[x+1.5,high+9,v+.02],[x+1.5,high+8.2,v+.02],[x,high+8.2,v+.02]);
  }
  // Stairs to the entrance on the first floor.
  if(detail) {
    const p=wall(0,L), at=p(-7.84,5.2,.5);
    m.arch(at[0],at[1],at[2],0,1.8,3,black,caen);
    box(-7.84,-5,L+1.9,3,10,2.8,ash);
    for(let i=0;i<7;i++)box(-5.74+i*1.2,-5,L+1.9,1.2,9.3-i*1.3,2.4,ash);
  }
}
