// Landmarks south of the Sahara: Lagos, Nairobi, Johannesburg, Cape Town,
// Yamoussoukro and Dakar.
import { glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { domeCap, ogive } from './landmark-ottoman.js';
import { block, curtain, edges, outwards, rect } from './landmark-tower-kit.js';

const beacon=m=>m.night?glow(0xff3a28):0xd8dad8;

// NECOM House on the Marina: a slab of 32 storeys with ends of clay tile, and
// before its south face a round shaft that carries the platforms and the mast.
export function necom(m) {
  const {detail}=m,wallc=0xcfcbc2,clay=0xb8744c;
  const slab={wall:wallc,roof:0x8e8a80,glass:[0x55636a,0x4c5a61],floor:3.4,sill:.44,band:0xc9c5bb,bay:3.5,open:.8,pier:0xd9d5cb,deep:.5,lit:.13,blind:0x8a918f,far:2};
  // Podium of the exchange around the foot, open to the lagoon side.
  block(m,[[-20.7,-9],[21.2,-9],[20.9,-54],[-5.8,-54],[-6,-64.8],[-20.4,-64.8]],-6,8,{...slab,floor:3.7,lit:.2,foot:0},3);
  block(m,rect(-20,20,-8.6,8.6),-6,109,{...slab,foot:9},1);
  // The end walls stand proud of the roof between white fins.
  for(const s of sides) {
    m.box(s*20.4,-6,0,1.2,116,12.6,clay);
    for(const z of [-7.7,7.7])m.box(s*20.4,-6,z,1.6,119,3.1,wallc);
  }
  m.box(-8,109,0,16,4.5,11,0xaaa69c);
  // The shaft, its two platforms and the lattice of the mast.
  lathe(m,5,8.4,[[-6,4.1],[112,4.1,clay],[113.4,6.6,clay],[118,6.6,clay],[118,4.6,0x8f5a3c],[121.4,4.6,clay],[122.6,6.4,clay],[123.6,6.4,clay],[123.6,1,0x8f5a3c]],detail?24:10);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,u=5+5.9*Math.sin(a),v=8.4+5.9*Math.cos(a);
    lathe(m,u,v,[[123.6,.2],[124.6,.2,0x9aa0a0],[125,.9,0xe4e4de]],6);
  }
  const at=(k,y,q)=>{const a=(k+.5)*tau/4;return [5+q*Math.sin(a),y,8.4+q*Math.cos(a)];};
  for(let k=0;k<4;k++) {
    m.beam(at(k,123.6,2.5),at(k,155,2),detail?.24:.5,0xa8aaa6);
    if(detail)for(let j=0;j<7;j++)m.beam(at(k,124+j*4.4,2.5-j*.07),at(k+1,128.4+j*4.4,2.4-j*.07),.15,0xc2c4c0);
  }
  lathe(m,5,8.4,[[155,2.4],[155.6,2.4,0xa8aaa6],[155.6,.35,0xa8aaa6],[160,.2,beacon(m)]],detail?8:5);
}

