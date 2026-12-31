// Landmarks south of the Sahara: Lagos, Nairobi, Johannesburg, Cape Town,
// Yamoussoukro and Dakar.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { domeCap, ogive } from './landmark-ottoman.js';
import { block, curtain, edges, outwards, rect } from './landmark-tower-kit.js';

const beacon=m=>m.night?glow(0xff3a28):0xd8dad8;

// NECOM House on the Marina: a slab of 32 storeys with blind ends, the mast
// on its roof the light of the harbour.
export function necom(m) {
  const {detail,night}=m,wallc=0xcfc8b8,dark=0x5b5f60;
  const slab={wall:wallc,roof:0x8e8a80,glass:[0x55636a,0x4c5a61],floor:3.7,sill:.46,band:0xc4bcaa,bay:3.5,open:.72,pier:0xd9d3c4,deep:.5,lit:.13,blind:0x8a918f,far:3};
  // Podium of the exchange around the foot, open to the lagoon side.
  block(m,[[-20.7,-9],[21.2,-9],[20.9,-54],[-5.8,-54],[-6,-64.8],[-20.4,-64.8]],-6,8,{...slab,lit:.2,foot:0},3);
  block(m,rect(-21,21.1,-9.1,9.1),-6,124,{...slab,foot:9},1);
  const ends=[wall(-21,0,-1,0),wall(21.1,0,1,0)];
  for(const p of ends)panel(m,p,0,8,14,114,.7,0xb9b1a0);
  // Two plant storeys, then the square machine house with the dishes.
  block(m,rect(-19,19,-7.6,7.6),124,131,{wall:dark,roof:0x7d7a72,glass:[0x34393b],floor:3.5,sill:.3,band:0x4b4f50,lit:0,far:2},5);
  m.box(0,131,0,17,6,11,wallc);
  if(detail)for(const s of sides) {
    lathe(m,s*13,0,[[131,.3],[133.4,.3,dark],[134.2,2.2,0xe4e4de]],10,true);
    m.box(s*9.6,131,s*4,2.4,1.8,2.4,0x9aa0a0);
  }
  for(let k=0;k<4;k++) {
    const a=(k+.5)*tau/4,at=(y,r)=>[r*Math.sin(a),y,r*Math.cos(a)];
    m.beam(at(137,2.6),at(155,.5),.34,k%2?0xc0463a:0xe6e4dc);
  }
  lathe(m,0,0,[[137,.8],[143,.7,0xc0463a],[149,.6,0xe6e4dc],[155,.5,0xc0463a],[160,.18,beacon(m)]],detail?8:5);
}

