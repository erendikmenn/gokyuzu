// The mosques of Casablanca, Tunis and Algiers and the Martyrs' Memorial.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { domeCap, ogive } from './landmark-ottoman.js';
import { block, edges, outwards, rect } from './landmark-tower-kit.js';

const gilt=m=>m.night?glow(0xffd679):0xd2a748;
// Three gilded balls on a rod, the largest below: the jamur of the Maghreb.
function jamur(m,x,z,y,h) {
  const g=gilt(m),r=h*.11;
  lathe(m,x,z,[[y,r*.25],[y+h*.1,r*.25,g],[y+h*.2,r,g],[y+h*.33,r,g],[y+h*.43,r*.25,g],[y+h*.5,r*.72,g],[y+h*.6,r*.72,g],[y+h*.68,r*.2,g],[y+h*.74,r*.42,g],[y+h*.8,r*.42,g],[y+h*.86,r*.15,g],[y+h,.05,g]],m.detail?8:5);
}
// Hipped roof of glazed tiles over a rectangle x0..x1, z0..z1.
function hip(m,x0,x1,z0,z1,y,rise,col) {
  const w=x1-x0,d=z1-z0,r=Math.min(w,d)/2,cx=(x0+x1)/2,cz=(z0+z1)/2;
  const a=[[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]];
  if(w>d) {
    const l=[x0+r,y+rise,cz],q=[x1-r,y+rise,cz];
    m.face(col,a[0],a[1],q,l);m.face(col,a[1],a[2],q);m.face(col,a[2],a[3],l,q);m.face(col,a[3],a[0],l);
  } else {
    const l=[cx,y+rise,z1-r],q=[cx,y+rise,z0+r];
    m.face(col,a[0],a[1],l);m.face(col,a[1],a[2],q,l);m.face(col,a[2],a[3],q);m.face(col,a[3],a[0],l,q);
  }
}
// Net of interlaced lozenges, the sebka, on a wall frame.
function sebka(m,p,x,y,w,h,cols,rows,d,col,r=.12) {
  const a=w/cols,b=h/rows,left=x-w/2;
  const bar=(i,j,k,l)=>m.face(col,p(left+i*a-r,y+j*b,d),p(left+i*a+r,y+j*b,d),p(left+k*a+r,y+l*b,d),p(left+k*a-r,y+l*b,d));
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
    bar(i,j,i+.5,j+.5);bar(i+1,j,i+.5,j+.5);bar(i+.5,j+.5,i,j+1);bar(i+.5,j+.5,i+1,j+1);
  }
}

const cream=0xe5dac2,rose=0xd3bd9c,zellij=0x2f8068,faience=0x5d998f,tile=0x2c6f58,carved=0xc4ae8a;