// The National Theatre at Iganmu: a drum of leaning white ribs under a roof
// that swings up like the peak of a cap, on a podium of four curved lobes.
// Its model is the Palace of Culture and Sports in Varna.
export function nationalTheatre(m) {
  const {detail,night,face}=m,white=0xe4e1d8,grey=0xb4b0a6,roof=0xd6d0c0,pane=night?glow(0xe2b266):0x353d42,n=detail?36:14;
  m.floodlight(0xffe8c4,(code,x,y)=>.55);
  // Podium: four lobes with glazed ground floors, then the terrace.
  const lobes=outwards([[62,-12.8],[93.4,-11.7],[92.2,3.8],[88,19.2],[81.5,32.8],[71.4,46.8],[61.5,56.8],[41.4,32.8],[31.9,39.3],[20.7,44.6],[7,47.6],[9.2,78.2],[-4.2,78.2],[-17.3,77.6],[-30.9,74.7],[-44.5,68.7],[-55.2,61.6],[-64,53.9],
    [-42.8,30.4],[-52.2,18.6],[-57.6,6.1],[-61.1,-6.9],[-60,-18.8],[-91.2,-17.8],[-87.6,-41.3],[-82.3,-54.3],[-75.2,-66.8],[-66.4,-77.8],[-58.8,-85.4],[-38,-62.6],[-22.6,-73.3],[-4.2,-76.9],[-6.4,-107.5],[5.8,-107.5],[18.3,-105.7],[31.9,-102.1],[45,-95.6],[56.7,-88.5],[64.3,-81.5],[43.2,-59.7],[51.5,-50.2],[58,-38.3],[61,-25.9]]);
  prism(m,lobes,-10,5.6,grey,white);
  edges(lobes,(p,w)=>{if(detail||w>20)panel(m,p,0,1,w-1.4,3.4,.1,pane);});
  lathe(m,0,0,[[5.6,51],[9,50.6,pane],[9,52.4,white],[10,52.4,white]],detail?48:14);
  // The rim: lowest at two flanks, high over the entrance and at the back.
  const lift=i=>{const a=i*tau/n-1.1;return 24.2+3.8*Math.cos(2*a)+2.1*Math.cos(a);};
  const at=(i,r,y)=>[r*Math.sin(i*tau/n),y,r*Math.cos(i*tau/n)],R=y=>42.7+(y-10)*.3;
  for(let i=0;i<n;i++) {
    const k=i+1,h=lift(i),H=lift(k),strip=(y0,y1,Y0,Y1,d,c)=>face(c,at(i,R(y0)+d,y0),at(k,R(Y0)+d,Y0),at(k,R(Y1)+d,Y1),at(i,R(y1)+d,y1));
    strip(10,h,10,H,-1.2,pane);
    if(detail){strip(13.4,14.6,13.4,14.6,-.7,white);strip(17.6,18.8,17.6,18.8,-.7,white);}
    strip(h-1.2,h,H-1.2,H,-.6,white);
    // Roof: a white dish hung from the rim.
    face(roof,at(i,R(h)-.6,h),at(k,R(H)-.6,H),at(k,24,23.4+(H-24.6)*.42),at(i,24,23.4+(h-24.6)*.42));
    face(i%2?roof:0xcdc6b5,at(i,24,23.4+(h-24.6)*.42),at(k,24,23.4+(H-24.6)*.42),[0,23,0]);
    m.beam(at(i,R(10)+.2,9.8),at(i,R(h)+.5,h+(detail?.9:.4)),detail?.62:.9,white);
  }
}

// KICC, 1973: a round tower of 28 storeys, a ledge of concrete at every floor,
// under the wide dish of the revolving restaurant, the
// closed lotus of the amphitheatre beside it over the congress halls.
export function kicc(m) {
  const {detail,night,face}=m,clay=0xa3735c,pale=0xbd947c,deck=0x8f7464,pane=night?glow(0xf0cb8c):0x3f464a,n=detail?32:12;
  m.floodlight(0xffd0a0,(code,x,y)=>.36);
  const s={wall:clay,roof:deck,glass:[0x3d4549],floor:4.4,sill:.42,band:pale,bay:4.6,open:.62,pier:clay,deep:.5,lit:.22,far:3,blind:0x6f6a64};
  block(m,[[-67.1,-18.8],[22.8,-17.9],[33.9,-16.2],[34.6,-67.4],[70.3,-66.6],[68.5,32.9],[53.8,32.8],[51.5,21.6],[38.5,20.9],[38,14],[22.8,13.6],[22.7,18.9],[-67.7,17.7]],-6,10,{...s,foot:0},1);
  block(m,rect(37.5,67,-52,18),10,17.5,{...s,floor:7.5,bay:7},4);
  // Shaft: ledges between the windows, a sixth of the rooms lit at night.
  const R=11.6,floors=detail?26:13,h=93/floors;
  lathe(m,0,0,[[-6,R-.5],[10,R-.5,clay],[103,R-.5,detail?0x3b4145:0x6d5a50]],n,false);
  for(let j=0;j<floors;j++) {
    const y=10+j*h;
    lathe(m,0,0,[[y,R-.4],[y,R+.35,clay],[y+h*.44,R+.35,pale],[y+h*.44,R-.4,clay]],n,false);
  }
  for(let i=0;i<n;i++) {
    const b=(i+.5)*tau/n,q=wall(0,0,Math.sin(b),Math.cos(b)),d=(R-.5)*Math.cos(tau/n/2)+.05;
    for(let j=0;j<floors;j++)if((Math.imul(i*37+j*101+5,0x9e3779b1)>>>16)%6===0)panel(m,q,0,10+j*h+h*.46,R*tau/n*.62,h*.5,d,night?pane:0x59626a);
  }
  // Crown: a glazed floor under the dish, its ribs seen from below.
  const brown=0x5a4a40;
  lathe(m,0,0,[[97.5,R],[97.5,12.4,clay],[98.6,12.4,pale],[98.6,11.8,clay],[100.6,11.8,pane],[100.6,12.2,brown],[103.6,15.4,brown],[105,15.6,0x6f5d50],[105,14.6,brown],[103.2,11.4,deck]],n,true);
  if(detail)for(let i=0;i<16;i++){const a=i*tau/16,u=Math.sin(a),v=Math.cos(a);m.beam([12.3*u,100.7,12.3*v],[15.5*u,103.8,15.5*v],.22,0x7d6a5c);}
  // Amphitheatre: a cone that opens upwards inside an upturned shell.
  const e=detail?22:11,x=-47.8;
  lathe(m,x,0,[[10,15.2],[12.4,17,clay],[13.4,17,pale],[14,16.2,pane],[25.2,5.6,0x7d8084],[25.6,5.9,pale],[26.4,5.9,pale],[31.5,.4,0x7d8084]],e);
  if(detail)for(let i=0;i<e;i++) {
    const a=i*tau/e,u=Math.sin(a),v=Math.cos(a);
    m.beam([x+16.9*u,13.6,16.9*v],[x+5.7*u,25.6,5.7*v],.3,pale);
  }
}

