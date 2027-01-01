// New Zealand: the Sky Tower and the War Memorial Museum in Auckland, and the
// gondola terminal above Queenstown. Outlines from OpenStreetMap, sizes from
// the owners and the engineers.
import { edges, outwards } from './landmark-tower-kit.js';
import { glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { column, lot, windows } from './landmark-stonework.js';

// 328 metres. Eight raking legs carry a collar round the concrete shaft of
// twelve metres, which widens again under the pod.
export function skyTower(m) {
  const {detail,night,beam}=m, n=detail?32:12, concrete=0xbfbdb5, joint=0xa5a39b, silver=0xccd3d6, steel=0xaab4b9;
  const glass=(tone=0xbfe4ea)=>night?glow(tone):0x45727b;
  // Shaft, collar and the glass hall between the legs.
  lathe(m,0,0,[[-12,6],[44,6,concrete],[52,6,concrete],[150,6,concrete],[158,7.2,concrete],[165,9.6,joint]],detail?20:9,false);
  lathe(m,0,0,[[20,9.8],[38,8.4,concrete],[46,6.2,concrete],[46.4,6,joint]],detail?24:10,false);
  lathe(m,0,0,[[-12,15.4],[4,15.4,0x8d9292],[14,13,glass(0xe9c98e)],[15,13.4,silver],[20,10.4,0x8d9292]],detail?24:10);
  for(let i=0;i<8;i++) {
    const a=tau*(i+.5)/8,p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    pipe(m,p(19.6,-12),p(8.2,37),1.25,concrete,detail?10:5,1.25);
  }
  // Slots of the stairs climb the shaft on four sides.
  for(let k=0;k<4;k++) {
    const a=tau*k/4+.4,p=wall(6*Math.sin(a),6*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail)for(let y=56;y<150;y+=5.2)panel(m,p,0,y,1.5,3.2,.1,night&&(y*7|0)%3?glow(0xcfe3e6):0x54595a);
    else panel(m,p,0,56,1.1,92,.1,0x74797a);
  }
  // Pod: a cone of plant rooms, four public floors up to the widest deck, and
  // the drum with the dishes.
  lathe(m,0,0,[[159,8],[165,10.3,steel],[172,10.4,silver],[172.6,10.9,0x7f8d93],[178.4,11.2,silver],[179,11.7,steel],[181.6,12.6,glass()],[182.4,13.2,silver],[185,13.9,glass()],[186.4,15.6,silver],[187.4,16.4,silver],[189.6,16.5,glass()],[190.4,16.7,silver],[193.2,16.3,glass()],[194,16.5,silver],[195,15.6,silver],[197.4,15,glass(0xe9d6a8)],[198.4,11.2,silver],[198.6,10.7,steel],[204,10.6,silver],[204.6,11,steel],[205.2,7,steel]],n);
  if(detail)for(let i=0;i<32;i++) {
    const a=tau*i/32,p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    for(const [[r,y],[R,Y]] of [[[11.8,179],[14,185]],[[16.5,187.4],[16.4,193.2]],[[15.7,195],[15.1,197.4]]])beam(p(r,y),p(R,Y),.13,silver);
    if(i%4===0)beam(p(9.8,165),p(16,186.6),.3,silver);
  }
  // Ring of the walk in the open air, held out from the pod by brackets.
  lathe(m,0,0,[[194.5,18.3],[194.6,20,steel],[195,20,silver],[195.1,18.3,silver],[194.5,18.3,steel]],n,false);
  for(let i=0;i<16;i++) { const a=tau*i/16;beam([15.4*Math.sin(a),194.4,15.4*Math.cos(a)],[18.6*Math.sin(a),194.7,18.6*Math.cos(a)],.16,steel); }
  // Lobby between two of the legs.
  prism(m,outwards([[11.2,24.7],[7.4,23.8],[6,20],[11.7,8],[16,9.4],[13.1,18.5],[13.6,22.3]]),-12,8,0x8d9292,0xa5a9a8);
  // Neck, upper deck at 220 metres and the pedestal of the mast.
  lathe(m,0,0,[[205,6.6],[213,6.2,concrete],[214,7.2,silver],[219.4,7.6,silver],[220,7.9,steel],[223.6,7.9,glass()],[224.6,8.1,silver],[225.4,6.4,steel],[228,5.2,silver],[235.4,4.4,silver],[236,3.4,steel]],detail?24:10);
  lathe(m,0,0,[[235.6,2.5],[251,2.2,silver],[251.6,2.9,steel],[252.2,1.8,steel],[270,1.5,silver],[270.6,2.1,steel],[271.2,1.15,steel],[292,.9,silver],[292.4,.55,steel],[327,.25,silver],[328,.1,night?glow(0xff4438):0xb0403a]],detail?10:5);
  if(detail) {
    for(const y of [240,245,257,262])for(let i=0;i<6;i++) { const a=tau*i/6,r=y<252?1.9:1.35;lathe(m,(r+.7)*Math.sin(a),(r+.7)*Math.cos(a),[[y,.55],[y+2.4,.55,0xe2e4e2]],6); }
    for(let y=275;y<290;y+=3)beam([-1.7,y,0],[1.7,y,0],.1,steel);
  }
}

// A temple front of 1929 in Portland stone looks north over the Domain. The
// half-round south end of 1960 closes a court under a copper dome of 2006.
export function aucklandMuseum(m) {
  const {detail,night,box,face}=m, stone=0xd3cdbd, pale=0xe2ddcf, shade=0xaea897, roof=0x9b9a92, dark=0x49525a, warm=0xffdca6;
  m.floodlight(0xffe3b4,(c,x,y)=>.55*Math.max(.3,1-y/60));
  const style={trim:pale,day:dark,warm};
  // Plan without the front, clockwise from the north-west.
  const plan=[[38.7,41.4],[29.1,40.8],[28.1,45.6],[25.2,50.3],[18,56.9],[12.7,59.8],[3.6,63],[-5.4,62.5],[-12.6,59.1],[-22.5,52.3],[-27.2,46.5],[-29.6,40.3],[-39.1,40.2],[-38.6,-43],[38.5,-43]];
  lot(m,plan,-12,14.4,stone,roof,{bay:5,rows:[[2.2,3],[8,3.4]],size:.36,...style,shortest:4});
  edges(outwards(plan),(p,w)=>{ panel(m,p,0,13,w+.5,1.8,.55,pale);panel(m,p,0,-4,w+.4,5,.4,shade); });
  // North range with its slightly raised ends.
  box(0,-12,-52,86.6,26.5,18.6,stone);box(0,13,-52,87.8,1.2,19.8,pale);box(0,14.2,-52,84,1.4,16.4,stone);
  for(const s of sides) {
    const p=wall(s*31,-61.3,0,-1);
    windows(m,p,{w:23,n:5,rows:[[2.2,3.2],[8,3.6]],size:.34,...style});
    windows(m,wall(s*43.3,-52,s,0),{w:17,n:3,rows:[[2.2,3.2],[8,3.6]],size:.34,...style});
    panel(m,p,0,-4,25,4.8,.4,shade);
  }
  // Portico with eight columns in front of a recessed wall, and the attic.
  box(0,-12,-52,37.6,31,19.4,stone);
  box(0,-12,-64.2,39.6,13.6,8,pale);
  panel(m,wall(0,-61.7,0,-1),0,1.6,32,11.8,.06,night?glow(0xb99462):0x8d887b);
  for(const u of [-8.6,0,8.6])panel(m,wall(0,-61.7,0,-1),u,1.6,3,6,.2,night?glow(0xffdca6):0x3c3f42);
  for(let i=0;i<8;i++) {
    const x=-15.05+i*4.3;
    if(detail)column(m,x,1.6,-66,1.05,11.8,pale,pale,14);else box(x,1.6,-66,1.8,11.8,1.8,pale);
  }
  for(const s of sides)box(s*18.1,1.6,-64,3,11.8,6.4,stone);
  box(0,13.4,-64,39.4,2.8,7.4,stone);box(0,16,-64,40.6,.9,8.6,pale);
  box(0,16.9,-57,38.4,2.3,20,stone);box(0,19,-54.5,31,2.6,16.5,stone);box(0,21.4,-54.5,32,.7,17.5,pale);
  for(let j=0;j<(detail?8:3);j++) { const k=detail?8:3;box(0,-12,-68.6-9*j/k,38-.02*j,13.5-7*j/k,9/k+.06,0xc2bdae); }
  if(detail)for(const s of sides) { m.beam([s*12,21.8,-60],[s*12,31,-60],.11,0xe8e8e4); }
  // Undulating dome, 48 metres across, over the south court.
  const n=detail?48:20,rows=detail?7:3,cx=-.4,cz=30.5,copper=[0x8f7358,0x9a7d60,0x846a51];
  const dome=(i,s)=>{
    const a=tau*i/n,r=23.8*Math.cos(s*Math.PI/2),wave=1.5*Math.sin(3*a+.6)*Math.sin(Math.PI*Math.min(1,s*1.15));
    return [cx+r*Math.sin(a),14.8+6.6*Math.sin(s*Math.PI/2)**.9+wave*(1-s),cz+r*Math.cos(a)];
  };
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const s=j/rows,t=(j+1)/rows,band=j>=rows/2;
    const c=band?night?glow(0x8fb7b2):0x6f8d8f:copper[(i+j)%3];
    if(j===rows-1)face(c,dome(i,s),dome(i+1,s),dome(i,1));else face(c,dome(i,s),dome(i+1,s),dome(i+1,t),dome(i,t));
  }
  lathe(m,cx,cz,[[14,24.4],[15,24.4,night?glow(0xa7c5bf):0x7f9496],[15.1,23.4,0x8f7358]],n,false);
  // Entrance in the south under a canopy which follows the curve.
  prism(m,outwards([[-17.8,61],[-12.3,59],[-5.4,62.3],[3.6,62.8],[12.5,59.6],[16.5,61.2],[19.4,67],[14.1,69.8],[9.8,71.2],[4.5,72.1],[-5.5,72],[-14.6,69.5],[-21.2,66.6]]),3.9,4.5,0x7c6450,0x8f7358);
  for(const [x,z] of [[-17,66.5],[-10,69.5],[-3.5,71],[3.5,71],[9.5,69.8],[16,67]])box(x,-12,z,.5,16,.5,0x7c6450);
}

