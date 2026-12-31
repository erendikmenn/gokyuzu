// Miami: the Freedom Tower on Biscayne Boulevard and the first building of
// the Fontainebleau on the beach. -Z is north in both.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, curtain, edges, outwards, rect } from './landmark-tower-kit.js';

// Schultze and Weaver's news tower of 1925, after the Giralda of Seville.
// Local origin: the axis of the tower.
export function freedomTower(m) {
  const {detail,night,box}=m,cream=0xe6cd97,trim=0xf1ead8,tile=0xa8684c,pane=0x4b5257,k=detail?16:6;
  m.floodlight(0xffdca8,(code,x,y)=>code===pane?.05:y>20?.8:.4);
  const s={wall:cream,roof:0xb9ab92,glass:[pane,0x545d62],floor:5.4,sill:.36,band:cream,bay:4.4,open:.42,pier:cream,deep:.3,lit:.3,foot:1,cope:1.4,far:2};
  const base=[[-22.8,19.3],[-46.6,19],[-47.3,-16],[-6.9,-16.9],[-6.9,-18.1],[6.3,-18.4],[7.1,17.6],[-22.8,18.3]];
  block(m,base,-7,18.6,s,2);
  edges(outwards(base),(p,w)=>{if(w<3)return;
    panel(m,p,0,17.4,w,1.6,.5,trim);
    if(!detail)return;
    // String courses, and balusters on the parapet.
    panel(m,p,0,6,w,.5,.45,trim);panel(m,p,0,.2,w,.9,.45,trim);
    for(let i=0;i<w/2.2-1;i++)panel(m,p,(i+1)*2.2-w/2,19,.9,.8,-.1,trim);
  });
  // The great hall behind the tower under two tiled roofs.
  for(const [x0,x1,z0,z1] of [[-24.3,-6.2,-10.8,10.9],[-47,-24.3,-4.7,7.5]]) {
    block(m,rect(x0,x1,z0,z1),18.6,22.4,{...s,floor:3.6,foot:18.7,cope:.4},4);
    const z=(z0+z1)/2,x=(x0+x1)/2;
    m.skin([[x0-.4,22.4,z1+.5],[x1+.4,22.4,z1+.5],[x1+.4,22.4,z0-.5],[x0-.4,22.4,z0-.5]],[[x-.4*(x1-x0),25.2,z+.05],[x+.4*(x1-x0),25.2,z+.05],[x+.4*(x1-x0),25.2,z-.05],[x-.4*(x1-x0),25.2,z-.05]],tile);
  }
  // Shaft, with a blind arcade under its cornice.
  block(m,rect(-6.2,6.2,-6.8,6.8),18.6,46.4,{...s,floor:3.5,bay:3.1,open:.4,foot:19,cope:5},7);
  box(0,46.4,0,13.8,1.5,15,trim);
  for(const [nx,nz,w,d] of [[0,1,12.4,6.8],[0,-1,12.4,6.8],[1,0,13.6,6.2],[-1,0,13.6,6.2]]) {
    const p=wall(0,0,nx,nz);
    for(let i=-1;i<=1;i++) {
      panel(m,p,i*w/3.3,41.8,2.1,3.2,d+.14,night?glow(0xe8b878):pane);
      if(detail)panel(m,p,i*w/3.3,41.2,2.9,.5,d+.5,trim);
    }
    // Main entrance.
    if(nx===1){panel(m,p,0,0,8,9.5,7.6,trim);panel(m,p,0,0,4,7.6,7.75,pane);}
  }
  if(detail)for(const x of sides)for(const z of sides)lathe(m,x*5.8,z*6.4,[[47.9,.7],[49.6,.65,trim],[51.8,.1,trim]],6,true);
  // Belfry stage, drum with columns, lantern and beacon.
  block(m,rect(-4.3,4.3,-4.6,4.6),47.9,56.8,{...s,floor:8.4,bay:2.9,open:.45,foot:48.6,cope:1.2,lit:.8},3);
  box(0,56.8,0,9.8,1.1,10.4,trim);
  lathe(m,0,0,[[57.9,2.2],[68.4,2.2,night?glow(0xd9a868):0xb39d74]],k,false);
  lathe(m,0,0,[[67.6,3.4],[69.2,3.5,trim],[69.3,2.8,trim],[71.2,2.6,tile],[73,1.7,tile],[73.1,1.4,trim]],k,true);
  for(let i=0;i<(detail?12:5);i++) {
    const a=i*tau/(detail?12:5);
    m.beam([2.95*Math.sin(a),57.9,2.95*Math.cos(a)],[2.95*Math.sin(a),67.7,2.95*Math.cos(a)],.3,trim);
  }
  lathe(m,0,0,[[73,1.1],[75.6,1.05,night?glow(0xffe3a0):0x9c8a66],[75.7,1.45,trim],[76.6,.9,tile],[77.7,.2,tile],[80.6,.06,trim]],detail?10:5,true);
}