// Hillbrow Tower, 1971: 269 m, a shaft with six closed floors of dishes.
export function hillbrow(m) {
  const {detail,night}=m,con=0xc9c4b8,shade=0xa8a296,pane=night?glow(0xf1cf90):0x4b565c,n=detail?28:10;
  m.floodlight(0xffe0b0,(code,x,y)=>.5-.001*y);
  block(m,[[-13.2,-3.2],[11.2,-6.2],[13.4,13.7],[-10.9,16.7]],-6,6,{wall:0x9d9a90,roof:0x85827a,glass:[0x56646b],floor:3,sill:.4,band:0xb0aca0,bay:3.4,lit:.2,far:2},1);
  m.box(-13.2,-6,13.2,3.2,13,7.2,0x9d9a90); // the stair on the south-west corner
  lathe(m,0,0,[[-6,8],[6,7.6,con],[60,6.9,con],[120,6.4,con],[180,6.3,con],[180,8,con]],n,false);
  // Slits of the lift shaft.
  if(detail)for(let j=0;j<24;j++)for(const a of [.5,.5+Math.PI])panel(m,wall(0,0,Math.sin(a),Math.cos(a)),0,14+j*6.8,.9,2.6,7.62-.0072*(14+j*6.8),pane);
  lathe(m,0,0,[[180,6.3],[182,9.9,con],[207,9.9,detail?shade:0xb5afa3],[207,6,con],[212,6,con]],n,false);
  const discs=detail?[[182,10.6],[186.4,10.6],[190.8,10.6],[195.2,10.6],[199.6,10.6],[204,10.6]]:[[184,10.6],[196,10.6]];
  for(const [y,r] of discs)lathe(m,0,0,[[y,r-.8],[y,r+.5,con],[y+1.1,r+.5,con],[y+1.1,r-.8,con]],n,false);
  if(detail)for(let j=0;j<5;j++)for(let i=0;i<9;i++)if((i*5+j*3)%7<4) {
    const a=(i+j*.4)*tau/9,p=wall(0,0,Math.sin(a),Math.cos(a));
    panel(m,p,0,183.3+j*4.4,2.6,2.6,10.6,0xe6e6e0);
  }
  // Public floors with the revolving restaurant, and the top deck.
  lathe(m,0,0,[[210,7],[212,15.1,con],[213,15.1,con],[213,11.5,con],[216,11.5,pane],[216,15.1,con],[217.4,15.1,con],[217.4,11.5,con],[221,11.5,pane],[221,15.1,con],[222.4,15.1,con],[222.4,11.2,con],[226,11.2,con],[226,6,con],[233,5.9,con]],n);
  if(detail)for(let i=0;i<14;i++){const a=i*tau/14;m.beam([14.6*Math.sin(a),212.5,14.6*Math.cos(a)],[14.6*Math.sin(a),222,14.6*Math.cos(a)],.28,con);}
  const red=0xb8443a,white=0xe4e3dc;
  lathe(m,0,0,[[233,1.6],[240,1.5,red],[247,1.3,white],[254,1.1,red],[261,.8,white],[269,.3,beacon(m)]],detail?8:5);
}