// Hassan II, 1993. The minaret turns its corner to the esplanade (+Z), the
// hall runs across behind it over the sea.
export function hassanII(m) {
  const {detail,night,box}=m,dark=night?glow(0xe0a24c):0x5b5140;
  m.floodlight(0xffe0b0,(code,x,y)=>y>60?.62-.0011*y:.5);
  const square=r=>[[0,r],[r,0],[0,-r],[-r,0]];
  const shaft=outwards(square(17.68)),low=(y,top,ring,col,roof=col)=>prism(m,ring,y,top,col,roof);
  low(-6,168,shaft,cream);
  edges(shaft,(p,w,i)=>{
    // Plain marble foot with a portal, three storeys of windows in blind
    // arches, then the net of green faience.
    panel(m,p,0,0,w,3,.1,rose);
    ogive(m,p,0,3,11.5,24,.12,carved);ogive(m,p,0,3,7.6,18.5,.22,zellij);ogive(m,p,0,3,5.2,14.6,.32,dark);
    for(const [y,h] of [[34,27],[66,27],[98,24]]) {
      panel(m,p,0,y,18.6,h,.12,rose);
      if(detail)for(let k=-1;k<=1;k++){ogive(m,p,k*5.8,y+1.6,4.6,h-4,.2,carved);ogive(m,p,k*5.8,y+4,2.2,h-13,.3,k||i%2?zellij:dark);}
      else ogive(m,p,0,y+2,12,h-4,.24,carved);
      if(detail)panel(m,p,0,y+h,21.5,1,.28,zellij);
    }
    // Pale net over carved stone, then 20 m of blue-green faience.
    panel(m,p,0,126.4,20.4,20,.14,rose);
    if(detail)sebka(m,p,0,126.4,20.4,20,5,3,.3,faience,.3);
    panel(m,p,0,146.4,w,1.4,.3,cream);panel(m,p,0,147.8,w,18.4,.22,faience);
    if(detail)sebka(m,p,0,147.8,w-1.4,18.4,6,3,.3,cream,.3);
    if(detail)for(const s of sides)panel(m,p,s*11.3,3,1.4,143,.26,rose);
    const c=detail?9:4;
    for(let k=0;k<c;k++)m.face(cream,p((k+.1)*w/c-w/2,168,0),p((k+.9)*w/c-w/2,168,0),p((k+.5)*w/c-w/2,171.6,0));
  });
  // Lantern under its ribbed white dome, 9 m across in the survey.
  const top=outwards(square(8.6));
  low(168,190,top,cream);
  edges(top,(p,w)=>{
    ogive(m,p,0,171,6.6,14,.12,zellij);ogive(m,p,0,171,4,10.6,.22,dark);
    panel(m,p,0,186.6,w,2.2,.2,zellij);
  });
  lathe(m,0,0,[[190,5],[191.4,5,cream]],detail?16:8,false);
  domeCap(m,0,191.4,0,4.8,5.4,detail?16:8,detail?4:2,cream,null,detail?1:0);
  jamur(m,0,0,196.6,13.4);
  // Hall: a cream base above the water, then the roofs in three steps.
  box(2.3,-12,-59.8,204,39,103.2,cream);
  box(2.3,27,-59.8,206,1,105.2,rose);
  for(const [s,z] of [[1,-8.2],[-1,-111.4]]) {
    const p=wall(2.3,z,0,s),c=detail?17:7;
    for(let j=0;j<c;j++) {
      const u=(j-(c-1)/2)*200/c,w=200/c*.62;
      if(s>0&&Math.abs(u+2.3)<16)continue;
      ogive(m,p,u,1,w*1.25,20,.1,rose);ogive(m,p,u,1,w,17.4,.2,carved);
      ogive(m,p,u,1,w*.62,13.4,.3,j%2?dark:zellij);
    }
    if(detail)for(let j=0;j<=c;j++) {
      const u=(j-c/2)*200/c;
      if(s<0||Math.abs(u+2.3)>=16)panel(m,p,u,-10,.9,36,.36,cream);
    }
    if(detail)panel(m,p,0,22.4,203,2.6,.24,zellij);
  }
  for(const s of sides) {
    const p=wall(2.3+s*102,-59.8,s,0),c=detail?9:3;
    for(let j=0;j<c;j++) {
      const u=(j-(c-1)/2)*98/c;
      ogive(m,p,u,1,98/c*.7,18,.1,rose);ogive(m,p,u,1,98/c*.42,14,.2,j%2?zellij:dark);
    }
  }
  // Two stair turrets on the side of the ocean.
  if(detail)for(const x of [-14.8,12.8])box(x,-12,-113,9.4,37,3,cream);
  // Lower green roofs, the clerestory and the great sliding roof.
  const step=(x0,x1,z0,z1,y,rise,w)=>{
    m.skin(rect(x0,x1,z0,z1).map(([x,z])=>[x,y,z]),rect(x0+w,x1-w,z0+w,z1-w).map(([x,z])=>[x,y+rise,z]),tile,false);
  };
  step(-90,92.6,-104.6,-21.8,28,8,6);
  const wing=(x0,x1,z0,z1,y,h,rise)=>{
    const ring=rect(x0,x1,z0,z1);
    block(m,ring,y,y+h,{wall:cream,roof:cream,glass:[rose],floor:h,bay:5.4,open:.6,pier:cream,deep:.35,lit:.5,band:zellij,sill:.16,far:2});
    hip(m,x0-1.2,x1+1.2,z0-1.2,z1+1.2,y+h,rise,tile);
  };
  box(1.3,28,-63.2,172,8.2,72,cream);
  wing(-83.9,85.5,-99.8,-30.6,36,6,0.01+8);
  wing(-34.4,43,-91,-40.5,40,14.5,9);
  // Arcades of the esplanade, open towards the foot of the minaret.
  const court=[[-61.2,-8.1],[-61.3,16.7],[-63.8,16.8],[-63.7,35.7],[-53.5,40.6],[-11.7,59.2],[-12.1,60.7],[-.8,66],[11.2,59.4],[50.7,35.3],[61.3,29.2],[61.1,17.3],[59.6,17.4],[59.2,-8.1],
    [50.3,-8.1],[50.5,13.4],[50.4,20.9],[45.7,25.1],[5.6,48.2],[-.7,50.6],[-6.8,48.9],[-46.8,27.3],[-51,23],[-52.9,16.2],[-52.7,-8.1]];
  prism(m,court,-6,9.4,cream,0xb9c4b0);
  edges(outwards(court),(p,w)=>{
    if(w<7)return;
    const c=Math.max(1,Math.round(w/(detail?5.4:14)));
    for(let j=0;j<c;j++)ogive(m,p,(j-(c-1)/2)*w/c,0,w/c*.66,7.2,.1,night?glow(0xb27a3a):0x8f8064);
    if(detail)panel(m,p,0,8.2,w-.3,.8,.15,zellij);
  });
  for(const [x,z] of [[-57.5,26.5],[-.6,58],[55.5,23.5]]) {
    box(x,9.4,z,11,5.6,11,cream);
    box(x,15,z,12.4,3.6,12.4,tile,.2,.2);
  }
  // Rounded library range at the east end with its three pavilions.
  const east=[[104.3,-17],[104.3,-103],[127.5,-103.4],[135.6,-101.3],[144.3,-97.3],[151.6,-91.8],[157.4,-85.1],[161.8,-77.4],[164.3,-68.6],[167.8,-68.8],[168.3,-49.9],[163.9,-49.7],[160.8,-41.5],[153.5,-30.2],[140.1,-21],[125.4,-16.7]];
  prism(m,east,-10,14.4,cream,0xcfc5b0);
  edges(outwards(east),(p,w)=>{
    if(w<5||w>80)return;
    const c=Math.max(1,Math.round(w/(detail?5.6:9)));
    for(let j=0;j<c;j++)ogive(m,p,(j-(c-1)/2)*w/c,1,w/c*.6,9.6,.1,(j&1)?zellij:dark);
    if(detail)panel(m,p,0,12.2,w-.2,1,.14,zellij);
  });
  for(const [x,z,r] of [[112.7,-27.1,7.4],[113.8,-60.1,9],[129,-59.2,6.2]]) {
    box(x,14.4,z,2*r,5.4,2*r,cream);
    box(x,19.8,z,2*r+1.6,r*.6,2*r+1.6,tile,.2,.2);
  }
}