// The National Theatre at Iganmu: a drum of leaning white ribs under a roof
// that swings up like the peak of a cap, on a broad podium with four wings.
// Its model is the Palace of Culture and Sports in Varna.
export function nationalTheatre(m) {
  const {detail,night,face}=m,white=0xe4e1d8,grey=0xb4b0a6,roof=0xd6d0c0,pane=night?glow(0xe2b266):0x353d42,n=detail?36:16;
  m.floodlight(0xffe8c4,(code,x,y)=>.55);
  // Podium: a glazed ground floor under a wide deck, then the terrace.
  lathe(m,0,0,[[-5,58],[4.6,58,pane],[4.6,62.4,grey],[6.4,62.4,white],[6.4,52,grey],[9,51.4,pane],[9,53.6,white],[10,53.6,white]],detail?48:20);
  for(let k=0;k<4;k++) {
    const p=wall(0,0,Math.sin((k*90+4)*Math.PI/180),Math.cos((k*90+4)*Math.PI/180)),w=k%2?14.6:17.6,l=k%2?92:109;
    const wing=outwards([[-w,55],[w,55],[w,l],[-w,l]].map(([u,d])=>{const q=p(u,0,d);return [q[0],q[2]];}));
    prism(m,wing,-5,6.2,grey);
    edges(wing,(q,v)=>panel(m,q,0,1.2,v-3,3.2,.1,pane));
  }
  // The rim: lowest at two flanks, high over the entrance and at the back.
  const lift=i=>{const a=i*tau/n-1.1;return 24.2+3.8*Math.cos(2*a)+2.1*Math.cos(a);};
  const at=(i,r,y)=>[r*Math.sin(i*tau/n),y,r*Math.cos(i*tau/n)],R=y=>42.7+(y-10)*.3;
  for(let i=0;i<n;i++) {
    const k=i+1,h=lift(i),H=lift(k),strip=(y0,y1,Y0,Y1,d,c)=>face(c,at(i,R(y0)+d,y0),at(k,R(Y0)+d,Y0),at(k,R(Y1)+d,Y1),at(i,R(y1)+d,y1));
    strip(10,h,10,H,-1.2,pane);
    strip(13.4,14.6,13.4,14.6,-.7,white);strip(17.6,18.8,17.6,18.8,-.7,white);
    strip(h-1.2,h,H-1.2,H,-.6,white);
    // Roof: a white dish hung from the rim.
    face(roof,at(i,R(h)-.6,h),at(k,R(H)-.6,H),at(k,24,23.4+(H-24.6)*.42),at(i,24,23.4+(h-24.6)*.42));
    face(i%2?roof:0xcdc6b5,at(i,24,23.4+(h-24.6)*.42),at(k,24,23.4+(H-24.6)*.42),[0,23,0]);
    m.beam(at(i,R(10)+.2,9.8),at(i,R(h)+.5,h+(detail?.9:.4)),detail?.62:.9,white);
  }
}