// Ponte City, 1975: 54 storeys around an open core, half enclosed by the
// nine floors of shops and parking.
export function ponte(m) {
  const {detail,night,face}=m,con=0xb0aba0,shade=0x8a857b,glass=[0x59656b,0x4e5a60],n=detail?32:14;
  const ring=(r,y)=>Array.from({length:n},(_,i)=>[r*Math.sin(i*tau/n),y,r*Math.cos(i*tau/n)]);
  const R=21.6,r=14.7,top=165;
  const outer=ring(R,-6),high=ring(R,top),lip=ring(r,top),low=ring(r,2);
  m.skin(outer,high,con,false);m.skin(high,lip,con,false);m.skin(lip,low,0x716c63,false);
  face(0x5b574f,...[0,1,2].map(k=>low[Math.floor(k*n/3)]));
  for(let i=2;i<n;i++)face(0x5b574f,low[0],low[i-1],low[i]);
  // Balconies and windows in bays between the fins.
  const plan=outwards(outer.map(([x,,z])=>[x,z]));
  edges(plan,(p,w,i)=>curtain(m,p,w,9,157,{glass,floor:detail?2.9:3.4,sill:.4,band:con,bay:w/2,open:.7,pier:shade,deep:.4,lit:.2,far:2,blank:1,blind:0x8f9290},i));
  if(detail)for(let i=0;i<n;i+=4) {
    const a=i*tau/n;
    m.box((R+.4)*Math.sin(a),-6,(R+.4)*Math.cos(a),1.5,163,1.5,con);
  }
  block(m,[[-40.5,27.8],[-.2,24.1],[11,19],[17.6,12],[20.8,3.1],[20.2,-6.5],[12.1,-17.4],[-1.4,-21],[-1,-39.3],[5.1,-39.3],[12,-38.2],[18.3,-36.1],[24.2,-32.9],[29.4,-28.7],[33.6,-23.4],[36.8,-17],[39,-10.2],[40,-3.3],[40,4.1],[38.4,11],[31.6,23.2],[20.4,32.7],[14,35.4],[7.3,36.9],[-39.6,41.6]],-8,27,
    {wall:0xa39c8f,roof:0x7f7a70,glass:[0x4b5357,0x555c5f],floor:3,sill:.42,band:0xb5ae9f,bay:5,open:.9,pier:con,deep:.4,lit:.12,far:3,foot:0},9);
  // The sign around the crown, lit red.
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n,p=wall(0,0,Math.sin(a),Math.cos(a)),w=2*R*Math.sin(tau/n/2);
    panel(m,p,0,157,w*1.03,8,R*Math.cos(tau/n/2)+.5,night?glow(0xd23a34):0xb5352f);
  }
  m.skin(ring(R-.6,top),ring(R-1,173).map(p=>p),shade,false);m.skin(ring(R-1,173),ring(R-3.4,173),con,false);m.skin(ring(R-3.4,173),ring(R-3.6,top),shade,false);
}

// Cape Town Stadium, 2009. The glazed roof is a saddle, so that the facade is
// lowest at the ends of the pitch.
export function capeTownStadium(m) {
  const {detail,night,face}=m,skin=[0xd6dadb,0xc9cfd2,0xdfe2e2],n=detail?72:28;
  m.floodlight(0xe8eefc,(code,x,y)=>.62);
  const at=(i,a,b,y)=>{const t=i*tau/n;return [a*Math.sin(t),y,b*Math.cos(t)];};
  const wave=i=>Math.cos(2*i*tau/n);
  // Ramps and glass at the foot, then the membrane that leans out and in.
  const rows=[[121,132,-10,0],[121,132,7.5,0],[126,137,8.5,0],[130.2,141,20,-1.5],[129.4,140.2,31,-4.6],[124.4,135.4,41.6,-6.2],[118.5,129.2,44.5,-6]];
  for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++) {
    const [a,b,y,h]=rows[j-1],[A,B,Y,H]=rows[j],k=(i+1)%n;
    const c=j===1?i%3?night?glow(0xd9b57a):0x6f787b:0xa7a9a4:j===2?0x9da2a3:skin[(i*(j%2?1:2)+j)%3];
    face(c,at(i,a,b,y+h*wave(i)),at(k,a,b,y+h*wave(k)),at(k,A,B,Y+H*wave(k)),at(i,A,B,Y+H*wave(i)));
  }
  // Glass roof down to the inner ring, its trusses and the lamps.
  const hole=[52,74.5];
  for(let i=0;i<n;i++) {
    const k=(i+1)%n,o=(q,e)=>at(q,118.5+(hole[0]-118.5)*e,129.2+(hole[1]-129.2)*e,44.5-6*(1-e)*wave(q)-3.5*e-1.5*e*wave(q));
    face(0xaebcc2,o(i,0),o(k,0),o(k,.72),o(i,.72));
    face(0xd4dcde,o(i,.72),o(k,.72),o(k,1),o(i,1));
    // Underside, seen across the pitch.
    if(detail||i%2===0){const g=detail?k:(i+2)%n,d=p=>[p[0],p[1]-3,p[2]];face(0x8e989c,d(o(i,1)),d(o(g,1)),d(o(g,.05)),d(o(i,.05)));face(night?glow(0xf5f2e4):0xe6eaea,d(o(g,1)),d(o(i,1)),o(i,1),o(g,1));}
    if(detail)m.beam(o(i,0),o(i,1),.5,0xeef0ef);
  }
  // Three tiers of seats and the pitch, level above the slope of the common.
  const turf=10.3;
  const tiers=[[47,69,11.4,64,86,17,0x8f9ba5],[66,88,18.6,84,106,25.6,0xa9b1b6],[86,108,27.2,110,120.5,36.6,0x97a2ab]];
  let last;
  for(const [a,b,y,A,B,Y,c] of tiers) {
    for(let i=0;i<n;i++) {
      const k=(i+1)%n;
      face(i%5?c:0xc3c8c9,at(i,a,b,y),at(i,A,B,Y),at(k,A,B,Y),at(k,a,b,y));
      if(last)face(0x74797b,at(i,last[0],last[1],last[2]),at(i,a,b,y),at(k,a,b,y),at(k,last[0],last[1],last[2]));
      else face(0x9ea3a2,at(i,a,b,turf),at(i,a,b,y),at(k,a,b,y),at(k,a,b,turf));
    }
    last=[A,B,Y];
  }
  const green=[0x4f7f3a,0x5a8a42];
  for(let i=0;i<n;i++)face(0x5f7a4a,[0,turf,0],at(i,47,69,turf),at((i+1)%n,47,69,turf));
  const strips=detail?10:4;
  for(let j=0;j<strips;j++){const z=-52.5+(j+.5)*105/strips;face(green[j%2],...m.rect(0,turf+.18,z,68,105/strips));}
  if(detail){const w=0xeef2ea;for(const z of [-52.4,0,52.4])face(w,...m.rect(0,turf+.3,z,68,.5));for(const s of sides)face(w,...m.rect(s*33.8,turf+.3,0,.5,105));}
}