// Al-Zaytuna in the middle of the medina: prayer hall to the south-east
// (+Z), its two ribbed domes on the axis and the minaret of 1894.
export function zaytuna(m) {
  const {detail,night,box}=m,lime=0xeee4cf,ochre=0xcfae7a,buff=0xdccaa4,roof=0xe9e4d6,dark=night?glow(0xd9a556):0x54483a;
  m.floodlight(0xffdca4,(code,x,y)=>.42);
  const outer=[[35.2,42.2],[40.4,-16],[3.5,-22.7],[4,-26.4],[-2.3,-27.1],[-2.7,-23.8],[-19.4,-27.1],[-27.8,-27.4],[-28,-23.1],[-33.2,-22.4],[-34.3,-6.2],[-27.9,-5.6],[-30.3,51],[26,49.5],[39.5,49],[39.9,42.7]];
  const yard=[[-25,16.1],[22.4,16.1],[26.1,-15.9],[-19.5,-22.2],[-19.7,-17.8],[-23.3,-18]];
  // Hall, then galleries of single prisms between the court and the street.
  const part=(ring,h,col=lime)=>prism(m,ring,-5,h,col,roof);
  part([[-29.2,16.1],[37.5,16.1],[35.2,42.2],[39.9,42.7],[39.5,49],[26,49.5],[-30.3,51]],7.4);
  part([[22.4,16.1],[37.5,16.1],[40.4,-16],[26.1,-15.9]],6.2);
  part([[26.1,-15.9],[40.4,-16],[3.5,-22.7],[4,-26.4],[-2.3,-27.1],[-2.7,-23.8],[-19.4,-27.1],[-19.5,-22.2]],6.2);
  part([[-29.2,16.1],[-25,16.1],[-23.3,-18],[-28,-23.1],[-33.2,-22.4],[-34.3,-6.2],[-27.9,-5.6]],6.2);
  // Arcades around the court. The narthex before the hall is the grandest.
  const ring=outwards(yard).reverse();
  ring.forEach((a,i)=>{
    const b=ring[(i+1)%ring.length],w=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(w<6)return;
    const p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,(a[1]-b[1])/w,(b[0]-a[0])/w),hall=a[1]>10&&b[1]>10,c=Math.round(w/(detail?3.7:8));
    for(let j=0;j<c;j++) {
      const u=(j-(c-1)/2)*w/c;
      ogive(m,p,u,0,w/c*.78,hall?6:4.9,.07,dark);
      if(detail)panel(m,p,u+w/c/2,0,.45,3.6,.16,0xf4eee0);
    }
    // Merlons, seen from the court and over the roofs.
    if(detail)for(let j=0;j<w/1.6;j++) {
      const u=j*1.6-w/2+.8,y=hall?7.4:6.2,q=(x,h,d)=>p(u+x,y+h,d);
      m.face(lime,q(-.4,0,-.02),q(.4,0,-.02),q(.4,.7,-.02),q(-.4,.7,-.02));
      m.face(lime,q(.4,0,-.4),q(-.4,0,-.4),q(-.4,.7,-.4),q(.4,.7,-.4));
    }
  });
  const dome=(z,r,y)=>{
    box(0,7.4,z,r*2.3,y-7.4,r*2.3,lime);
    if(detail)for(let i=0;i<4;i++){const a=i*tau/4,p=wall(r*1.15*Math.sin(a),z+r*1.15*Math.cos(a),Math.sin(a),Math.cos(a));for(const u of [-1,0,1])ogive(m,p,u*r*.68,8,r*.46,y-8.6,.07,u?ochre:dark);}
    lathe(m,0,z,[[y,r*1.02],[y+1.4,r*1.02,ochre],[y+1.5,r*.97,lime]],detail?16:8,false);
    domeCap(m,0,y+1.5,z,r*.97,r*1.02,detail?16:8,detail?4:2,0xe9e2d0,null,detail?1:0);
    jamur(m,0,z,y+1.4+r,1.9);
  };
  dome(18.6,3.5,12);dome(45,3.3,11.2);
  if(detail)for(let j=0;j<7;j++)for(let i=0;i<14;i++)if(Math.abs(i-6.5)>1||(j>0&&j<5))m.face(0xddd6c5,...m.rect(-24+i*4.3,7.43,19+j*4.6,.5,3.6));
  // Small windows high in the walls on the souks.
  if(detail)edges(outwards(outer),(p,w)=>{if(w>9)for(let j=0;j<Math.floor(w/5);j++)panel(m,p,(j-(Math.floor(w/5)-1)/2)*5,3.9,.9,1.3,.06,dark);});
  // Minaret of 43 m: ochre fields under a net of white limestone.
  const x=-23.7,z=-22.7;
  box(x,-5,z,8.2,38.6,8.2,buff);
  if(detail)for(const s of [0,1,2,3]){const a=s*tau/4,p=wall(x+4.1*Math.sin(a),z+4.1*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,12,6.4,17.4,.06,ochre);}
  for(let i=0;i<4;i++) {
    const a=i*tau/4,p=wall(x+4.1*Math.sin(a),z+4.1*Math.cos(a),Math.sin(a),Math.cos(a));
    panel(m,p,0,8,8.2,.8,.12,lime);panel(m,p,0,30.4,8.2,1.4,.14,lime);
    if(detail){sebka(m,p,0,12,6.4,17.4,4,6,.12,lime,.1);for(const s of sides)panel(m,p,s*3.75,8.8,.7,21.6,.12,lime);}
    else panel(m,p,0,12,6,17.4,.1,0xdec69b);
    for(const u of [-1.6,1.6])ogive(m,p,u,8.9,1.4,2.8,.1,dark);
    if(detail)for(let k=0;k<6;k++)panel(m,p,(k-2.5)*1.36,33.6,.85,1.1,-.02,lime);
  }
  box(x,33.6,z,4.6,5.2,4.6,buff);
  for(let i=0;i<4;i++){const a=i*tau/4,p=wall(x+2.3*Math.sin(a),z+2.3*Math.cos(a),Math.sin(a),Math.cos(a));ogive(m,p,0,34.4,2.2,3.6,.08,dark);panel(m,p,0,38.2,4.6,.6,.1,lime);}
  m.box(x,38.8,z,4.6,2.1,4.6,zellij,.3,.3);
  jamur(m,x,z,40.8,2.2);
}

