// Mumbai: the Gateway of India, the Victoria Terminus, the Taj Mahal Palace
// with its tower, and Antilia.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { ogive } from './landmark-ottoman.js';
import { block, hip, lot, saddle } from './landmark-stonework.js';
import { curtain, edges, outwards } from './landmark-tower-kit.js';
import { chhatri } from './landmark-mughal.js';

const basalt=0xd2ab7c, light=0xe3c79c, deepShade=0x77583c;

// George Wittet's arch of yellow basalt. The harbour lies to the south-east (+Z).
export function gatewayOfIndia(m) {
  const {detail,box,night}=m,dark=night?glow(0xb0793f):0x54402e;
  m.floodlight(0xffcf90,(code,x,y)=>.66-.008*Math.max(0,y));
  box(0,-6,0,46,7,22,0xa98a68);
  // Middle hall with three arches to the sea and to the city.
  box(0,1,0,20,19.6,19.6,basalt);
  box(0,20.6,0,20.8,.8,20.4,light);
  for(const s of sides) {
    box(s*15.7,1,0,11.6,15.4,14,basalt);
    box(s*15.7,16.4,0,12.2,.7,14.6,light);
    const f=wall(0,s*9.8,0,s),e=wall(s*21.5,0,s,0);
    panel(m,f,0,1,13.6,17.6,.45,light);
    ogive(m,f,0,1,9.6,16.2,.6,dark);
    for(const t of sides) {
      const w=wall(t*15.7,s*7,0,s);
      ogive(m,w,0,1,5.4,11.4,.12,light);ogive(m,w,0,1,4.4,10.6,.2,dark);
      if(detail) {
        panel(m,w,0,13.4,10.8,.5,.35,light);panel(m,f,t*8.2,3,2,5,.12,light);panel(m,f,t*8.2,10,2,5,.12,light);
        for(const u of sides)ogive(m,w,u*4.3,2,1.5,5,.12,deepShade);
      }
      // Turrets at the four corners of the hall, pierced and domed.
      const x=t*8.6,z=s*8.6;
      lathe(m,x,z,[[1,1.75],[20.6,1.55,basalt],[20.6,2,light],[21.4,2,light],[21.4,1.45,basalt],[23.8,1.4,basalt],[24,1.8,light],[24.4,1.4,light],[25.7,.8,basalt],[26.3,.1,light]].filter((q,i)=>detail||![2,4,6,7].includes(i)),detail?8:4);
    }
    ogive(m,e,0,1,6,11.4,.12,light);ogive(m,e,0,1,4.9,10.5,.2,dark);
    if(detail)for(let j=0;j<9;j++)panel(m,wall(0,s*10.2,0,s),(j-4)*1.7,21.4,1,1.1,-.2,basalt);
    lathe(m,s*15.7,0,[[17.1,5.3],[18.4,5.2,light],[20.2,4.4,basalt],[21.4,2.6,basalt],[21.9,.2,light]],detail?16:6);
  }
  lathe(m,0,0,[[21.4,7.2],[22.3,7.1,light],[23.8,6.2,basalt],[24.9,4.2,basalt],[25.5,1.6,basalt],[26,.2,light]],detail?28:8);
}