// The red clock tower of the port captain, 1882, at the Cut.
export function clockTower(m) {
  const {detail,night,box}=m,red=0xa8352c,white=0xece6d8,slate=0x5c6468,pane=night?glow(0xffd790):0x3a4448;
  m.floodlight(0xffdcb0,(code,x,y)=>.5);
  const n=8,turn=tau/16,ring=(r,y)=>Array.from({length:n},(_,i)=>[r*Math.sin(i*tau/n+turn),y,r*Math.cos(i*tau/n+turn)]);
  const tier=(r,y,R,Y,c,cap=false)=>m.skin(ring(r,y),ring(R,Y),c,cap);
  tier(5.3,-5,5.3,.8,0x8b8a84,true);tier(4.9,.8,4.7,6.4,red);tier(5.2,6.4,5.2,6.9,white,true);tier(4.2,6.9,4.1,12.2,red);tier(4.6,12.2,4.6,12.7,white,true);
  tier(3.7,12.7,3.6,17.6,red);tier(4.3,17.6,4.3,18.2,white,true);tier(3.9,18.2,1.1,22.6,slate);
  for(let i=0;i<n;i++) {
    const a=i*tau/n,c=Math.cos(tau/16),p=wall(0,0,Math.sin(a),Math.cos(a));
    if(!detail) {
      if(i%2===0)panel(m,p,0,13.8,2.3,2.6,3.76*c,night?glow(0xfff2d0):0xf7f4ea);
      continue;
    }
    ogive(m,p,0,8,1.3,3,4.17*c,white);ogive(m,p,0,8.2,.9,2.5,4.2*c,pane);
    if(i%2)ogive(m,p,0,1.4,1.7,3.8,4.88*c,i===1?0x4a2f28:pane);
    // Four dials in white surrounds.
    if(i%2===0) {
      panel(m,p,0,13.5,2.5,3.2,3.72*c,white);panel(m,p,0,14,2,2.2,3.78*c,night?glow(0xfff2d0):0xf7f4ea);
      panel(m,p,0,15,.13,.95,3.84*c,0x26282a);panel(m,p,.3,15,.65,.13,3.84*c,0x26282a);
    } else ogive(m,p,0,13.6,1.1,2.6,3.72*c,pane);
    const u=Math.sin(a+turn),v=Math.cos(a+turn);
    for(const [r,y,R,Y] of [[4.95,.9,4.75,6.3],[4.25,7,4.15,12.1],[3.75,12.8,3.65,17.5]])m.beam([r*u,y,r*v],[R*u,Y,R*v],.17,white);
  }
  lathe(m,0,0,[[22.4,1.1],[24,1.1,white],[24,1.4,slate],[25.8,.2,slate],[27.6,.06,night?glow(0xffd679):0xc9a14a]],detail?8:4);
}