// Djamaa el Djazaïr, 2019: the highest minaret on earth, a courtyard and the
// square hall under its dome, in line from west to east (+X).
export function djamaa(m) {
  const {detail,night,box}=m,stone=0xe3dccd,sand=0xcbbfa9,glass=night?glow(0xf0d6a2):0x5e7480;
  m.floodlight(0xffe6c0,(code,x,y)=>x<40?.62-.0009*y:.46);
  // The shaft: corner piers around five fields of lattice, glazed halls
  // between them.
  box(0,-6,0,26.8,46,26.8,stone);
  box(0,40,0,26.8,198,26.8,sand);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,p=wall(13.4*Math.sin(a),13.4*Math.cos(a),Math.sin(a),Math.cos(a));
    ogive(m,p,0,0,9,24,.14,glass);
    for(let k=0;k<5;k++) {
      const y=41+k*39.4;
      panel(m,p,0,y,19.6,31.4,.16,detail?0x8d8f8a:0xb1a998);
      panel(m,p,0,y+32.6,24,5.4,.2,glass);
      if(detail)sebka(m,p,0,y,19.6,31.4,5,6,.34,stone,.34);
    }
    for(const s of sides)panel(m,p,s*11.6,40,3.6,198,.45,stone);
  }
  // Glazed crown of the museum and the lookout.
  box(0,238,0,24.6,2,24.6,stone);
  box(0,240,0,20.4,17,20.4,glass);
  for(let i=0;i<4;i++) {
    const a=i*tau/4,p=wall(10.2*Math.sin(a),10.2*Math.cos(a),Math.sin(a),Math.cos(a)),c=detail?9:3;
    for(let k=0;k<=c;k++)panel(m,p,(k/c-.5)*19.8,240,detail?.55:1.2,17,.3,stone);
    if(detail)for(const y of [245.4,251])panel(m,p,0,y,20,.7,.34,stone);
  }
  box(0,257,0,21.4,1,21.4,stone);
  box(0,258,0,12,3.4,12,sand);
  jamur(m,0,0,259.4,5.6);
  // Galleries of the forecourt, carried by the flower columns.
  const gallery=[[-14.3,-50],[134.7,-50.7],[134.9,106.5],[-11.7,105.1],[-12.2,74.4],[109.1,75.1],[108.9,-23.7],[-13.9,-22.7]];
  prism(m,gallery,-5,13,stone,0xd9d3c6);
  edges(outwards(gallery),(p,w)=>{
    const c=Math.round(w/(detail?6.1:16));
    for(let j=0;j<c;j++) {
      const u=(j-(c-1)/2)*w/c;
      panel(m,p,u,0,w/c*.8,9.4,.1,night?glow(0xb98d50):0x77705f);
      if(detail){m.face(stone,p(u+w/c*.5-.35,5.6,.2),p(u+w/c*.5+.35,5.6,.2),p(u+w/c*.5+2,9.6,.2),p(u+w/c*.5-2,9.6,.2));}
    }
  });
  // Prayer hall, 145 m square, with a second square above it.
  const hall=(x0,x1,z0,z1,y,h,seed)=>{
    prism(m,rect(x0,x1,z0,z1),y,y+h,stone,0xe0dace);
    edges(outwards(rect(x0,x1,z0,z1)),(p,w)=>{
      const c=Math.round(w/(detail?7.2:24));
      panel(m,p,0,Math.max(0,y)+h*.12,w*.94,(y<0?h+y:h)*.62,.1,0xa9a191);
      for(let j=0;j<c;j++) {
        const u=(j-(c-1)/2)*w*.94/c;
        if((j+seed)%2)panel(m,p,u,Math.max(0,y)+h*.12,w/c*.5,(y<0?h+y:h)*.62,.2,glass);
        if(detail)panel(m,p,u+w*.47/c,Math.max(0,y)+h*.12,.8,(y<0?h+y:h)*.62,.34,stone);
      }
    });
  };
  hall(140.1,288.6,-43.3,107.8,-5,27.5,0);
  hall(166,261,-16.2,80.8,22.5,12,1);
  hall(190,237,8.6,55.6,34.5,10.5,0);
  const cx=213.5,cz=32.2,n=detail?40:16;
  lathe(m,cx,cz,[[45,24.6],[47,25,stone]],n,false);
  // The dome is an ornamental lattice: lit through at night.
  domeCap(m,cx,47,cz,25,21.4,n,detail?9:4,night?glow(0xb99158):0xd9cfba,null,detail?2:0);
  jamur(m,cx,cz,68.2,4.4);
}