// Frederick William Stevens's terminus, a U of Gothic ranges open to the
// west (-X), with the ribbed dome over the great stair in the middle.
export function csmt(m) {
  const {detail,box,night}=m,sand=0xc79a68,pale=0xe2cda6,slate=0x6b5e58,tile=0x8a5344,pane=night?glow(0xf6cd84):0x41434a;
  m.floodlight(0xffcf98,(code,x,y)=>.62-.004*Math.max(0,y));
  const style={bay:4.4,rows:[[1.4,4.6],[7.6,4.4],[13.4,3.6]],cornice:pale,shape:'pointed',trim:pale,size:.5,day:0x41434a,warm:0xf6cd84,lip:.2};
  // Long range against the platforms, and two wings towards the street.
  block(m,7.7,0,40,104,-6,18.4,sand,style);
  block(m,-29.2,-38.9,33.6,26,-6,18.4,sand,{...style,only:[0,2,3]});
  block(m,-29.2,39.3,33.6,26,-6,18.4,sand,{...style,only:[0,2,3]});
  block(m,-17,0,9.4,13,-6,22.4,sand,{...style,only:[0,2]});
  hip(m,7.7,0,38,102,18.4,6.4,tile,9);
  for(const s of sides) {
    const z=s*39.1;
    hip(m,-28,z,34,24,18.4,7.4,tile,10);
    // Gabled pavilions at the heads of the wings.
    box(-43.4,-6,z,6.4,27,15,sand);
    saddle(m,-43.4,z,6.4,15,21,6.6,'x',tile,sand);
    const p=wall(-46.6,z,-1,0);
    if(detail) {
      for(const u of [-4.4,0,4.4])for(const y of [1.6,8,14.4])ogive(m,p,u,y,2.6,4.8,.1,pane);
      panel(m,p,0,13.2,15,.5,.3,pale);panel(m,p,0,20.4,15,.6,.3,pale);
      lathe(m,-46.4,z,[[27.4,.4],[29.4,.3,pale],[30.4,.05,pale]],5);
    }
    // Octagonal turrets with stone spires.
    for(const [x,v,h] of [[-45.6,-8.2,21],[-45.6,8.2,21],[-12.6,-13.4,20]]) {
      const w=z+s*v;
      lathe(m,x,w,[[-6,1.9],[h,1.8,sand],[h,2.2,pale],[h+.8,2.2,pale],[h+.8,1.6,sand],[h+4,1.5,sand],[h+4,1.8,pale],[h+9.4,.08,pale]],detail?8:5);
    }
  }
  // Tower of the dome: square below, octagonal under eight ribs.
  box(-13.4,-6,0,17,37,17,sand);
  for(const [y,o] of [[18.4,.8],[25,.7],[30.6,1.1]])if(detail||o>1)box(-13.4,y,0,17+o,.7,17+o,pale);
  const front=wall(-21.9,0,-1,0);
  ogive(m,front,0,0,6.4,9.4,.16,pale);ogive(m,front,0,0,5.2,8.4,.25,night?glow(0xe9ae62):0x3c322c);
  dial(m,wall(-21.9,0,-1,0),22.2,1.5,night?glow(0xfff0cc):0xeee6d2,pale,detail?0x2c2a28:undefined);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.sin(a),v=Math.cos(a),p=wall(-13.4+8.5*u,8.5*v,u,v);
    if(detail)for(const x of [-5.4,0,5.4]) {
      ogive(m,p,x,25.9,2.3,4.4,.1,pane);
      if(i===3)ogive(m,p,x,11.2,2.3,5.4,.1,pane);
      if(i===3&&x)ogive(m,p,x,19.4,2.2,4.4,.1,pane);
    }
    const c=a+tau/8,x=-13.4+11.4*Math.sin(c),z=11.4*Math.cos(c);
    lathe(m,x,z,[[-6,1.7],[33,1.6,sand],[33,2,pale],[33.8,2,pale],[33.8,1.4,sand],[36.4,1.3,sand],[41,.08,pale]],detail?8:5);
  }
  const n=8;
  lathe(m,-13.4,0,[[31.3,8],[36.2,8,sand],[36.2,8.6,pale],[37,8.6,pale],[37,7.7,sand],[40,7.4,sand],[43,6.5,sand],[45.8,5,sand],[48,3.1,sand],[49.2,1.7,pale],[51.6,1.6,pale],[51.6,2,pale],[52.2,2,pale],[53.6,.6,pale]],n);
  if(detail)for(let i=0;i<n;i++) {
    const a=i*tau/n,at=(r,y)=>[-13.4+r*Math.sin(a),y,r*Math.cos(a)];
    const q=[[7.8,37],[7.5,40],[6.6,43],[5.1,45.8],[3.2,48],[1.8,49.2]];
    for(let j=1;j<q.length;j++)m.beam(at(...q[j-1]),at(...q[j]),.3,pale);
    const b=a+tau/16,p=wall(-13.4,0,Math.sin(b),Math.cos(b));
    ogive(m,p,0,32,2.6,3.9,7.46,pane);
  }
  // Progress, with her torch raised.
  m.tower(-13.4,53.5,0,.75,2.6,.45,pale,detail?6:4);
  m.tower(-13.4,56,0,.35,.8,.2,pale,detail?6:4);
  m.beam([-13.4,55.6,.4],[-13.4,58,1.1],.14,pale);
  // Garden court between the wings.
  box(-29,-6,0,30,6.4,46,0x7d8a5a);
}