// The two arms of the forecourt in Yamoussoukro: [inner edge, outer edge,
// pavilions], 26 m columns under an open gallery roof.
const arms=[
  [[[-44.8,-152.1],[-78.2,-165.2],[-87.6,-170.5],[-101.2,-180.4],[-107.3,-187.1],[-115.7,-200],[-121,-216.8],[-121.8,-234.3],[-119.6,-243.3],[-110,-260.7],[-97.5,-273.1],[-80.5,-280.6],[-57.1,-287.7]],
    [[-49.6,-139.5],[-84.5,-153.8],[-93.3,-158.1],[-110.5,-170.6],[-117.5,-178.9],[-127.5,-194.3],[-134.1,-214.5],[-135.4,-224.8],[-135.2,-235.9],[-132.2,-248.1],[-120.7,-268.1],[-105.5,-284.2],[-94,-290.4],[-60.8,-300.7]],[[-85.5,-162.3],[-77.8,-288.6]]],
  [[[42.4,-151.9],[77.6,-166.9],[94,-175.3],[100.4,-181.9],[109.2,-194.8],[115.9,-211.3],[117.2,-228.7],[115.2,-237.8],[106.1,-255.2],[93.9,-268.6],[80.6,-275.8],[54.4,-284.9]],
    [[46.9,-138.7],[80.7,-151.5],[90.6,-156.7],[102.7,-165.4],[115.7,-179.4],[121.4,-188.4],[128.9,-208.1],[130.4,-229.7],[127.9,-242],[117.2,-263.2],[110.5,-270.9],[102.1,-279],[81.3,-290.7],[58.8,-297.2]],[[82.5,-159.6],[77.7,-283.2]]],
];
function colonnade(m,{stone,pale,tin,gold}) {
  const {detail}=m,step=detail?9.2:21;
  for(const [inner,outer,pavilions] of arms) {
    const ring=[...inner,...outer.slice().reverse()];
    prism(m,ring,-9,.8,0xb4a48d);
    prism(m,ring,26,33,pale,0xb7a58c);
    for(const [line,turn] of [[inner,-1],[outer,1]]) {
      let next=2.2;
      for(let i=1;i<line.length;i++) {
        const [x,z]=line[i-1],[X,Z]=line[i],w=Math.hypot(X-x,Z-z),u=(X-x)/w,v=(Z-z)/w;
        // Step in from the edge, towards the middle of the gallery.
        const side=Math.sign((-v)*(0-x)+u*(-222-z))*turn;
        for(;next<w;next+=step) {
          const a=x+u*next-v*side*1.9,b=z+v*next+u*side*1.9;
          lathe(m,a,b,detail?[[.8,1.6],[24,1.3,stone],[26,1.9,pale]]:[[.8,1.5],[26,1.5,stone]],detail?5:3,false);
        }
        next-=w;
      }
    }
    for(const [x,z] of pavilions) {
      const n=detail?8:6;
      lathe(m,x,z,[[-9,7.4],[34,7.4,stone],[34,8.2,pale],[36,8.2,pale],[36,6.6,stone],[39,6.6,stone]],n,false);
      domeCap(m,x,39,z,6.8,6.6,detail?12:6,detail?3:2,tin,null,0);
      m.box(x,45.4,z,.5,4.6,.5,gold);
      if(detail)m.box(x,48,z,2.4,.5,.5,gold);
    }
  }
}

