// Mumbai: the Gateway of India, the Victoria Terminus, the Taj Mahal Palace
// with its tower, and Antilia.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { ogive } from './landmark-ottoman.js';
import { block, hip, ledge, lot, saddle } from './landmark-stonework.js';
import { curtain, edges, outwards } from './landmark-tower-kit.js';
import { chhatri } from './landmark-mughal.js';

const basalt=0xd2ab7c, light=0xe3c79c, deepShade=0x77583c, white=0xece9e0;

// George Wittet's arch of yellow basalt. The harbour lies to the south-east (+Z).
// White domes cover the three halls. They sit in wells below the parapets,
// so that they show from the air and not from the quay. The middle one rises
// to 83 feet over the ground.
export function gatewayOfIndia(m) {
  const {detail,box,night,face}=m,dark=night?glow(0x8a5c30):0x54402e;
  m.floodlight(0xffcf90,(code,x,y)=>.66-.007*Math.max(0,y));
  box(0,-6,0,46,7,22,0xa98a68);
  // Middle hall, open from the city to the sea under a pointed arch.
  const w=8.2,h=13.3,rise=5.2,top=15.4,rim=25.4,well=21.6,n=detail?12:4,arc=j=>{const t=2*j/n-1;return [t*w/2,h-rise*Math.abs(t)**1.8];};
  const sideRim=20,sideWell=17;
  for(const s of sides)box(s*(10+w/2)/2,1,0,10-w/2,top-1,19.6,basalt);
  box(0,top,0,20,well-top,19.6,basalt);
  for(const s of sides) {
    const f=wall(0,s*9.8,0,s);
    for(let j=0;j<n;j++) {
      const [x,y]=arc(j),[X,Y]=arc(j+1);
      face(basalt,f(x,y),f(X,Y),f(X,top),f(x,top));
      face(deepShade,f(x,y),f(x,y,-9.8),f(X,Y,-9.8),f(X,Y));
      // Moulding round the arch.
      if(detail)face(light,f(x,y,.15),f(X,Y,.15),f(X*1.12,Y+.8,.15),f(x*1.12,y+.8,.15));
    }
    for(const t of sides)if(detail)panel(m,f,t*(w/2+.35),1,.7,h-rise-.3,.15,light);
    for(const [y,Y,col] of [[well,rim-1.1,basalt],[rim-1.1,rim,light]]) {
      box(0,y,s*9.5,20,Y-y,.6,col);box(s*9.7,y,0,.6,Y-y,18.4,col);
    }
    if(detail) {
      panel(m,f,0,19.4,11,3.5,.12,light);
      for(let j=0;j<11;j++)panel(m,f,(j-5)*1.3,15.6,.6,1.2,.5,light);
    }
  }
  box(0,16.8,0,21.2,1,20.8,light);
  const dome=(x,y,r,tip)=>{
    const k=detail?6:3,g=detail?24:10;
    lathe(m,x,0,[[y-.2,r+.15],[y+.4,r+.15,light],[y+.4,r,white]],g,false);
    lathe(m,x,0,Array.from({length:k+1},(_,i)=>[y+.4+(tip-y-.4)*Math.sin(i/k*1.5)/Math.sin(1.5),r*Math.cos(i/k*1.5),white]),g);
  };
  dome(0,well,6.35,25.3);
  for(const s of sides) {
    // Side halls: blind arches with a stone lattice over a small door.
    const X=s*15.7,e=wall(s*21.5,0,s,0);
    box(X,1,0,11.6,sideWell-1,14,basalt);
    box(X,13.7,0,13,.9,15.4,light);
    dome(s*15.45,sideWell,5.35,19.8);
    for(const [y,Y,col] of [[sideWell,sideRim-1,basalt],[sideRim-1,sideRim,light]]) {
      for(const t of sides)box(X,y,t*6.75,11.6,Y-y,.5,col);
      box(s*21.25,y,0,.5,Y-y,13,col);
    }
    for(const t of sides) {
      const p=wall(X,t*7,0,t);
      ogive(m,p,0,1,5.6,11.7,.1,light);
      if(detail){ogive(m,p,0,6.9,3.9,5,.17,deepShade);panel(m,p,0,1,3.6,5.9,.17,basalt);panel(m,p,0,16,8.6,1.8,.1,light);}
      ogive(m,p,0,1,2.2,5,.24,dark);
      // Turrets at the four corners of the hall.
      const x=t*8.9,up=y=>1+(y-1)*1.18;
      lathe(m,x,s*8.9,[[1,2.1],[3.2,2.1,basalt],[3.2,1.75,light],[20.6,1.55,basalt],[20.6,2,light],[21.4,2,light],[21.4,1.45,basalt],[23.8,1.4,basalt],[24,1.8,light],[24.4,1.4,light],[25.7,.8,basalt],[26.3,.1,light]].filter((q,i)=>detail||[0,3,7,8,11].includes(i)).map(([y,...q])=>[up(y),...q]),detail?8:5);
      if(detail)for(let i=0;i<4;i++){const a=i*tau/4;ogive(m,wall(x,s*8.9,Math.sin(a),Math.cos(a)),0,up(21.7),.8,2.1,1.46,dark);}
    }
    ogive(m,e,0,1,6,11.7,.1,light);
    if(detail){ogive(m,e,0,6.9,4.3,5,.17,deepShade);panel(m,e,0,1,4,5.9,.17,basalt);panel(m,e,0,16,10.4,1.8,.1,light);}
    ogive(m,e,0,1,2.6,5.2,.24,dark);
  }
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
  // The gabled front that carries the clock.
  block(m,-18.5,0,9.4,12.4,-6,20.4,sand,{...style,cornice:undefined,only:[0,2]});
  saddle(m,-18.5,0,9.4,12.4,20.4,6,'x',tile,sand);
  for(const s of sides)lathe(m,-22.9,s*6.4,[[-6,1.15],[23,1.05,sand],[23,1.4,pale],[23.6,1.4,pale],[28,.06,pale]],detail?8:5);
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
    for(const v of [-10.2,10]) {
      const x=-44.2,w=z+s*v,k=detail?8:5;
      lathe(m,x,w,[[-6,3.5],[23.7,3.35,sand],[23.7,3.7,pale],[24.6,3.7,pale],[24.6,2.5,sand],[35.8,.16,sand],[37,.05,pale]],k);
      if(!detail)continue;
      for(let i=0;i<4;i++) {
        const a=i*tau/4+tau/8,q=wall(x,w,Math.sin(i*tau/4),Math.cos(i*tau/4));
        lathe(m,x+3.1*Math.sin(a),w+3.1*Math.cos(a),[[23.7,.7],[26.4,.6,sand],[29.4,.05,pale]],5);
        if(Math.cos(i*tau/4)*s*v>-.1)for(const y of [1.6,8,14,19])ogive(m,q,0,y,1.7,y<19?4.4:3.8,3.62,pane);
      }
    }
    // Domed stair turret in the corner of the court.
    lathe(m,-12.6,z-s*13.4,[[-6,3.1],[22.6,3,sand],[22.6,3.5,pale],[23.4,3.5,pale],[23.4,3.1,slate],[25.6,2.9,slate],[27.6,2,slate],[28.8,.5,slate],[30.6,.05,pale]],detail?12:6);
  }
  // Tower of the dome: square below, octagonal under eight ribs.
  box(-13.4,-6,0,17,37,17,sand);
  for(const [y,o] of [[18.4,.8],[25,.7],[30.6,1.1]])if(detail||o>1)box(-13.4,y,0,17+o,.7,17+o,pale);
  const front=wall(-23.2,0,-1,0);
  ogive(m,front,0,-2.6,6.4,12,.16,pale);ogive(m,front,0,-2.6,5.2,11,.25,night?glow(0xe9ae62):0x3c322c);
  dial(m,front,21.2,1.6,night?glow(0xfff0cc):0xeee6d2,pale,detail?0x2c2a28:undefined);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.sin(a),v=Math.cos(a),p=wall(-13.4+8.5*u,8.5*v,u,v);
    if(detail)for(const x of [-5.4,0,5.4]) {
      ogive(m,p,x,25.9,2.3,4.4,.1,pane);
      if(i===3)for(const y of [11,x?14.9:99])if(y<20)ogive(m,front,x*.72,y,1.9,3.3,.1,pane);
    }
    const c=a+tau/8,x=-13.4+11.4*Math.sin(c),z=11.4*Math.cos(c);
    lathe(m,x,z,[[-6,1.7],[33,1.6,sand],[33,2,pale],[33.8,2,pale],[33.8,1.4,sand],[36.4,1.3,sand],[41,.08,pale]],detail?8:5);
  }
  const n=8;
  lathe(m,-13.4,0,[[31.3,8],[36.2,8,sand],[36.2,8.6,pale],[37,8.6,pale],[37,7.7,sand],[40,7.4,sand],[43,6.5,sand],[45.8,5,sand],[48,3.1,sand],[49.2,1.7,pale],[50.8,1.6,pale],[50.8,2,pale],[51.4,2,pale],[52.7,.6,pale]],n);
  if(detail)for(let i=0;i<n;i++) {
    const a=i*tau/n,at=(r,y)=>[-13.4+r*Math.sin(a),y,r*Math.cos(a)];
    const q=[[7.8,37],[7.5,40],[6.6,43],[5.1,45.8],[3.2,48],[1.8,49.2]];
    for(let j=1;j<q.length;j++)m.beam(at(...q[j-1]),at(...q[j]),.3,pale);
    const b=a+tau/16,p=wall(-13.4,0,Math.sin(b),Math.cos(b));
    ogive(m,p,0,32,2.6,3.9,7.46,pane);
  }
  // Progress, with her torch raised.
  m.tower(-13.4,52.6,0,.75,2.6,.45,pale,detail?6:4);
  m.tower(-13.4,55.1,0,.35,.8,.2,pale,detail?6:4);
  m.beam([-13.4,54.7,.4],[-13.4,57,1.1],.14,pale);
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
    ledge(m,p,w,24.4,.9,.5,pale);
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
  // The great dome, 73 m to its finial, over a tall stage between four
  // turrets that carry small domes.
  const D=sea-9;
  box(D,25,0,20.4,18.6,20.4,grey);
  box(D,43.2,0,21.2,.8,21.2,pale);
  box(D,44,0,17.2,10.4,17.2,grey);
  box(D,54.1,0,18,.8,18,pale);
  if(detail)for(let i=0;i<4;i++) {
    const a=i*tau/4,u=Math.sin(a),v=Math.cos(a),p=wall(D+10.2*u,10.2*v,u,v),q=wall(D+8.6*u,8.6*v,u,v);
    for(const x of [-6,0,6]){ogive(m,p,x,26.6,3.2,4.6,.1,pane);ogive(m,p,x,32,2.8,4.4,.1,pane);ogive(m,p,x,37.6,2.8,4.4,.1,pane);}
    for(const x of [-1.6,1.6]){ogive(m,q,x,46.6,2.5,5.6,.08,pale);ogive(m,q,x,46.9,1.8,4.9,.16,pane);}
  }
  for(const s of sides)for(const t of sides)chhatri(m,D+s*8.9,44,t*8.9,2,8.2,pale,red,{rise:3,tip:2});
  const n=detail?24:10;
  lathe(m,D,0,[[54.9,8.2],[55.6,8.2,pale],[55.6,8.6,red],[58.4,8.3,red],[61.2,6.9,red],[63.4,4.8,red],[65,2.3,pale],[65.4,2.3,pale],[65.4,1.5,pale],[68.9,1.5,pale],[69.1,2.3,pale],[69.5,2,red],[70.7,1.5,red],[71.5,.5,red],[73,.05,pale]],n);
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
  const {detail,night}=m,white=0xbfb19d,glass=[0x40545e,0x4f6670],steel=0x857a6c,green=0x5d7a46;
  m.floodlight(0xdfe8ff,()=>.12);
  const slab=(x,z,w,d,y,top,s={})=>{
    const ring=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]];
    prism(m,ring,y,top,white,0x8f8475);
    edges(ring,(p,l,i)=>curtain(m,p,l,y,top,{glass,floor:5.2,sill:.2,band:white,bay:4,open:.86,pier:steel,lit:.35,far:4,...s},i));
  };
  // Court and ramps inside the walls of the plot.
  prism(m,[[-24,29],[-23.8,6],[-27,5.8],[-27,-3.8],[-16.8,-3.8],[-16.6,-30.5],[28.3,-30.3],[28.4,20.8],[20.5,20.6],[20.5,28.9]],-7,2.4,0xa9a69e,0x8d9084);
  // Parking podium behind a screen of planting.
  slab(0,2,45,49,-6,34,{glass:[0x59665a,0x6b7a62],floor:4.8,sill:.3,lit:.15});
  if(detail)for(let j=0;j<6;j++)for(const p of [wall(0,26.5,0,1),wall(0,-22.5,0,-1)])panel(m,p,0,2+j*5.3,44,1.1,.45,green);
  const levels=[[0,0,38,30,37,52],[1.5,1,42,27,56.5,68],[-2,-1,36,31,71.5,86],[1,2,43,26,91,103],[-1,0,37,32,106,122],[2,-1,42,27,127,139],[0,1,38,30,142,156]];
  let last=34;
  levels.forEach(([x,z,w,d,y,top],i)=>{
    slab(x,z,w,d,y,top,{},i);
    m.box(x,y-1,z,w+3,1,d+3,0xa79a87);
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
  for(const [x,z] of [[-10,0],[10,0],[0,7]])m.tower(x,x?169:164,z,detail?6.6:6.6,1,6.6,0x9aa08f,detail?20:8);
  m.tower(0,164,-6,1.4,9,.4,night?glow(0xff4030):steel,6);
}