// The palace of 1903 faces the harbour (+X). Its corner turrets and the red
// dome over the stairwell stand before the tower of 1973.
export function tajPalace(m) {
  const {detail,box,night}=m,grey=0xb9ab9b,pale=0xe9e0d0,red=0xa6493a,pane=night?glow(0xf5c985):0x4b4d52;
  const X=5,Z=11.8;
  m.floodlight(0xffd9a4,(code,x,y)=>.6-.0045*Math.max(0,y));
  const plan=[[-67.1,67.6],[-67.3,40.6],[-18,40.6],[-18,-17.2],[-55.7,-17.2],[-55.8,-53.1],[-10.1,-54],[-10.1,-44.1],[7.9,-43.9],[7.9,67.5]].map(([x,z])=>[x+X,z-Z]);
  lot(m,plan,-6,25,grey,0x9c8f84,{bay:4.6,rows:detail?[[1.2,4],[6.8,3],[11.4,3],[16,3],[20.6,2.8]]:[[1.2,8.6],[11.4,11.4]],size:.5,day:0x4b4d52,warm:0xf5c985,lip:.25});
  // The podium of the tower.
  prism(m,[[-66.2,-86.7],[-27.8,-86.2],[-27.9,-75.1],[4.5,-75.7],[4.6,-54.2],[-10.1,-54],[-55.8,-53.1],[-56.2,-75.1],[-66.1,-75.1]].map(([x,z])=>[x+X,z-Z]),-6,14,0xd8cfc0,0xa9a196);
  const c=outwards(plan);
  edges(c,(p,w)=>{
    if(w<9)return;
    panel(m,p,0,24.4,w,.9,.5,pale);
    if(!detail)return;
    for(const y of [6,10.6,15.2,19.8])panel(m,p,0,y,w,.35,.3,pale);
  });
  // Red roofs, broken by gables along the sea front.
  const roof=(x,z,w,d,inset=6)=>hip(m,x+X,z-Z,w,d,25,5.8,red,inset);
  roof(-5,11.8,24.4,110);roof(-43,54,49,25.4);roof(-36.5,-35.4,37.6,34,7);
  const sea=X+7.9;
  for(const z of [-30,-15,15,30]) {
    box(sea-4,25,z,8.4,4.4,8.6,grey);
    saddle(m,sea-4,z,8.4,8.6,29.4,4.4,'x',red,grey);
    if(detail)for(const u of [-2,2])ogive(m,wall(sea+.2,z,1,0),u,25.6,2,4,.08,pane);
  }
  for(const z of [-54.6,54.6]) {
    lathe(m,sea-.6,z,[[-6,4.6],[25,4.5,grey],[25,5,pale],[26,5,pale],[26,4.1,grey],[31.6,4.1,grey],[31.6,4.7,pale],[32.3,4.6,pale],[34.4,4.4,red],[37,3.4,red],[39.2,1.6,red],[40,.7,pale],[42.4,.06,pale]],detail?14:7);
    if(detail)for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,p=wall(sea-.6,z,Math.sin(a),Math.cos(a));
      ogive(m,p,0,26.8,1.5,4.2,4.12,pane);
      if(Math.sin(a)>-.3)for(const y of [1.6,7,11.6,16.2,20.6])panel(m,p,0,y,1.5,2.8,4.6,pane);
    }
  }
  // The great dome, 73 m to its finial, among four small ones.
  box(sea-9,25,0,20.4,12.6,20.4,grey);
  box(sea-9,37.2,0,21.2,.8,21.2,pale);
  if(detail)for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.sin(a),v=Math.cos(a),p=wall(sea-9+10.2*u,10.2*v,u,v);
    for(const x of [-6,0,6]){ogive(m,p,x,26.6,3.2,4.6,.1,pane);ogive(m,p,x,32,2.8,4.4,.1,pane);}
  }
  for(const s of sides)for(const t of sides)chhatri(m,sea-9+s*8.6,38,t*8.6,2.2,4,grey,red,{rise:3.4,tip:2});
  const n=detail?24:10;
  lathe(m,sea-9,0,[[38,7.4],[45,7.4,grey],[45,8.2,pale],[46,8.2,pale],[46,7.6,red],[50,7.7,red],[54,6.9,red],[57.4,5.2,red],[60,2.9,red],[61,1.6,pale],[61,1.9,pale],[65,1.6,grey],[65.2,2.1,pale],[68.4,.7,red],[73,.05,pale]],n);
  if(detail)for(let i=0;i<12;i++) {
    const a=(i+.5)*tau/12,p=wall(sea-9,0,Math.sin(a),Math.cos(a));
    ogive(m,p,0,39,2,5,7.36,pane);
  }
  // Tower wing: a white lattice of pointed arches, 76 m.
  const ring=outwards([[-55.8,-53.1],[-56,-75.1],[-50,-86.4],[-27.8,-86.2],[-28.1,-52.9]].map(([x,z])=>[x+X,z-Z]));
  prism(m,ring,14,72.4,0xe6dfd1,0xb7afa3);
  edges(ring,(p,w,i)=>{
    curtain(m,p,w,18,71,{glass:[0x5f6a70,0x525d64],floor:3.1,sill:.34,band:0xf0eade,bay:3.4,open:.66,pier:0xf0eade,lit:.35,far:5},i);
  });
  prism(m,ring.map(([x,z])=>[-36.6+(x+36.6)*.6,-81.6+(z+81.6)*.6]),72.4,76,0xd6cebf,0xb7afa3);
}