// Our Lady of Peace in Yamoussoukro, 1989: the plan of a Greek cross under
// the widest of church domes. To the north-north-east (-Z) two curved galleries
// of columns with domed corner pavilions close the forecourt.
export function yamoussoukro(m) {
  const {detail,night,box}=m,stone=0xc9b295,pale=0xd8c5aa,tin=0xc6d2d6,rib=0x93a3aa,gold=night?glow(0xffcf6a):0xb98a45,pane=night?glow(0x86a7e0):0x3c4a63;
  m.floodlight(0xffe2b4,(code,x,y)=>.55-.0022*y);
  colonnade(m,{stone,pale,tin,gold});
  const cross=[[-76.9,29.3],[-57.5,29.8],[-57.5,42.3],[-41.2,42.6],[-41.3,58.8],[-31.2,58.9],[-31.5,83.2],[27.6,83.5],[27.8,58.2],[40.6,58.2],[40.7,40.8],[56,41],[56.1,25.8],[74.9,26],[75.2,-31],[56.4,-31.1],[56.5,-43.3],[41,-43.4],[41.1,-59.2],[29.6,-59.2],[30,-123.6],[-30,-123.9],[-30.4,-57.7],[-40.9,-57.7],[-41,-41.8],[-56.5,-41.9],[-56.6,-29.8],[-76.5,-29.9]];
  prism(m,cross,-5,3,0xb4a48d);
  prism(m,cross,26,34.5,pale,0xb7a58c);
  // Doric columns stand under the entablature; a dark hall behind them.
  const ring=outwards(cross);
  const post=(x,z)=>{if(detail)lathe(m,x,z,[[3,1.75],[24.2,1.4,stone],[24.4,2,pale],[26,2.1,pale]],8,false);else lathe(m,x,z,[[3,1.7],[26,1.7,stone]],4,false);};
  edges(ring,(p,w)=>{
    const c=Math.max(1,Math.round(w/(detail?7.6:15)));
    for(let j=0;j<=c;j++){if(j===c&&w<30)continue;const [x,,z]=p((j/c-.5)*(w-4),0,-2.2);post(x,z);}
    if(detail)panel(m,p,0,28.4,w-.4,.6,.2,stone);
  });
  lathe(m,0,0,[[2,44],[26,44,detail?0x8d7c68:0x877765]],detail?48:20,false);
  const k=detail?24:12;
  for(let i=0;i<k;i++){const a=(i+.5)*tau/k;ogive(m,wall(0,0,Math.sin(a),Math.cos(a)),0,4,7.2,20,44*Math.cos(tau/(detail?96:40))+.25,pane);}
  // Drum with paired columns and tall windows, then the dome with its ribs.
  const n=detail?48:20;
  lathe(m,0,0,[[34.5,49],[38,49,pale],[38,46.2,stone],[56,46.2,stone],[56,49,pale],[60,49,pale],[60,45.6,pale]],n,false);
  for(let i=0;i<k;i++) {
    const a=i*tau/k,p=wall(0,0,Math.sin(a),Math.cos(a)),d=46.2*Math.cos(tau/n/2);
    if(i%2===0)ogive(m,p,0,39,6.4,14.6,d+.3,pane);
    else if(detail)for(const s of sides)lathe(m,(47.4)*Math.sin(a+s*.03),47.4*Math.cos(a+s*.03),[[38,1.1],[56,1,pale]],6,false);
  }
  const prof=[[60,45.4],[72,44.2],[84,40.6],[95,34.9],[104,28],[111,20.6],[116.4,12.6],[118.6,8]];
  lathe(m,0,0,prof.map(([y,r])=>[y,r,tin]),n);
  if(detail)for(let i=0;i<k;i++)for(let j=1;j<prof.length;j++) {
    const a=i*tau/k,u=Math.sin(a),v=Math.cos(a),[y,r]=prof[j-1],[Y,R]=prof[j];
    m.beam([r*u,y,r*v],[R*u,Y,R*v],.42,rib);
    if(i%2&&(j===2||j===4)){const b=a,q=(r+R)/2,h=(y+Y)/2;m.box(q*Math.sin(b),h-1.5,q*Math.cos(b),3,3,3,pale);}
  }
  // Gilded lantern, orb and cross, 158 m above the forecourt.
  lathe(m,0,0,[[118,9.6],[120.5,10.4,gold],[123,8.6,gold],[124.4,5.4,gold]],detail?20:8);
  for(let i=0;i<8;i++){if(!detail&&i%2)continue;const a=i*tau/8;m.beam([4*Math.sin(a),124,4*Math.cos(a)],[4*Math.sin(a),138.5,4*Math.cos(a)],.6,gold);}
  lathe(m,0,0,[[138.4,4.6],[139.6,5.4,gold],[140.4,4.4,gold],[143,4.9,gold],[145.6,3.6,gold],[147.4,1,gold],[148.4,.6,gold]],detail?14:6);
  box(0,148.3,0,.9,9.7,.9,gold);box(0,153.4,0,5.6,.9,.9,gold);
}