// Morris Lapidus's crescent of 1954: eleven storeys of blue-green glass and
// white bands on a pedestal, 29 bays long and 150 feet high.
const crescent=[[-50.6,50.7],[-50,42.2],[-48.7,33.8],[-46,25.7],[-42.4,18],[-37.9,10.8],[-32.6,4.1],[-26.5,-1.8],[-19.8,-7],[-12.4,-11.3],[-4.7,-14.8],[3.5,-17.3],[11.9,-18.7],[20.4,-19.2],[43.9,-19],
  [42.8,2.9],[18.1,1.5],[8.5,3.1],[-1.2,6.7],[-6.6,9.8],[-14.3,16],[-19.4,21.9],[-23.4,28.2],[-26.5,35],[-28.3,41.1],[-29.4,50],[-30.5,64.8],[-51.1,64.8]];
const pedestal=[[-29.2,49.8],[-30.6,64.8],[-51.2,64.8],[-50.2,43],[-48.5,33],[-45.2,24.5],[-41.9,17],[-45.5,13.5],[-46.4,9],[-46.9,.4],[-49.1,-11.9],[-55.5,-20.5],[-56.6,-25.9],[-53.9,-42],[-50.1,-41.5],[-48,-50.6],[-42.6,-50.6],[-38.3,-96.2],[-38.3,-116.6],[-21.1,-114.5],[24,-105.9],[108.8,-94.6],[101.3,-40.4],[95.4,-39.3],[93.8,-26.4],[82.5,-28],[77.7,6.3],[71.2,5.2],[70.1,11.1],[72.8,11.1],[76,35.8],[48.1,31.6],[44.9,7.4],[43.3,7.4],[40.1,30.5],[33.6,31],[32.6,35.8],[18.1,34.2],[5.7,33.2],[-3.4,36.4],[-9.9,43.9],[-14.2,47.1],[-24.4,49.8]];
export function fontainebleau(m) {
  const {detail,night,box}=m,white=0xf2f1ec,shade=0xd9d8d2,deck=0xc6bda8,glass=[0x4f8790,0x5b939b,0x477a85];
  const at=r=>r.map(([x,z])=>[x+4.2,z-23]);
  const low=at(pedestal),plan=outwards(at(crescent));
  prism(m,low,-4,6.4,shade,deck);
  edges(outwards(low),(p,w)=>{if(detail&&w>6)panel(m,p,0,1.2,w-1.5,3.6,.12,night?glow(0xe9cf9c):0x4a646b);});
  // Set-back storey of columns, then eleven floors and a blind attic.
  prism(m,plan,6.4,45.7,white,shade);
  edges(plan,(p,w,i)=>{
    panel(m,p,0,6.6,w,2.8,.1,night?glow(0xf0d6a2):0x44545a);
    curtain(m,p,w,9.8,43.2,{glass,floor:3.036,sill:.52,band:white,bay:4.2,lit:.3,far:detail?1:2,blank:1},i);
    panel(m,p,0,43.2,w,2.5,.3,white);
    // Mullions of the window bands, a room of 4.2 m between two of them.
    const n=Math.round(w/4.2);
    if(detail)for(let j=0;j<11;j++)for(let k=0;k<n;k++)panel(m,p,((k+.5)/n-.5)*w,9.8+(j+.52)*3.036,.16,1.42,.11,0xc9cfcd);
  });
  // The stair tower and lift houses on the roof.
  for(const [x,z,w,d,h] of [[30,-8.5,12,8,5],[-24,8,9,9,6],[-39,54,8,7,4.5]])box(x+4.2,45.7,z-23,w,h,d,white);
  if(detail)for(let i=0;i<10;i++)box(38+i*5+4.2,6.4,-60-23+i*.7,2.4,2.6,2.4,i%2?0x3f8c94:white);
  // The free-form pool in the garden and its row of cabanas.
  for(const [x,z,w,d] of [[58,-10,26,12],[68,-20,14,9]])box(x+4.2,6.4,z-23,w,.15,d,night?glow(0x4fb6c4):0x3f9fb4);
}
