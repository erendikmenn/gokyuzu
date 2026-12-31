// The Royal Palace of Madrid. -Z looks to the Sabatini gardens, +Z to the
// parade ground of the Plaza de la Armería. The court is the origin.
import { glow, panel, prism, sides, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';

const granite=0xb3aca0, rustic=0xa39c90, white=0xddd6c6, trim=0xe8e2d4, seam=0x8b857a;
const tile=0x8b9093, lead=0x7f8890, glass=0x39434e, door=0x4b3b2c, iron=0x2c3138, gravel=0xb9ab92;
const base=9.2, order=27.2, crown=33, eaves=29.4;

// Outline of the four ranges, clockwise from the north west tower.
const outer=[[-64.5,-60.6],[-41.4,-60.6],[-41.4,-55],[-16.4,-55],[-16.4,-60.7],[16.4,-60.7],[16.4,-55],[41.4,-55],
  [41.4,-60.9],[64.6,-60.9],[64.6,-35],[58.2,-35],[58.2,46.4],[64.8,46.4],[64.8,72.5],[41.7,72.5],[41.7,67.6],
  [-41.2,67.6],[-41.2,72.6],[-64.3,72.6],[-64.3,46.9],[-57.8,46.9],[-57.8,-34.8],[-64.5,-34.8]];
const court=25.3;
// Bays of the parade front with a gate, counted from the middle one.
const gates=[-3,-1,0,1,3];

const lit=(m,i,j)=>m.night&&(i*7+j*3)%5===0?glow(0xd9a45c):glass;

function bay(m,p,u,w,i,gate) {
  const {detail}=m;
  if(!detail) {
    if(!gate)panel(m,p,u,2,1.7,5.4,.12,lit(m,i,0));
    panel(m,p,u,base+1.5,1.8,14.5,.12,lit(m,i,2));
    return;
  }
  if(!gate) {
    panel(m,p,u,1.4,1.7,3.1,.1,lit(m,i,0));
    panel(m,p,u,6.2,1.5,1.5,.1,lit(m,i,1));
  }
  // Tall doors of the main floor, with gable or segment above in turn.
  panel(m,p,u,base+.9,2.7,6.6,.12,trim);
  panel(m,p,u,base+1,1.8,5.3,.2,lit(m,i,2));
  m.face(trim,p(u-1.7,base+7.4,.45),p(u+1.7,base+7.4,.45),p(u,base+(i%2?8.7:8.2),.3));
  m.face(iron,p(u-1.5,base+.9,.7),p(u+1.5,base+.9,.7),p(u+1.5,base+2,.7),p(u-1.5,base+2,.7));
  panel(m,p,u,base+9.6,1.5,1.5,.12,lit(m,i,3));
  panel(m,p,u,base+12.4,1.7,2.9,.12,lit(m,i,4));
}

// One straight front: rustic ground floor, giant order, cornice, balustrade.
function front(m,x,z,nx,nz,width,columns=false) {
  const {detail}=m, p=wall(x,z,nx,nz), bays=z===67.6?17:Math.max(1,Math.round(width/5.3)), w=width/bays, h=width/2;
  for(let i=0;i<bays;i++)bay(m,p,-h+w*(i+.5),w,i,z===67.6&&gates.includes(i-(bays-1)/2));
  if(!detail)return;
  for(const y of [2.7,5.4])panel(m,p,0,y,width,.16,.04,seam);
  for(let i=0;i<=bays;i++) {
    const u=Math.max(-h+.75,Math.min(h-.75,-h+w*i));
    if(columns) {
      const [a,,b]=p(u,0,.5);
      lathe(m,a,b,[[base,.85],[base+.6,.72,trim],[order-1.2,.6,white],[order,.95,trim]],7,false);
    } else {
      const q=(du,y,d)=>p(u+du,y,d);
      m.face(white,q(-.6,base,.35),q(.6,base,.35),q(.6,order,.35),q(-.6,order,.35));
      for(const s of sides)m.face(white,...[q(s*.6,base,s>0?.35:0),q(s*.6,base,s>0?0:.35),q(s*.6,order,s>0?0:.35),q(s*.6,order,s>0?.35:0)]);
      panel(m,p,u,order-1,1.6,1,.5,trim);
    }
  }
}

function band(m,outline,y,h,out,col) {
  // Offset each edge outwards; the plan has right angles only.
  const n=outline.length;
  const at=i=>{
    const [a,b,c]=[-1,0,1].map(k=>outline[(i+k+n)%n]);
    const u=Math.sign(b[0]-a[0]),v=Math.sign(b[1]-a[1]),U=Math.sign(c[0]-b[0]),V=Math.sign(c[1]-b[1]);
    return [b[0]+out*(v+V),b[1]-out*(u+U)];
  };
  const ring=outline.map((_,i)=>at(i)).reverse();
  const lo=ring.map(([x,z])=>[x,y,z]), hi=ring.map(([x,z])=>[x,y+h,z]);
  m.skin(lo,hi,col,false);
  const inner=outline.slice().reverse();
  for(let i=0;i<n;i++) {
    const j=(i+1)%n;
    m.face(col,hi[i],hi[j],[inner[j][0],y+h,inner[j][1]],[inner[i][0],y+h,inner[i][1]]);
    m.face(col,lo[j],lo[i],[inner[i][0],y,inner[i][1]],[inner[j][0],y,inner[j][1]]);
  }
}

function block(m) {
  const {box,detail,face}=m, ring=y=>outer.map(([x,z])=>[x,y,z]).reverse();
  m.skin(ring(-24),ring(base),rustic,false);
  m.skin(ring(base),ring(crown-1.6),granite,false);
  m.skin(ring(crown-1.6),ring(crown-.2),white,false);
  // Terraces behind the balustrade, then low leaded roofs around the court.
  const hole=[[-court,-court],[court,-court],[court,court],[-court,court]];
  const deck=(x,z,w,d,y,col)=>face(col,[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2]);
  deck(0,-40.2,116,29.7,eaves,rustic); deck(0,46.4,116,42.4,eaves,rustic);
  for(const s of sides) {
    deck(s*41.7,0,33,50.6,eaves,rustic);
    deck(s*61.3,-48,6.8,26,eaves,rustic); deck(s*61.3,59.6,6.8,26,eaves,rustic);
    deck(s*53,-58,23.4,6,eaves,rustic); deck(s*53,70,23.4,5.2,eaves,rustic);
  }
  deck(0,-58,33,5.8,eaves,rustic);
  // Hipped roofs over the four ranges.
  const hip=(x,z,w,d,h)=>box(x,eaves,z,w,h,d,tile,Math.max(.3,w-Math.min(w,d)),Math.max(.3,d-Math.min(w,d)));
  hip(0,55,104,15,3.6); hip(0,35.5,60,13,3.2);
  hip(0,-34.5,60,12,3);
  for(const s of sides) {
    hip(s*49.5,2,12,88,3.2); hip(s*35.5,0,11,54,3);
    hip(s*34,-47.5,30,11,3.2); hip(s*53,-48,17,20,3.8); hip(s*53,59.5,17,20,3.8);
  }
  band(m,outer,base-.7,.7,.45,trim);
  band(m,outer,order,.9,.55,white);
  band(m,outer,order+.9,.9,1.25,trim);
  band(m,outer,crown-1.7,.3,.3,trim);
  band(m,outer,crown-.35,.35,.3,trim);
  for(let i=0;i<outer.length;i++) {
    const [x,z]=outer[i],[X,Z]=outer[(i+1)%outer.length], w=Math.hypot(X-x,Z-z);
    const nx=Math.sign(Z-z), nz=-Math.sign(X-x);
    const p=wall((x+X)/2,(z+Z)/2,nx,nz), tower=w<34;
    // The inner face of the parapet, towards the terrace.
    if(detail)face(granite,p(w/2,eaves,-.5),p(-w/2,eaves,-.5),p(-w/2,crown,-.5),p(w/2,crown,-.5));
    if(w<10)continue;
    front(m,(x+X)/2,(z+Z)/2,nx,nz,w,tower);
    if(!detail)continue;
    // Vases along the parapet.
    const count=Math.round(w/8);
    for(let k=0;k<=count;k++) {
      const [a,,b]=p(-w/2+.5+(w-1)*k/count,0,-.1);
      lathe(m,a,b,[[crown,.3],[crown+.9,.62,trim],[crown+1.9,.1,trim]],5,false);
    }
  }
  // Court: nine arches a side, glazed gallery above.
  const inner=hole.map(([x,z])=>[x,z]);
  m.skin(inner.map(([x,z])=>[x,0,z]),inner.map(([x,z])=>[x,eaves+.8,z]),white,false);
  deck(0,0,2*court,2*court,.3,gravel);
  for(const [nx,nz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const p=wall(-nx*court,-nz*court,nx,nz), a=Math.atan2(nx,nz);
    for(let i=0;i<9;i++) {
      const u=(i-4)*5.3;
      if(detail)m.arch(...p(u,.3,.05),a,3,6.6,m.night&&i%2?glow(0xb98748):door,trim);
      else panel(m,p,u,.4,3,6.5,.05,door);
      panel(m,p,u,9.6,2.6,7,.08,lit(m,i,nx+2*nz+3));
      if(detail)panel(m,p,u,19.4,1.9,2.6,.08,lit(m,i,4));
      if(detail)panel(m,p,u+2.65,8.6,.9,16.6,.2,trim);
    }
    if(detail)for(const [y,h] of [[8.2,.6],[25.6,1]])panel(m,p,0,y,2*court,h,.3,trim);
  }
  // Clock storey over the southern gates, and the dome of the chapel.
  const south=wall(0,67.6);
  box(0,eaves,65.6,14,7.6,5.2,granite);
  box(0,eaves+7.6,65.6,15,.7,6.2,trim);
  box(0,eaves+8.3,65.6,8,2.2,4,white,3,3);
  const clock=wall(0,68.3);
  dial(m,clock,eaves+4.4,1.9,m.night?glow(0xfff0cc):trim,seam,iron);
  if(detail)for(const s of sides)panel(m,clock,s*4.6,eaves+1.8,2.6,4.4,.1,trim);
  for(const u of gates.map(i=>.25+i*82.9/17)) {
    if(detail)m.arch(...south(u,0,.3),0,3.4,7.4,door,trim);
    else panel(m,south,u,0,3.4,7.2,.3,door);
  }
  lathe(m,0,-47.5,[[eaves,8.6],[eaves+4.6,8.6,white],[eaves+5.2,9.2,trim],[eaves+5.4,8.3,trim],
    ...(detail?[[eaves+8.4,7.6,lead],[eaves+11,5.6,lead],[eaves+12.7,2,lead]]:[[eaves+9.4,7,lead],[eaves+12.7,2,lead]]),
    [eaves+15,1.6,white],[eaves+17.6,.12,lead]],detail?20:10);
}

// Low galleries on arches frame the parade ground down to the railing.
function wings(m) {
  const {box,detail}=m;
  const build=(outline,h,col=granite)=>{
    const [mx,mz]=[0,1].map(k=>outline.reduce((s,p)=>s+p[k],0)/outline.length);
    prism(m,outline,-24,h,col,tile);
    if(detail)prism(m,outline.map(([x,z])=>[x+(x>mx?.14:-.14),z+(z>mz?.14:-.14)]),h-.7,h+.35,trim,tile);
  };
  build([[-81.6,68],[-59.3,68],[-59.3,130],[-81.2,129.6]],10.5);
  build([[-80.6,169.6],[-61.8,169.6],[-61.8,214.6],[-80.6,214.6]],11);
  // The paved square is level, the relief below it falls to the west.
  box(1.05,-24,140.5,109.4,24.25,146,gravel);
  // The wing of San Gil carries on the order and cornice of the palace.
  const gil=[[64.9,68],[82.4,68],[82.4,120.4],[61.2,120.4],[61.2,72.7],[64.9,72.7]];
  prism(m,gil,-24,base,rustic); prism(m,gil,base,crown-1.6,granite,tile);
  band(m,gil,order+.9,.9,1.25,trim);
  if(detail) {
    band(m,gil,order,.9,.55,white); band(m,gil,crown-1.7,1.7,.15,white);
    gil.forEach(([x,z],i)=>{
      const [X,Z]=gil[(i+1)%gil.length];
      m.face(white,[x,crown-1.6,z],[X,crown-1.6,Z],[X,crown,Z],[x,crown,z]);
    });
  }
  front(m,82.4,94.2,1,0,52.4); front(m,71.8,120.4,0,1,21.2); front(m,61.2,96.5,-1,0,47.7);
  build([[61.2,120.4],[82.2,120.4],[82.2,150],[61.2,150]],10.5);
  build([[61.2,150],[82.4,149.6],[82.6,213],[81,214],[61.2,214]],11);
  for(const s of sides) {
    const x=s<0?-57.6:58.4, a=s<0?72.6:72.5;
    // Terrace on an open arcade in front of each side.
    box(x,-24,(a+214)/2,s<0?8.4:5.6,24.3,214-a,rustic);
    box(x,.3,(a+214)/2,s<0?8.4:5.6,8.6,214-a,granite);
    box(x,8.9,(a+214)/2,s<0?9:6.2,.5,214-a+.4,trim);
    const p=wall(x-s*(s<0?4.2:2.8),(a+214)/2,-s,0), n=20, w=(214-a)/n;
    for(let i=0;i<n;i++) {
      const u=(i-(n-1)/2)*w;
      if(detail) {
        m.arch(...p(u,.3,.06),-s*Math.PI/2,4.6,7.4,m.night?glow(0x8a6536):door,trim);
        panel(m,p,u+w/2,.3,1,8.6,.25,white);
      } else panel(m,p,u,.3,4.6,7,.06,m.night?glow(0x8a6536):door);
    }
  }
  for(let i=0;i<11;i++)panel(m,wall(82.5,182,1,0),(i-5)*5.4,2.4,1.8,4.6,.15,lit(m,i,1));
  for(let i=0;i<10;i++)panel(m,wall(-81.8,99,-1,0),(i-4.5)*5.8,2.4,1.8,4.6,.2,lit(m,i,1));
  for(let i=0;i<7;i++)panel(m,wall(-80.6,192,-1,0),(i-3)*5.8,2.4,1.8,5,.2,lit(m,i,1));
  // Railing with stone piers and the gate in its middle.
  const rail=wall(0,213);
  for(let i=0;i<=12;i++) {
    const u=-52.5+i*108/12, gate=i===5||i===7;
    box(u,.25,213,gate?1.8:1.1,gate?6.35:3.75,gate?1.8:1.1,trim);
    if(i===12)continue;
    for(const y of [.6,3])panel(m,rail,u+4.5,y,8,.16,0,iron);
    if(detail)for(let k=0;k<8;k++)panel(m,rail,u+1+k,.6,.12,3,0,iron);
  }
}

export function palacioReal(m) {
  m.floodlight(0xffd7a2,(code,x,y)=>[glass,door,iron].includes(code)?.03:[tile,lead,gravel].includes(code)?.12:.34*(1-Math.max(0,y)/70));
  block(m);
  wings(m);
}