// The upper terminal of the gondola on Bob's Peak, 450 metres above the lake.
// Long low roofs follow the edge of the hill, with glass towards the view.
export function skylineQueenstown(m) {
  const {detail,night,box,face,beam}=m, wood=0x8a684a, steel=0x5d666b, roof=0x737c7f, stone=0x8b857a, glass=night?glow(0xf0cf92):0x55707d;
  // Terrace wing of restaurants in the south, main building in the north-east.
  const wing=outwards([[20.3,-9.8],[38.4,-17.3],[57.5,26],[27.9,35.1],[11.7,37.7],[1.4,37.7],[-14.1,34.1],[-44.8,-4.4],[-59.1,-23.7],[-40.6,-20.6],[-30.6,-4.8],[-3.7,.1],[10.2,.1],[21.1,-3.6]]);
  // The model stands 20 m above its base and is sunk as far (sinkM), so that
  // the storeys down the slope are not drawn out with the foundation.
  const U=20;
  prism(m,wing,-12,U+8.2,stone,roof);
  edges(wing,(p,w)=>{
    if(w<3)return;
    // Storeys down the slope: the hill falls 24 metres under the east corner.
    if(detail||w>9)for(let y=U-3.6;y>-4;y-=detail?4:8)panel(m,p,0,y,w-.8,detail?2.7:4,.14,night?glow(0x8a744f):glass);
    panel(m,p,0,U+.5,w-.8,3,.14,glass);panel(m,p,0,U+4.5,w-.8,3,.14,glass);
    if(detail)panel(m,p,0,U+3.5,w,.8,.5,wood);panel(m,p,0,U+7.6,w+.6,1,.45,steel);
    if(detail)for(let i=0;i<=Math.round(w/3.2);i++)panel(m,p,(i/Math.round(w/3.2)-.5)*(w-.8),-3.4,.28,U+10.9,.3,steel);
  });
  // Raised hall with a pitched roof over the middle of the building.
  const at=(u,v,y)=>[30+.92*u-.39*v,U+y,10+.39*u+.92*v];
  const ring=(u,v,y)=>[at(-u,v,y),at(u,v,y),at(u,-v,y),at(-u,-v,y)];
  m.skin(ring(11,15,8),ring(11,15,11.4),glass);
  const e=ring(12.6,17,11.4),r0=at(0,-17,15.2),r1=at(0,17,15.2);
  face(0x646e72,e[1],e[2],r0,r1);face(0x646e72,e[3],e[0],r1,r0);face(wood,e[0],e[1],r1);face(wood,e[2],e[3],r0);
  // Gondola station at the head of the line from the town, open to the south-east.
  const st=outwards([[-53,-15.4],[-44.8,-4.4],[-58.9,6.2],[-78.7,-19.9],[-75.1,-30.9],[-63.5,-29.9]]);
  prism(m,st,-12,U+7.4,0x777e80,0x8d9698);
  edges(st,(p,w)=>{ if(w>4){panel(m,p,0,U+.6,w-1.4,4.4,.14,glass);panel(m,p,0,U+6.6,w+.5,1.1,.45,steel);} });
  if(detail)for(const [x,z] of [[38,-4],[45,12],[-8,22],[8,26]])box(x,U+8.2,z,3.4,1.3,2.6,0x9aa1a2);
  // Two small stores beside the terminal, one of them down the slope.
  prism(m,outwards([[38.9,-21],[47.7,-24.7],[48.7,-22.4],[39.6,-19]]),-12,U+4,stone,roof);
  prism(m,outwards([[54,6],[60.8,2.1],[62.1,4],[54.6,8]]),-12,U-8,stone,roof);
  // Lookout deck along the view.
  const deck=outwards([[-14.1,34.1],[-44.8,-4.4],[-50,-.2],[-18,40]]);
  prism(m,deck,-12,U+.5,stone,0x9c8a70);
  if(detail)edges(deck,(p,w)=>{ beam(p(-w/2,U+1.6,0),p(w/2,U+1.6,0),.06,0xc8cfd0); });
}