// KICC, 1973: a round tower of 28 storeys under a flower-shaped crown, the
// closed lotus of the amphitheatre beside it over the congress halls.
export function kicc(m) {
  const {detail,night,face}=m,clay=0xa3735c,pale=0xbd947c,deck=0x8f7464,pane=night?glow(0xf0cb8c):0x3f464a,n=detail?32:12;
  m.floodlight(0xffd0a0,(code,x,y)=>.36);
  const s={wall:clay,roof:deck,glass:[0x3d4549],floor:4.4,sill:.42,band:pale,bay:4.6,open:.62,pier:clay,deep:.5,lit:.22,far:3,blind:0x6f6a64};
  block(m,[[-67.1,-18.8],[22.8,-17.9],[33.9,-16.2],[34.6,-67.4],[70.3,-66.6],[68.5,32.9],[53.8,32.8],[51.5,21.6],[38.5,20.9],[38,14],[22.8,13.6],[22.7,18.9],[-67.7,17.7]],-6,10,{...s,foot:0},1);
  block(m,rect(37.5,67,-52,18),10,17.5,{...s,floor:7.5,bay:7},4);
  // Shaft: slender fins between the windows, twelve lit storeys at night.
  const R=11.6,floors=detail?26:9,h=93/floors;
  lathe(m,0,0,[[-6,R-.5],[10,R-.5,clay],[103,R-.5,detail?0x3b4145:0x6d5a50]],n,false);
  for(let j=0;j<floors;j++) {
    const y=10+j*h;
    lathe(m,0,0,[[y,R],[y+h*(detail?.42:.5),R,pale]],n,true);
  }
  for(let i=0;i<n;i++) {
    const a=i*tau/n,p=wall(0,0,Math.sin(a),Math.cos(a));
    if(detail)m.box(R*Math.sin(a),10,R*Math.cos(a),.7,93,.7,clay);
    const b=(i+.5)*tau/n,q=wall(0,0,Math.sin(b),Math.cos(b)),d=(R-.5)*Math.cos(tau/n/2)+.05;
    for(let j=0;j<floors;j++)if((i*7+j*11)%(detail?6:5)===0)panel(m,q,0,10+j*h+h*.46,R*tau/n*.62,h*.5,d,night?pane:0x59626a);
    if(!detail&&i%3===0)panel(m,p,0,10,1.4,93,R+.05,clay);
  }
  // Crown: the revolving restaurant between two rings of petals.
  const petal=(y,top,r,out,k)=>{for(let i=0;i<k;i++) {
    const a=(i+.5)*tau/k,p=wall(0,0,Math.sin(a),Math.cos(a)),w=r*tau/k*.42;
    m.skin([p(-w*.6,y,r-3.4),p(w*.6,y,r-3.4),p(w*.6,y,r-4.4),p(-w*.6,y,r-4.4)],[p(-w,top,out),p(w,top,out),p(w,top,out-1.6),p(-w,top,out-1.6)],pale);
  }};
  lathe(m,0,0,[[96,R],[98,13.2,clay],[98,14,clay],[99.4,14.2,pale],[99.4,13,clay],[102.6,13,pane],[102.6,14.8,clay],[103.6,14.8,pale]],n);
  petal(97,105,14.6,16.4,detail?20:8);
  lathe(m,0,0,[[103.6,6.4],[107,6.4,clay],[107.2,9.4,pale],[108,9.4,pale]],detail?20:8);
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

// Ponte City, 1975: 54 storeys around an open core.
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
  edges(plan,(p,w,i)=>curtain(m,p,w,9,157,{glass,floor:detail?2.9:3.4,sill:.4,band:con,bay:w/2,open:.7,pier:shade,deep:.4,lit:.2,far:detail?2:4,blank:1,blind:0x8f9290},i));
  if(detail)for(let i=0;i<n;i+=4) {
    const a=i*tau/n;
    m.box((R+.4)*Math.sin(a),-6,(R+.4)*Math.cos(a),1.5,163,1.5,con);
  }
  // The sign around the crown, lit blue and red.
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n,p=wall(0,0,Math.sin(a),Math.cos(a)),w=2*R*Math.sin(tau/n/2);
    panel(m,p,0,157,w*1.03,8,R*Math.cos(tau/n/2)+.5,night?glow(i%4<2?0x3d6ad6:0xc93a34):i%4<2?0x3c5fa8:0xb5413a);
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
  const rows=[[121,132,-5,0],[121,132,7.5,0],[126,137,8.5,0],[130.2,141,20,-1.5],[129.4,140.2,31,-4.6],[124.4,135.4,41.6,-6.2],[118.5,129.2,44.5,-6]];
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
  // Three tiers of seats and the pitch.
  const tiers=[[47,69,1.4,64,86,9,0x8f9ba5],[66,88,12,84,106,21,0xa9b1b6],[86,108,24,110,120.5,36,0x97a2ab]];
  let last;
  for(const [a,b,y,A,B,Y,c] of tiers) {
    for(let i=0;i<n;i++) {
      const k=(i+1)%n;
      face(i%5?c:0xc3c8c9,at(i,a,b,y),at(i,A,B,Y),at(k,A,B,Y),at(k,a,b,y));
      if(last)face(0x74797b,at(i,last[0],last[1],last[2]),at(i,a,b,y),at(k,a,b,y),at(k,last[0],last[1],last[2]));
      else face(0x9ea3a2,at(i,a,b,.1),at(i,a,b,y),at(k,a,b,y),at(k,a,b,.1));
    }
    last=[A,B,Y];
  }
  const green=[0x4f7f3a,0x5a8a42];
  for(let i=0;i<n;i++)face(0x5f7a4a,[0,.12,0],at(i,47,69,.12),at((i+1)%n,47,69,.12));
  const strips=detail?10:4;
  for(let j=0;j<strips;j++){const z=-52.5+(j+.5)*105/strips;face(green[j%2],...m.rect(0,.3,z,68,105/strips));}
  if(detail){const w=0xeef2ea;for(const z of [-52.4,0,52.4])face(w,...m.rect(0,.42,z,68,.5));for(const s of sides)face(w,...m.rect(s*33.8,.42,0,.5,105));}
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

// Our Lady of Peace in Yamoussoukro, 1989: the plan of a Greek cross under
// the widest of church domes, with its colonnades to the north-west (-Z).
export function yamoussoukro(m) {
  const {detail,night,box}=m,stone=0xc9b295,pale=0xd8c5aa,tin=0xc6d2d6,rib=0x93a3aa,gold=night?glow(0xffcf6a):0xb98a45,pane=night?glow(0x86a7e0):0x3c4a63;
  m.floodlight(0xffe2b4,(code,x,y)=>.55-.0022*y);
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

// Monument de la Renaissance africaine, Dakar, 2010: bronze figures of 49 m on
// the summit of the Mamelles, facing the ocean to the north-west (-Z).
export function renaissance(m) {
  const {detail,night,beam}=m,bronze=[0x9a6a44,0x8a5d3b,0xa87650],rock=0x8d7a64;
  m.floodlight(0xffca8c,(code,x,y)=>.55);
  const n=detail?14:5;
  // A limb or a torso: rings of radius r (across) and s (deep) along a spine.
  const limb=(points,tint=0,cap=true)=>{
    const rings=points.map(([x,y,z,r,s=r])=>Array.from({length:n},(_,i)=>{const a=i*tau/n;return [x+r*Math.sin(a),y,z+s*Math.cos(a)];}));
    for(let j=1;j<rings.length;j++) {
      const up=points[j][1]>=points[j-1][1],a=up?rings[j-1]:rings[j],b=up?rings[j]:rings[j-1];
      m.skin(a,b,bronze[(tint+j)%3],cap&&j===rings.length-1);
    }
  };
  // The hill of steps under the figures.
  lathe(m,0,0,[[-9,29],[0,26,rock],[2,20,0xa39078],[5,14.5,rock],[8.4,11,0xa39078]],detail?24:8);
  // The man strides forward, chest bare, and lifts a child on his left arm.
  limb([[3.4,7,6.5,2,2.4],[3.2,13,4.6,1.7,1.9],[2.6,17,2.6,2,2.2],[2,22.6,.8,2.5,2.4]],0);
  limb([[-1.4,7,-6,2,2.4],[-1.2,13.4,-4.4,1.7,1.9],[-.4,17.4,-2.4,2.1,2.2],[.4,22.6,-.4,2.5,2.4]],1);
  limb([[1.2,21,.2,3.6,2.8],[1.3,24,0,3.2,2.5],[1.2,29,-.8,4.3,2.8],[1.1,33.4,-1.4,5.2,3],[1,35.6,-1.5,4,2.4],[1,36.8,-1.6,1.5,1.5]],2);
  limb([[1,36.4,-1.7,1.3],[1,38.4,-2.1,2.1,2.3],[1,40.6,-2.2,2.2,2.4],[1,42.6,-2,1.2,1.3]],0);
  limb([[-3.6,33,-1.6,1.6],[-6.8,34.6,-3.4,1.4],[-8.6,38.6,-4.6,1.2],[-9,40,-4.8,1.3]],1);
  limb([[-8.6,39.6,-4.6,2,1.8],[-8.6,43,-4.8,1.5,1.4],[-8.6,44.6,-4.9,1.1],[-8.6,46.6,-5,1.4],[-8.6,49,-5,.6]],2);
  beam([-9,43.2,-5],[-10.6,46.6,-9.8],.8,bronze[0]);
  // The woman is swept along behind him, her veil in the wind.
  limb([[5.8,33,-.6,1.5],[8.6,28.4,3,1.3],[9.8,25,6.4,1.2]],0);
  limb([[7.4,6,8.4,1.4,1.6],[8.2,14,8.6,1.7,1.9],[9,20,8.4,2.8,2.4],[9.2,24,7.2,2.1,1.9],[8.6,28.6,5.4,2.9,2.2],[8.2,31,4.4,1.1,1.1],[8,33,3.6,1.6,1.7],[7.9,35,3.2,.9,.9]],1);
  beam([10.8,28.4,5.8],[14.6,26,11.4],1.05,bronze[1]);
  m.skin([[7.6,14,15],[12.6,15,14.2],[11.6,21,8.4],[7.4,21,8.4]],[[7.8,15.6,15.4],[12.4,16.4,14.6],[11.4,22.6,8.6],[7.6,22.6,8.6]],bronze[2]);
}