// Antilia: 27 tall storeys, stacked in slipped trays on columns, with
// planted terraces between them. 173 m.
export function antilia(m) {
  const {detail,night}=m,white=0xd9dcd9,glass=[0x5d747e,0x6d8790],steel=0x8f9696,green=0x5d7a46;
  m.floodlight(0xdfe8ff,()=>.12);
  const slab=(x,z,w,d,y,top,s={})=>{
    const ring=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]];
    prism(m,ring,y,top,white,0xaeb3b0);
    edges(ring,(p,l,i)=>curtain(m,p,l,y,top,{glass,floor:5.2,sill:.2,band:white,bay:4,open:.86,pier:steel,lit:.35,far:4,...s},i));
  };
  // Court and ramps inside the walls of the plot.
  prism(m,[[-24,29],[-23.8,6],[-27,5.8],[-27,-3.8],[-16.8,-3.8],[-16.6,-30.5],[28.3,-30.3],[28.4,20.8],[20.5,20.6],[20.5,28.9]],-7,2.4,0xa9a69e,0x8d9084);
  // Parking podium behind a screen of planting.
  slab(0,2,45,49,-6,34,{glass:[0x59665a,0x6b7a62],floor:4.8,sill:.3,lit:.15});
  if(detail)for(let j=0;j<6;j++)for(const p of [wall(0,26.5,0,1),wall(0,-22.5,0,-1)])panel(m,p,0,2+j*5.3,44,1.1,.3,green);
  const levels=[[0,0,38,30,37,52],[1.5,1,42,27,56.5,68],[-2,-1,36,31,71.5,86],[1,2,43,26,91,103],[-1,0,37,32,106,122],[2,-1,42,27,127,139],[0,1,38,30,142,156]];
  let last=34;
  levels.forEach(([x,z,w,d,y,top],i)=>{
    slab(x,z,w,d,y,top,{},i);
    m.box(x,y-1,z,w+3,1,d+3,0xc6cac7);
    // Raking columns and trees in the open storeys.
    m.box(0,last,0,15,y-last,14,0x7e8786);
    for(const s of sides)for(const t of sides) {
      m.beam([s*16,last,t*10],[s*(detail?13:16),y-1,t*12],.5,steel);
      if(detail)m.beam([s*8,last,t*12],[s*16,y-1,t*12],.4,steel);
    }
    if(detail)for(const s of sides)m.box(x*.5,last,s*13.4,30,1.5,1.2,green);
    last=top;
  });
  m.box(0,156,0,30,8,22,white);
  for(const [x,y] of [[-9,164],[9,164]])m.box(x,y,0,13,5,17,steel);
  for(const [x,z] of [[-10,0],[10,0],[0,7]])m.tower(x,x?169:164,z,detail?6.6:6.6,1,6.6,0xb8bcb9,detail?20:8);
  m.tower(0,164,-6,1.4,9,.4,night?glow(0xff4030):steel,6);
}