// Monument de la Renaissance africaine, Dakar, 2010: bronze figures of 50 m
// that rise from a crag on the summit of the Mamelles and face the ocean to
// the north-west (-Z).
export function renaissance(m) {
  const {detail}=m,bronze=[0x9a6a44,0x8a5d3b,0xa87650],rock=[0x6f5544,0x7d6350,0x654c3d];
  m.floodlight(0xffca8c,(code,x,y)=>.9);
  const n=detail?14:5;
  // A limb or a torso: rings of radius r (across) and s (deep) along a spine.
  const limb=(points,tint=0,cap=true)=>{
    const rings=points.map(([x,y,z,r,s=r])=>Array.from({length:n},(_,i)=>{const a=i*tau/n;return [x+r*Math.sin(a),y,z+s*Math.cos(a)];}));
    for(let j=1;j<rings.length;j++)m.skin(rings[j-1],rings[j],bronze[(tint+j)%3],cap&&j===rings.length-1);
  };
  const arm=(points,tint)=>{for(let j=1;j<points.length;j++)pipe(m,points[j-1].slice(0,3),points[j].slice(0,3),points[j-1][3],bronze[(tint+j)%3],detail?8:5,points[j][3]);};
  // The crag, broken into ledges, with the slab behind the man.
  const k=detail?15:8,crag=(y,r,x=0,z=0)=>Array.from({length:k},(_,i)=>{const a=i*tau/k,q=r*(1+.16*Math.sin(i*2.7+y*.12)+.09*Math.sin(i*5.1-y*.2));return [x+q*Math.sin(a),y,z+q*.8*Math.cos(a)];});
  const ledges=[crag(-10,24,1,2),crag(0,18,1,2),crag(4,14.6,.4,2),crag(9,11,-.6,1.8),crag(14.5,8.2,-1.2,1.6),crag(20,5.2,-1.2,1.4)];
  for(let j=1;j<ledges.length;j++)m.skin(ledges[j-1],ledges[j],rock[j%3],j===ledges.length-1);
  m.skin([[-13,-10,9],[6,-10,9.4],[5.6,-10,3],[-12.6,-10,2.6]],[[-9.6,22,7],[2.4,26.5,7.4],[2,25.5,3.8],[-9,21,3.6]],rock[1]);
  // The man: legs braced against the rock, the chest open, the head raised.
  limb([[-5.8,7,-4.6,1.5,1.7],[-5.2,13.6,-4.6,2.1,2.3],[-3,21.5,-.8,2.5,2.6]],0);
  limb([[4.2,9,-4.6,1.5,1.7],[3.8,14.6,-4.4,2.1,2.3],[1.8,21.5,-.8,2.5,2.6]],1);
  limb([[-.6,20,-.4,4.3,3.4],[-.6,24,-.2,3.5,2.7],[-.4,28.4,-.3,4.1,2.9],[0,32.6,-.6,5.5,3.2],[.1,35,-.3,4.7,2.6],[.2,36.6,0,1.7,1.7]],2);
  limb([[.2,36.2,0,1.4],[.3,38,-.3,1.7,1.9],[.3,40.6,-.5,2.1,2.3],[.3,42.8,-.4,2,2.1],[.3,44.4,-.2,1.5,1.6]],0);
  // His left arm carries the child, who points out to sea.
  arm([[-4.4,34,-.4,1.9],[-11.8,38.4,-1.6,1.6],[-8,39.6,-4.6,1.1]],1);
  limb([[-8,39.6,-1.8,1.8,1.6],[-7.8,42.4,-1.8,1.5,1.3],[-7.7,44.4,-1.9,1.7,1.3],[-7.6,45.4,-1.9,.7],[-7.6,46.4,-2,1.2],[-7.6,48,-2,1.2],[-7.6,49,-2,.6]],2);
  arm([[-8.6,44.4,-2,.7],[-14,50,-5,.35]],0);
  arm([[-7.2,40.4,-2.8,.8],[-6,37.2,-4.6,.5]],1);
  // His right arm draws the woman along; she strides after him, one arm
  // trailing and the wrap flying behind her.
  arm([[4.8,33.6,-.2,1.8],[7.6,28.4,1.4,1.4],[10.6,26.4,-.6,1]],2);
  limb([[17.6,3,4.4,.9,1],[15.6,9.6,2.6,1.5,1.6],[13.4,16,1,2,2.1],[11.8,21.4,.4,2.9,2.4],[11.5,24.8,.3,1.9,1.7],[11.2,28.8,0,2.9,2.2],[11,31.2,0,1.8,1.5],[10.9,32,0,.9],[10.8,33.4,-.2,1.4,1.5],[10.8,35.2,-.2,1.5,1.7],[10.8,36.6,0,.8]],1);
  limb([[8.4,7,-1.6,1,1.1],[9.4,14,-1.8,1.7,1.8],[11,20.6,0,2.1,2.2]],0);
  arm([[13.4,29.8,.2,1.1],[18,25.4,2,.85],[23.6,19.6,4.4,.4]],2);
  arm([[11.4,34.8,1.2,1.1],[14,33,3.2,.4]],0);
  m.skin([[9.6,16.4,3.2],[15.6,15,4.8],[17.8,17.4,3],[14.4,20.6,-1.6]],[[9.8,22.6,2.6],[13.6,22.6,2.6],[14.2,22.8,1],[13,23,-1.8]],bronze[2]);
}