// Maqam Echahid, 1982: three palm leaves of concrete, 92 m high, that meet at
// 47 m around a turret with a dome. The mast on it reaches 96 m.
export function maqam(m) {
  const {detail,night,face}=m,pale=0xd5cfc2,inner=0xb3ac9e,trim=0xe4dfd3;
  m.floodlight(0xfff0d0,(code,x,y)=>.66-.003*y);
  // height, distance of the spine, half width, how far the edges fold in
  // Its plan is that of the surveyed outline: 6 m at the foot, 22 m where a
  // leaf is broadest, and edges that meet the next leaf below the turret.
  const s=[[-10,46,2.8,1.8],[0,41,3.2,2.4],[6,35,6.8,4],[13,29,10.4,6],[21,23.4,11.2,7],[30,18,10.4,7],[40,13.4,8.8,6.6],[47,11.4,8.3,5.8],[56,10.4,6.8,4.4],[66,9.8,5.4,3],[76,9.7,4.6,2.4],[88,10.2,4.2,2.2]];
  const rows=detail?s:s.filter((_,i)=>i%2===1||i===0);
  for(let k=0;k<3;k++) {
    const a=(73+k*120)*Math.PI/180,u=Math.sin(a),v=Math.cos(a);
    const at=(r,w,y)=>[r*u+w*v,y,r*v-w*u];
    const cut=([y,r,w,f])=>[at(r-f,-w,y),at(r,-w*.12,y),at(r,w*.12,y),at(r-f,w,y),at(r-f-1.1,w*.92,y),at(r-2.2,0,y),at(r-f-1.1,-w*.92,y)];
    let prev=cut(rows[0]);
    for(const row of rows.slice(1)) {
      const next=cut(row);
      for(let i=0;i<7;i++) {
        const j=(i+1)%7;
        face(i<3?i===1?trim:pale:inner,prev[i],prev[j],next[j],next[i]);
      }
      prev=next;
    }
    // The tip is forked: each edge runs up into a horn.
    face(inner,prev[0],prev[1],prev[5],prev[6]);face(inner,prev[1],prev[2],prev[5]);face(inner,prev[2],prev[3],prev[4],prev[5]);
    for(const [i,j,q] of [[0,1,6],[3,2,4]]) {
      const tip=[prev[i][0]*1.02,92,prev[i][2]*1.02],ring=i?[prev[j],prev[i],prev[q]]:[prev[i],prev[j],prev[q]];
      face(pale,ring[0],ring[1],tip);face(inner,ring[1],ring[2],tip);face(inner,ring[2],ring[0],tip);
    }
  }
  // The turret in the fork, an arcade under its dome, and the lattice mast.
  const lamp=night?glow(0xf5cf86):0x55656c;
  lathe(m,0,0,[[42,.4],[46,4.2,inner],[64,4.2,pale],[64,4.9,trim],[65,4.9,trim],[65,4.3,inner],[69,4.3,lamp],[69,5,trim],[70.4,5,trim]],detail?20:8,false);
  if(detail)for(let i=0;i<10;i++){const a=i*tau/10;m.beam([4.6*Math.sin(a),65,4.6*Math.cos(a)],[4.6*Math.sin(a),69,4.6*Math.cos(a)],.26,trim);}
  // Lattices of the stair, seen between the leaves.
  for(const a of [13,133,253].map(d=>d*Math.PI/180))panel(m,wall(0,0,Math.sin(a),Math.cos(a)),0,49,1.7,13.4,4.3,lamp);
  domeCap(m,0,70.4,0,4.9,5.4,detail?20:8,detail?5:2,0xe9e6dc,null,0);
  const at=(k,y,q)=>{const a=k*tau/3;return [q*Math.sin(a),y,q*Math.cos(a)];};
  for(let k=0;k<3;k++) {
    m.beam(at(k,74.6,1.2),at(k,94,.4),detail?.16:.3,0x8d9190);
    if(detail)for(let j=0;j<5;j++)m.beam(at(k,75+j*3.6,1.15-j*.15),at(k+1,78.6+j*3.6,1-j*.15),.1,0x8d9190);
  }
  lathe(m,0,0,[[94,.4],[96,.15,night?glow(0xff3a28):0xd8dad8]],5);
}
