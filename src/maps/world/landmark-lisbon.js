// Lisbon: Belém Tower, the Jerónimos Monastery, the Praça do Comércio with
// its arch, the cathedral, the Santa Justa lift and Cristo Rei.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, figure, glow, hip, inset, lathe, pane, panel, pipe, prism, range, ridged, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';
import { rose } from './landmark-gothic.js';

const dark=0x2f3032, lioz=0xcdc2a9, edge=0xe2d9c4, worn=0xa69b85;

// Upright battlements along the line from a to b.
function merlons(m,a,b,y,{h=1.3,w=.95,gap=1.7,t=.45,col=lioz}={}) {
  const l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(l/gap)),at=s=>[a[0]+(b[0]-a[0])*s/l,a[1]+(b[1]-a[1])*s/l];
  if(!m.detail){range(m,a,b,t,y,y+h*.6,0,col,col);return;}
  range(m,a,b,t,y,y+h*.35,0,col,col);
  for(let i=0;i<n;i++) {
    const c=(i+.5)*l/n;
    range(m,at(c-w/2),at(c+w/2),t,y+h*.35,y+h,0,col,edge);
  }
}

// Pilaster or buttress in front of the wall frame p, with its two sides.
function pilaster(m,p,u,y,w,h,d,col) {
  const l=u-w/2,r=u+w/2,t=y+h;
  panel(m,p,u,y,w,h,d,col);
  m.face(col,p(r,y,d),p(r,y),p(r,t),p(r,t,d));
  m.face(col,p(l,y),p(l,y,d),p(l,t,d),p(l,t));
  m.face(col,p(l,t,d),p(r,t,d),p(r,t),p(l,t));
}

// Watch turret on a corbel, with a ribbed dome.
function bartizan(m,x,z,y,r,h,col=lioz) {
  const n=m.detail?12:6;
  lathe(m,x,z,[[y-r*1.4,r*.25],[y,r,col],[y+.25,r*1.12,edge],[y+.5,r,edge],[y+h,r,col],[y+h+.25,r*1.14,edge],
    [y+h+r*.75,r*.92,col],[y+h+r*1.35,r*.45,col],[y+h+r*1.7,.12,edge],[y+h+r*2.3,.05,edge]],n);
  if(!m.detail)return;
  for(let i=0;i<6;i++) {
    const a=(i+.5)*tau/6,p=wall(x+r*Math.cos(tau/24)*Math.sin(a),z+r*Math.cos(tau/24)*Math.cos(a),Math.sin(a),Math.cos(a));
    panel(m,p,0,y+h*.42,r*.3,h*.36,.06,dark);
  }
}

// The bastion with its guns points down the river bank at +Z.
export function belemTower(m) {
  const {box,detail}=m;
  wash(m,[dark],.78,0xffdca4,.004);
  const plan=[[-12.7,3],[-13,27.8],[-5.4,34.1],[4.6,34.4],[12,28],[12.3,3]];
  prism(m,[[-14.2,1.5],[-14.4,28.5],[-5.6,35.6],[4.8,35.8],[13.6,28.7],[13.9,1.3]],-5,.6,worn);
  prism(m,plan,.5,7.4,lioz,worn);
  for(let i=0;i<5;i++) {
    const a=plan[i],b=plan[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
    range(m,a,b,.7,6.5,7,0,edge,edge);
    merlons(m,a,b,7.4,{h:1.7,w:1.1,gap:1.6});
    const p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,-(b[1]-a[1])/l,(b[0]-a[0])/l),n=i===0||i===4?5:2;
    for(let j=0;j<n;j++)panel(m,p,(j+.5)*l/n-l/2,2,1.9,1.5,.08,dark);
  }
  for(const [x,z] of plan)bartizan(m,x,z,7.2,1.35,3.2);
  // The well of the bastion below its parapet.
  box(0,7.4,16.2,7,1,12.2,lioz);
  box(0,8.42,16.2,5.6,.04,10.8,dark);
  if(detail) {
    for(const s of sides)for(let i=0;i<4;i++)box(s*3.1,8.4,11.2+i*3.3,.5,1.3,.5,edge);
    box(0,7.4,9.3,1.6,3,1.2,edge);figure(m,0,10.4,9.3,2,edge);spire(m,0,9.3,12.4,.7,1.8,edge,6,edge);
  }
  // Gatehouse on the land side.
  box(9.7,-5,-3.1,5.6,12.6,4.2,lioz);merlons(m,[7,-5.2],[12.5,-5.2],7.6);
  panel(m,wall(9.7,-5.2,0,-1),0,2,2.2,3.4,.1,dark);
  // Tower: a wide lower part, its gallery, and the narrower top storey.
  box(0,-5,0,13.8,28.4,13.8,lioz);
  box(0,11.2,0,14.3,.5,14.3,edge);
  box(0,22.6,0,14.8,1.2,14.8,edge);
  box(0,23.4,0,12.1,5.4,12.1,lioz);
  box(0,28.5,0,12.7,.5,12.7,edge);
  const ring=(r,y,o)=>{const c=[[-r,-r],[-r,r],[r,r],[r,-r]];c.forEach((a,i)=>merlons(m,a,c[(i+1)%4],y,o));};
  ring(7.1,23.8,{h:1.3,gap:1.75});
  ring(6,29,{h:1,gap:1.5,w:.8});
  for(const a of sides)for(const b of sides)bartizan(m,a*6,b*6,27.6,.95,2.4);
  walls(0,0,13.8,13.8).forEach(([p],i)=>{
    // The river front carries the long loggia, the others one balcony.
    const w=i===0?10.4:3.4,n=i===0?7:2,y=12.4;
    for(const [u,v,b,h,d,c] of detail?[[0,y-.6,w+.6,.7,1.5,edge],[0,y,w,1.1,1.4,lioz],[0,y+4.2,w+.6,.5,1.6,edge]]:[[0,y-.6,w,5.3,1.4,lioz]]) {
      const o=p(u,v,d/2-.1);box(o[0],v,o[2],i%2?d:b,h,i%2?b:d,c);
    }
    if(detail) {
      const o=p(0,0,.55);box(o[0],y+1.1,o[2],i%2?1.1:w-.2,3.2,i%2?w-.2:1.1,lioz);
      for(let j=0;j<n;j++)m.arch(...p((j+.5)*w/n-w/2,y+1.2,1.14),angle(p),w/n*.7,2.8,dark,edge);
      for(let j=0;j<=n;j++){const u=j*w/n-w/2,a=p(u,y-2,.1),b=p(u,y-.6,1.3);m.beam(a,b,.22,edge);}
      const g=[p(-w/2-.3,y+4.7,1.6),p(w/2+.3,y+4.7,1.6),p(w/2+.3,y+5.7,0),p(-w/2-.3,y+5.7,0)];
      m.face(edge,...g);
      if(i===0){panel(m,p,0,18.6,2.6,3,.2,edge);for(const s of sides)m.tower(...p(s*3.4,19.2,.3),.7,1.4,.5,edge,8);}
      else for(const s of sides)m.arch(...p(s*2.6,18.4,.08),angle(p),1.3,2.6,dark,edge);
      for(const s of sides)m.arch(...p(s*4.4,6.4,.08),angle(p),.9,2.2,dark,edge);
    } else panel(m,p,0,y+1.1,w-1,2.6,1.4,dark);
    const q=walls(0,0,12.1,12.1)[i][0];
    if(detail)for(const s of sides)m.arch(...q(s*2.2,24.4,.08),angle(q),1.3,2.8,dark,edge);
  });
}

// A round-headed window with a heavy carved frame.
function bay(m,p,u,y,w,h) {
  if(!m.detail){panel(m,p,u,y,w,h,.15,pane(m,p,u,y));return;}
  panel(m,p,u,y-1,w+2.2,h+2.4,.2,edge);
  m.arch(...p(u,y,.3),angle(p),w,h,pane(m,p,u,y),edge);
  for(const s of sides)panel(m,p,u+s*(w/2+.8),y-1.6,.45,h+4,.45,lioz);
  spire(m,...(([x,,z])=>[x,z])(p(u,0,.35)),y+h+1.4,.5,2.2,edge,5,edge);
}

// The long south front faces the river at -Z, the church is its east end.
export function jeronimos(m) {
  const {box,detail}=m, plaster=0xd9d1c0, garden=0x6f7a4d, roof=0xa9654a;
  wash(m,[dark,garden,roof],.72,0xffdfae,.004);
  const pins=(a,b,n,y,h=3)=>{if(detail)for(let i=0;i<=n;i++)spire(m,a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,y,.5,h,edge,4,edge);};
  // West wing: vaulted rooms below, the dormitory with its pointed windows above.
  const wing=(x,w,z,d,top,rise)=>{
    block(m,x,z,w,d,-4,top,lioz,{cornice:edge,out:.4});
    ridged(m,x,z,w,d,top+.2,rise,'x',roof,{end:lioz});
  };
  wing(8.7,93.4,-41.7,11.4,13.4,3);wing(114,74,-41.7,11.4,13.4,3);
  for(const [x,w] of [[8.7,93.4],[114,74]]) {
    const p=wall(x,-47.4,0,-1),n=Math.round(w/7.4);
    windows(m,p,{w,n:n,rows:[[7,4.4]],size:.36,trim:edge,shape:'pointed',lip:.35});
    windows(m,p,{w,n:n,rows:[[.6,3.6]],size:.4,trim:edge,shape:'round'});
    if(detail)for(let i=0;i<=n;i++)pilaster(m,p,(i-n/2)*w/n,-3,.9,16,.5,edge);
    pins([x-w/2,-47],[x+w/2,-47],n,14);
    windows(m,wall(x,-36,0,1),{w,n:Math.round(w/6),rows:[[2,3],[7.4,3]],size:.3});
  }
  // Pavilion in the middle, and the western end below its two towers.
  for(const [x,w,z,d,h] of [[66.2,21.4,-36.5,30.4,17.5],[156.3,11.4,-41,15.8,14.4]]) {
    block(m,x,z,w,d,-4,h,lioz,{cornice:edge,out:h>15?.5:.2,bay:h>15?5.4:6.6,rows:[[2,4.4],[9.6,4.6]].map(([y,t])=>[y,h>15?t:t-.6]),size:h>15?.36:.26,trim:edge,shape:'round'});
    hip(m,x,z,w+.6,d+.6,h+.2,h>15?5:3,roof,Math.min(w,d)/2-1.4);
    if(h>15)for(const a of sides)for(const b of sides)bartizan(m,x+a*w/2,z+b*d/2,h-3,1.2,4.4);
  }
  // Eight-sided towers with openwork spires.
  for(const z of [-47.8,-34.2]) {
    const x=161;
    lathe(m,x,z,[[-4,2.1],[8,2.05,lioz],[8.4,2.3,edge],[8.8,1.95,edge],[14.8,1.9,lioz],[15.2,2.2,edge],[15.6,1.8,edge],[21.6,1.75,lioz],[22,2.1,edge],[22.4,1.3,edge],[25,.85,lioz],[25.3,1.05,edge],[31,.06,edge]],detail?8:6);
    if(!detail)continue;
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,at=r=>[x+r*Math.sin(a),z+r*Math.cos(a)];
      const p=wall(...at(1.7),Math.sin(a),Math.cos(a));
      panel(m,p,0,16.4,.55,4,.06,dark);panel(m,p,0,10,.4,3,.2,dark);
      spire(m,...at(1.75),22,.24,3.4,edge,4,edge);
    }
  }
  // Museum wings behind, around two yards.
  const plain={bay:5.6,rows:[[1.4,3],[6.6,2.8]],size:.3};
  range(m,[136.8,-34],[136.8,53],12.6,-4,11,3,plaster,roof,{...plain,hips:[0,6]});
  range(m,[-10.8,53],[136.8,53],12,-4,11,3,plaster,roof,{...plain,hips:[0,6]});
  range(m,[-3.4,47],[-3.4,-14],9,-4,10,2.6,plaster,roof,plain);
  range(m,[42,-28.6],[89,-28.6],15,-4,11,3,plaster,roof,{...plain,ends:false});
  range(m,[7,-36],[7,-14],15,-4,10,3,plaster,roof,{...plain,ends:false});
  range(m,[-17,-13],[-17,-36],12,-4,11,3,plaster,roof,{...plain,ends:false});
  // Cloister: two storeys of wide arches around the garden.
  for(const [x,z,w,d] of [[-99.2,1.2,23.8,57],[-35.9,1.2,20,57],[-66.6,25.6,41.4,7.9],[-66.6,-23.4,41.4,8.4]]) {
    box(x,-4,z,w,17.6,d,lioz);box(x,13.2,z,w+.4,.8,d+.4,edge);
    if(w<30)ridged(m,x+(x<-66?-3:3),z,d-2,w-7,14,3,'z',roof,{a:6,b:6});
  }
  box(-66.6,-4,1.7,41.4,4.2,41.8,garden);
  for(const [p] of [[wall(-87.3,1.7,1,0)],[wall(-45.9,1.7,-1,0)],[wall(-66.6,21.7,0,-1)],[wall(-66.6,-19.2,0,1)]])
    for(let i=0;i<6;i++) {
      const u=(i-2.5)*6.6;
      for(const y of [.4,7.2]) {
        if(detail) {
          m.arch(...p(u,y,.12),angle(p),5,5.6,dark,edge);
          for(const v of [-1.2,0,1.2])panel(m,p,u+v,y,.22,3.2,.2,edge);
        } else if(y<1)panel(m,p,u,y,4.6,11,.12,dark);
      }
      if(detail){pilaster(m,p,u+3.3,0,.9,14.6,.7,lioz);spire(m,...(([x,,z])=>[x,z])(p(u+3.3,0,.3)),14.6,.45,2,edge,4,edge);}
    }
  for(const [x,n] of [[-111.1,-1],[-25.9,1]])windows(m,wall(x,1.2,n,0),{w:54,n:9,rows:[[2,3],[8,3]],size:.3,trim:edge});
  // Church: hall nave, transept, the plain chancel of the kings.
  const top=23.6;
  box(-63.5,-4,-41.2,50,top+4,27.2,lioz);
  box(-98.2,-4,-40.8,19.4,top+5.4,35.2,lioz);
  box(-123,-4,-40.2,20.6,25,17.2,lioz);
  box(-100.9,-4,-63.4,14,15,10.4,lioz);
  hip(m,-100.9,-63.4,14.6,11,11.2,3,roof,3);
  ridged(m,-63.5,-41.2,50.2,27.4,top,6.4,'x',roof,{end:lioz});
  ridged(m,-98.2,-40.8,35.4,19.6,top+1.4,5.4,'z',roof,{a:7,b:7});
  ridged(m,-123,-40.2,20.8,17.4,21.2,4,'x',roof,{a:5});
  for(const [x,z,w,d,y] of [[-63.5,-41.2,50,27.2,top],[-98.2,-40.8,19.4,35.2,top+1.4],[-123,-40.2,20.6,17.2,21]]) {
    box(x,y-1.2,z,w+.7,.8,d+.7,edge);
    if(detail)for(const [p,l] of walls(x,z,w,d))for(let i=0;i<Math.round(l/1.6);i++)panel(m,p,(i+.5)*1.6-l/2,y-.4,.9,1.5,.15,edge);
  }
  for(const s of sides)lathe(m,-133,-40.2+s*8.6,[[-4,2.3],[22.6,2.3,lioz],[23,2.6,edge],[25.6,1.6,lioz],[26.6,.2,edge]],detail?12:6);
  // South front of the church.
  const p=wall(-63.5,-54.8,0,-1);
  for(const u of [19,-19.5])bay(m,p,u,6.4,3.4,11);
  if(!detail)for(const u of [10,-10])panel(m,p,u,8,2.4,9,.15,pane(m,p,u,8));
  const t=wall(-98.2,-58.4,0,-1);bay(m,t,0,15.4,2.6,6);
  if(detail)for(const u of [24.5,13.2,-12.4])pilaster(m,p,u,-3,1.5,27,.9,lioz);
  pins([-88,-54.6],[-50,-54.6],6,top+.6,3.4);pins([-107.6,-58.2],[-88.8,-58.2],3,top+2,3.4);
  pins([-88,-27.8],[-39,-27.8],6,top+.6,3.4);
  windows(m,wall(-63.5,-27.6,0,1),{w:46,n:5,rows:[[15,5.6]],size:.3,trim:edge,shape:'round'});
  // South portal, 32 m to the cross and 12 m wide.
  const x=-63.5-.6,q=wall(x,-54.8,0,-1);
  box(x,-4,-55.7,12,21,1.8,edge);
  box(x,17,-55.7,9.4,5.4,1.6,lioz);
  ridged(m,x,-55.6,1.8,9.8,22.4,3.6,'z',edge,{end:edge});
  spire(m,x,-55.8,25.6,.8,6.4,edge,6,edge);
  for(const s of sides) {
    for(const [u,h] of [[6,27],[3.7,24.6]]){box(x+s*u,-4,-56.4,1.3,h-1,1.3,lioz);spire(m,x+s*u,-56.4,h-5.4,1,4.6,edge,4,edge);}
    if(detail)for(let j=0;j<5;j++){const o=q(s*4.85,3+j*3.6,2);figure(m,o[0],o[1],o[2],1.9,worn);}
  }
  if(detail) {
    m.arch(...q(0,.2,1.9),angle(q),6.6,12.4,worn,edge);
    for(const s of sides)m.arch(...q(s*1.6,.2,2),angle(q),2.5,6,dark,edge);
    m.arch(...q(0,12.8,2),angle(q),3.2,6.6,pane(m,q,0,12.8),lioz);
    figure(m,x,8,-57,2.6,edge);figure(m,x,1.6,-57.2,3,edge);
  } else {panel(m,q,0,.2,5,8,1.9,dark);panel(m,q,0,12.8,3,6,1.9,dark);}
  // South-west tower with its mitre-shaped cap.
  const [a,b]=[-43.8,-51.8];
  box(a,-4,b,11,34,10,lioz);
  for(const y of [12.6,22.4,29.3])box(a,y,b,11.6,.8,10.6,edge);
  walls(a,b,11,10).forEach(([w],i)=>{
    if(i===1&&!detail)return;
    if(detail){m.arch(...w(0,23.6,.1),angle(w),2.6,5,dark,edge);m.arch(...w(0,14.6,.1),angle(w),1.8,4.4,dark,edge);}else panel(m,w,0,23,3,5,.1,dark);
  });
  for(const u of sides)for(const v of sides)spire(m,a+u*4.9,b+v*4.4,30,.8,4.6,edge,6,edge);
  lathe(m,a,b,[[30,4.7],[37.4,4.6,lioz],[38,5.1,edge],[38.5,4.7,edge],[41,4.6,lioz],[44,3.3,lioz],[46.2,1.5,lioz],[46.6,1.7,edge],[48.4,.9,lioz],[49.2,.15,edge],[50,.08,edge]],8);
  if(detail)for(let i=0;i<8;i++) {
    const r=(i+.5)*tau/8,o=wall(a+4.35*Math.sin(r),b+4.35*Math.cos(r),Math.sin(r),Math.cos(r));
    m.arch(...o(0,31.4,.1),angle(o),1.7,5,dark,edge);
  }
}

// The square opens to the river at -Z. The arch stands at +Z.
export function comercio(m) {
  const {box,face,beam,detail,night}=m, yellow=0xdcae4c, stone=0xd6ccb8, roof=0xa8644a, bronze=0x5f8273;
  wash(m,[dark,roof,bronze],.78,0xffd894,.004);
  // Outer walls carry plain windows, the walls on the square the arcade.
  const low=[[1,3.6],[7,3.2],[12.4,2.4]];
  const site=(outline,holes=[])=>{
    const plan=inset(outline,.5);
    prism(m,plan,-4,16.4,yellow,roof);
    plan.forEach(([x,z],i)=>{
      const [u,v]=plan[(i+1)%plan.length],w=Math.hypot(u-x,v-z);
      if(w<7)return;
      const p=wall((x+u)/2,(z+v)/2,(z-v)/w,(u-x)/w),mid=p(0,0,1),square=mid[0]>-102&&mid[0]<95.5&&mid[2]<71&&mid[2]>-78&&w>20;
      panel(m,p,0,15.7,w,1.1,.35,stone);
      if(w>20)range(m,[x,z],[u,v],.4,16.4,17.5,0,stone,stone);
      if(square) {
        const n=Math.round(w/5.2);
        if(!detail){panel(m,p,0,0,w-2,5.4,.06,dark);windows(m,p,{w:w-2,n,rows:[[8,6]],size:.4});return;}
        panel(m,p,0,-3,w,10,.1,stone);
        for(let j=0;j<n;j++)m.arch(...p((j+.5)*w/n-w/2,0,.2),angle(p),w/n*.72,6,dark);
        panel(m,p,0,6.8,w,.5,.45,stone);
        windows(m,p,{w,n,rows:[[8,3.9],[13.2,1.8]],size:.32,trim:stone,d:.2});
      } else windows(m,p,{w:w-1,n:Math.max(1,Math.round(w/(detail?5:8))),rows:detail?low:[[2,10]],size:.3});
    });
    for(const [x,z,w,d] of holes)box(x,16.42,z,w,.05,d,dark);
  };
  // A low hipped ridge over each long wing.
  const crown=(x,z,len,w,axis)=>ridged(m,x,z,len,w,16.4,3.2,axis,roof,{a:w/2,b:w/2});
  // River pavilion at the end of each wing: bare stone, two storeys of
  // pedimented windows over a rusticated ground floor.
  const pavilion=(x,z)=>{
    block(m,x,z,22.2,22.8,-4,24.4,stone,{cornice:stone,out:.8});
    walls(x,z,22.2,22.8).forEach(([p,l],side)=>{
      if(!detail){windows(m,p,{w:l-2.4,n:5,rows:[[8.8,4.2],[16.6,3.8]],size:.36});windows(m,p,{w:l-2.4,n:5,rows:[[1.6,2.8]],size:.3});return;}
      for(const y of [1.2,2.8,4.4,6])panel(m,p,0,y,l,.12,.04,worn);
      panel(m,p,0,7.2,l,.7,.6,stone);panel(m,p,0,15,l,.6,.4,stone);
      for(let i=0;i<5;i++) {
        const u=(i-2)*(l-3)/5,door=i===2&&(side===1||side===3);
        panel(m,p,u,door?0:1.7,door?2.4:1.7,door?4.8:2.6,.12,door?dark:pane(m,p,u,1));
        for(const [y,h] of [[8.8,4.2],[16.6,3.8]]) {
          panel(m,p,u,y-.4,2.7,h+.9,.14,edge);panel(m,p,u,y,1.7,h,.2,pane(m,p,u,y));
          face(edge,p(u-1.7,y+h+.5,.5),p(u+1.7,y+h+.5,.5),p(u,y+h+1.5,.5));
        }
      }
      for(const s of sides)pilaster(m,p,s*(l/2-.8),7.9,1.2,15.6,.3,stone);
    });
    if(detail)for(const [p,l] of walls(x,z,22.8,23.4))for(let i=0;i<12;i++)panel(m,p,(i+.5)*l/12-l/2,24.6,.7,1.2,0,stone);
    for(const s of sides){box(x+s*11.1,24.5,z,.5,1.5,22.4,stone);box(x,24.5,z+s*11.4,21.6,1.5,.5,stone);}
    box(x,24.4,z,21.6,2.4,22.2,0xb9b8b0,9,9.6);
    // Trophies of arms on the four corners.
    for(const a of sides)for(const b of sides){box(x+a*10.8,24.5,z+b*11.1,1.9,2.2,1.9,stone);lathe(m,x+a*10.8,z+b*11.1,[[26.7,.9],[27.8,1.15,edge],[28.8,.8,edge],[29.6,.15,edge]],detail?8:5);}
  };
  // The relief falls towards the river and each block stands on its own ground.
  m.footing(()=>{
    site([[-99.7,-77.6],[-99.7,56.5],[-143.2,56.6],[-143.2,-60.9],[-125,-60.9],[-125,-75.6],[-114.2,-75.6],[-114.2,-77.6]],[[-124,-31,8,8],[-124,-51,6,6],[-122,30,6,7]]);
    crown(-107,-9.5,130,14,'z');crown(-136.6,-2.4,113,12.6,'z');
  },-99,-5);
  m.footing(()=>pavilion(-103.6,-87.8),-103.6,-87.8);
  m.footing(()=>{
    site([[92.8,56.5],[93.9,-77.3],[109.1,-77.3],[108.5,-40],[112.5,-40.2],[112.5,-25.4],[120.3,-25.4],[120.3,27.9],[161.9,27.9],[161.9,-18.2],[180.8,-18.1],[180.6,19.9],[217.2,16.6],[217,28.2],[275.9,28.4],[275.9,60.1],[196.1,59.7],[196.1,56.3]]);
    crown(100.8,-10,132,13,'z');crown(155,42,120,27,'x');crown(246,44.2,58,30,'x');
  },93,-5);
  m.footing(()=>pavilion(97.1,-88.1),97.1,-88.1);
  const cx=-3.5;
  m.footing(()=>{
    site([[6.4,69.4],[62,69.4],[61.6,99],[6.4,99]],[[34,84,24,8]]);crown(34.2,75.6,55,12,'x');crown(34.2,93,55,12,'x');
    site([[-13.4,69.4],[-13.3,100.2],[-68.2,99.7],[-68.1,69.5]],[[-36,91.4,22,8]]);crown(-40.8,75.6,54,12,'x');
    // Arch of the Rua Augusta between the two northern blocks.
    const z0=68.2,z1=82,mid=(z0+z1)/2,depth=z1-z0,r=4.3,spring=12.4;
    for(const s of sides)box(cx+s*7.1,-4,mid,5.6,24.6,depth,stone);
    const n=detail?10:4,at=i=>[r*Math.cos(Math.PI*i/n),spring+r*Math.sin(Math.PI*i/n)];
    for(const [z,f] of [[z0,-1],[z1,1]]) {
      const p=wall(cx,z,0,f);
      for(let i=0;i<n;i++){const [a,b]=at(i),[c,d]=at(i+1);face(stone,p(a,b),p(a,20.6),p(c,20.6),p(c,d));}
    }
    for(let i=0;i<n;i++){const [a,b]=at(i),[c,d]=at(i+1);face(stone,[cx+a,b,z1],[cx+c,d,z1],[cx+c,d,z0],[cx+a,b,z0]);}
    box(cx,20.6,mid,20.6,1.4,depth+1.2,stone);
    box(cx,22,mid,18.6,7,depth-1.6,stone);
    box(cx,29,mid,20,1.2,depth-.2,stone);
    const p=wall(cx,z0,0,-1);
    for(const s of sides)for(const u of [5.4,8.6]) {
      const [x,,z]=p(s*u,0,1);
      lathe(m,x,z,detail?[[-4,1.1],[6,1.1,stone],[6.2,.85,stone],[17.4,.75,stone],[18.6,1.1,stone],[20.6,1.1,stone]]:[[-4,1],[20.6,.9,stone]],detail?10:5);
      figure(m,x,22,z-.1,4.2,stone);
    }
    if(detail) {
      panel(m,p,0,23,5.4,4.6,-.5,worn);dial(m,wall(cx,z1-.8,0,1),25.6,1.8,0xe8e2d2,worn,dark);
      for(const s of sides){const a=p(s*2,20.4,.4),b=p(s*5.6,18.4,.4);pipe(m,a,b,.7,stone,6);}
    }
    box(cx,30.2,mid,7,1.6,5,stone);
    figure(m,cx,31.8,mid,7,stone);
    for(const s of sides){box(cx+s*3.6,30.2,mid-.6,3,3.2,3,stone,1.7,1.7);figure(m,cx+s*3.3,31.4,mid-.6,4.4,stone);beam([cx+s*.5,37,mid],[cx+s*2.7,35.3,mid-.4],.3,stone);}
  },cx,64);
  m.footing(()=>{site([[76.4,69.5],[116.5,69.7],[116.1,113.4],[76.2,113.2]],[[96.6,95,18,14]]);crown(96.4,75.8,39,12,'x');},88,68);
  // King José I on horseback in the middle of the square.
  const [sx,sz]=[-2.4,-33.4];
  m.footing(()=>{
  box(sx,-4,sz,14,4.8,18,edge,12,16);box(sx,.8,sz,5.4,6.4,8,stone,4.6,7);
  for(const s of sides){box(sx+s*4.2,.8,sz,3,3,5,stone);figure(m,sx+s*4.2,3.8,sz,3,stone);}
  pipe(m,[sx,10,sz+2.2],[sx,10.4,sz-1.8],1.05,bronze,detail?8:5);
  beam([sx,10.6,sz-1.6],[sx,12.8,sz-3],.6,bronze);beam([sx,12.8,sz-2.8],[sx,12.1,sz-4.2],.4,bronze);
  for(const s of sides)for(const [z,k] of [[-1.5,.5],[1.8,0]])beam([sx+s*.55,7.1+k,sz+z-k],[sx+s*.55,9.8,sz+z],.26,bronze);
  figure(m,sx,10.8,sz+.1,3.6,bronze);
  },sx,sz);
  for(const s of sides)for(let i=0;i<8;i++){const o=[cx+s*60,5,-60+i*15];m.footing(()=>{box(...o,.7,.7,.7,night?glow(0xffd894):0xd8d2c0);beam([o[0],-4,o[2]],o,.09,dark);},o[0],o[2]);}
}

// The west front with its two towers is at +Z, the cloister at -Z.
export function lisbonCathedral(m) {
  const {box,beam,detail}=m, stone=0xb9a98c, trim=0xd3c6ac, roof=0xa4644b, ruin=0x9c8a6c;
  wash(m,[dark,roof],.7,0xffd9a4,.004);
  const crest=(x,z,w,d,y,o={})=>{const c=[[x-w/2,z-d/2],[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2]];c.forEach((a,i)=>merlons(m,a,c[(i+1)%4],y,{h:1.6,gap:2,w:1.1,t:.6,col:stone,...o}));};
  const cx=-3.3;
  // Nave between lower aisles, transept and lantern.
  box(cx,-4,28,25.4,16.4,45,stone);crest(cx,28,24.8,44.4,12.4);
  box(cx,12,28,12.6,8,45,stone);ridged(m,cx,28,45,13,20,3.4,'z',roof,{end:stone});
  for(const s of sides) {
    const p=wall(cx+s*12.7,28,s,0),q=wall(cx+s*6.3,28,s,0);
    windows(m,p,{w:40,n:6,rows:[[5,3.6]],size:.2,trim,shape:'round'});
    windows(m,q,{w:40,n:6,rows:[[14.6,3]],size:.2,trim,shape:'round'});
    if(detail)for(let i=0;i<=6;i++)pilaster(m,p,(i-3)*6.6,-3,1.6,15,.7,stone);
  }
  box(cx,-4,1,40,24,11.6,stone);crest(cx,1,39.4,11,20);
  ridged(m,cx,1,39,10.4,20,3,'x',roof,{end:stone});
  for(const s of sides){const p=wall(cx+s*20,1,s,0);if(detail)rose(m,p,13.4,2.4,trim,16);else panel(m,p,0,11,4.6,4.8,.1,dark);windows(m,p,{w:9,n:3,rows:[[4,4]],size:.3,trim,shape:'round'});}
  box(cx,20,1,11.4,6.6,11.4,stone);crest(cx,1,11,11,26.6);
  for(const [p] of walls(cx,1,11.4,11.4))windows(m,p,{w:9,n:2,rows:[[22.4,3]],size:.32,trim,shape:'round'});
  // Gothic choir: the ambulatory and the high apse.
  const n=detail?14:8;
  lathe(m,cx+3,-9.4,[[-4,15.6],[9.6,15.4,stone],[10,15.8,trim],[10.8,15.6,trim],[12.4,8.8,roof]],n);
  lathe(m,cx+1.6,-6.4,[[9,8.6],[18.6,8.6,stone],[19,9,trim],[19.6,8.8,trim],[22.6,.3,roof]],n);
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n,dir=[Math.sin(a),Math.cos(a)];
    if(dir[1]>.1)continue;
    const k=Math.cos(Math.PI/n),p=wall(cx+3+15.5*k*dir[0],-9.4+15.5*k*dir[1],...dir),q=wall(cx+1.6+8.6*k*dir[0],-6.4+8.6*k*dir[1],...dir);
    windows(m,p,{w:5,n:1,rows:[[3,5]],size:.4,trim,shape:'pointed'});
    windows(m,q,{w:3.4,n:1,rows:[[13,4.4]],size:.5,trim,shape:'pointed'});
    if(detail){const b=i*tau/n,u=[Math.sin(b),Math.cos(b)];beam([cx+3+15.4*u[0],10.4,-9.4+15.4*u[1]],[cx+1.6+8.8*u[0],16.6,-6.4+8.8*u[1]],.5,trim);}
  }
  // West front.
  for(const s of sides) {
    const x=cx+s*9.6;
    box(x,-4,53.2,9.6,34,11,stone);crest(x,53.2,9.2,10.6,30,{h:2});
    for(const y of [9.4,19.4])box(x,y,53.2,10.1,.6,11.5,trim);
    walls(x,53.2,9.6,11).forEach(([p],i)=>{
      if(detail){for(const u of [-1.5,1.5])m.arch(...p(u,22,.1),angle(p),1.9,5,dark,trim);if(i===0)m.arch(...p(0,11.6,.1),angle(p),1.3,4.4,dark,trim);}
      else panel(m,p,0,22,4.6,5,.1,dark);
      if(i===0)for(const k of sides)pilaster(m,p,k*4.2,-3,1.2,32,.8,stone);
    });
  }
  box(cx,-4,52,9.8,26.4,8,stone);crest(cx,52,9.6,7.6,22.4);
  const p=wall(cx,56,0,1);
  if(detail) {
    m.arch(...p(0,-.6,.1),angle(p),6.8,11.4,worn,trim);m.arch(...p(0,-.6,.2),angle(p),4,8,dark,trim);
    rose(m,p,15.6,3,trim,20);
    for(let i=0;i<4;i++)box(cx,-4,57+i,18-2*i,3.6-i*.8,1.2,trim);
  } else {panel(m,p,0,-.6,5,9,.1,dark);panel(m,p,0,13,5,5,.1,dark);}
  // Cloister wings around the excavated court.
  // They stand up the hill on their own ground, 4 m above the sunken church.
  const up=4,o={bay:4.6,rows:[[up+1.6,3.8]],size:.42,trim,shape:'round',ends:false};
  m.footing(()=>{
    range(m,[-19.8,-20],[-13,-55.4],9,-4,up+8.6,1.6,stone,roof,o);
    range(m,[-13.6,-56],[33,-48.4],8.6,-4,up+8.6,1.6,stone,roof,{...o,ends:true});
    range(m,[30.6,-49],[18.4,-16],8.4,-4,up+8.6,1.6,stone,roof,o);
    prism(m,[[-12,-24],[-6.5,-47],[24.6,-42.4],[15.6,-20]],-4,up+.3,ruin);
    if(detail)for(const [x,z,w,d] of [[-1,-38,14,1],[4,-32,1,10],[12,-34,10,1]])box(x,up+.3,z,w,1.1,d,stone);
  },-6,-36);
}

// Rua de Santa Justa ends at -Z. The walkway runs to the Carmo at +Z.
export function santaJusta(m) {
  const {box,beam,face,detail,night}=m, iron=0x77766c, light=night?glow(0xffd795):0x98968a, wood=0x6b5038;
  wash(m,[dark,wood],.8,0xffdf9e,.004);
  const X=3.1,Z=4.7,top=32,levels=6,h=top/levels;
  // Double corner posts, storeys of arches, lattice between them.
  for(const a of sides)for(const b of sides) {
    for(const [x,z] of [[X,Z],[X,Z-1.5]])box(a*x,-4,b*z,.55,top+4,.55,iron);
    if(detail)box(a*X,-4,b*(Z-.75),1.3,5.4,2.8,iron);
  }
  box(0,-4,0,3.7,top+4,6.6,night?0x6d5a34:0x4d4a42);
  for(let i=1;i<=levels;i++) {
    const y=i*h;
    box(0,y-.5,0,2*X+.7,.5,2*Z+.7,iron);
    for(const [p,l] of walls(0,0,2*X+.5,2*Z+.5)) {
      const wide=l>8,n=wide?3:2;
      if(!detail){panel(m,p,0,y-h+.8,l*.66,h-1.8,.02,pane(m,p,0,y));continue;}
      for(let j=0;j<n;j++) {
        const u=(j+.5)*(l-1.6)/n-(l-1.6)/2,w=(l-1.6)/n;
        panel(m,p,u,y-h+.4,w*.8,h-2,-1.2+(wide?-.2:.2),pane(m,p,u,y,0x55524a,0xffd795));
        // Pointed tracery below the storey line.
        for(const s of sides){beam(p(u+s*w*.46,y-h+2.4,.02),p(u,y-.7,.02),.09,light);beam(p(u+s*w*.46,y-h,.02),p(u+s*w*.46,y-.6,.02),.09,iron);}
      }
      beam(p(-l/2,y-h+1.1,.05),p(l/2,y-h+1.1,.05),.07,light);
    }
  }
  // Machinery floor, lookout platform and the spiral stairs up to it.
  box(0,top,0,8.7,.7,15.1,iron);
  box(0,top+.7,0,6.6,6.2,11.4,iron);
  for(const [p,l] of walls(0,0,6.6,11.4)) {
    const n=l>8?5:3;
    for(let j=0;j<n;j++){const u=(j+.5)*l/n-l/2;if(detail)m.arch(...p(u,top+1.4,.05),angle(p),l/n*.7,4.6,pane(m,p,u,top,0x3b3f42,0xffd795),light);else if(j%2===0)panel(m,p,u,top+1.4,l/n,4.2,.05,pane(m,p,u,top));}
  }
  box(0,top+6.9,0,8.7,.6,15.1,iron);
  const rail=(x,z,w,d,y)=>{for(const [p,l] of walls(x,z,w,d)) {
    beam(p(-l/2,y+1.2),p(l/2,y+1.2),.09,light);
    if(detail)for(let i=1;i<=Math.round(l/1.1);i++){const u=Math.min(l/2,i*1.1-l/2);beam(p(u,y),p(u,y+1.2),.05,iron);}
  }};
  rail(0,0,8.5,14.9,top+7.5);rail(0,0,8.5,14.9,top+.7);
  box(0,top+7.5,0,3.4,3.6,4.6,iron);
  box(0,top+11.1,0,4.6,1.2,5.8,iron,2.4,3.4);
  beam([0,top+12.2,0],[0,45,0],.07,light);
  if(detail)for(const s of sides)for(let i=0;i<14;i++) {
    const a=i*tau/9,x=s*2.9,z=s*5.6;
    beam([x,top+.7+i*.45,z],[x+1.05*Math.sin(a),top+.7+i*.45,z+1.05*Math.cos(a)],.16,light);
  }
  // Walkway on one pair of posts.
  const L=30;
  box(0,top-.9,7.5+L/2,3.2,.9,L,iron);
  for(const s of sides) {
    beam([s*1.55,top+1.2,7.5],[s*1.55,top+1.2,7.5+L],.09,light);
    if(detail)for(let i=0;i<=12;i++) {
      const z=7.5+i*L/12;
      beam([s*1.55,top,z],[s*1.55,top+1.2,z],.05,iron);
      if(i<12)for(const [a,b] of [[0,1],[1,0]])beam([s*1.6,top-2.2+a*2,z],[s*1.6,top-2.2+b*2,z+L/12],.07,iron);
    }
    beam([s*1.6,top-2.2,7.5],[s*1.6,top-2.2,7.5+L],.14,iron);
    box(s*1.3,-4,24,.6,top+3,.9,iron);
  }
  if(!detail)return;
  for(let i=0;i<5;i++)beam([-1.3,2+i*6,24],[1.3,8+i*6,24],.1,iron);
  face(wood,[-1.4,.2,-5.2],[-1.4,3,-5.2],[1.4,3,-5.2],[1.4,.2,-5.2]);
}

// The figure looks north across the Tagus, towards -Z.
export function cristoRei(m) {
  const {box,face,beam,skin,detail,night}=m, stone=0xb8b1a2, pale=0xd2ccbe;
  wash(m,[dark],night?.8:.6,0xfff0d4,.001);
  // Four tapering piers joined by a tall arch on every side.
  const half=y=>12.3-4.9*y/76,leg=y=>6.4-2.2*y/76,cuts=detail?[-4,14,28,42,54,62]:[-4,30,62];
  for(const a of sides)for(const b of sides) {
    const ring=y=>{const o=half(y),i=o-leg(y),q=[[a*i,b*o],[a*o,b*o],[a*o,b*i],[a*i,b*i]];return (a*b>0?q:q.reverse()).map(([x,z])=>[x,y,z]);};
    for(let i=1;i<cuts.length;i++)skin(ring(cuts[i-1]),ring(cuts[i]),stone,false);
  }
  const n=detail?10:4;
  for(let k=0;k<4;k++) {
    const turn=(u,y,d)=>{const c=Math.round(Math.cos(k*Math.PI/2)),s=Math.round(Math.sin(k*Math.PI/2));return [c*u+s*d,y,c*d-s*u];};
    const r=half(62)-leg(62),at=i=>[r*Math.cos(Math.PI*i/n),62+r*1.35*Math.sin(Math.PI*i/n)];
    for(let i=0;i<n;i++) {
      const [a,b]=at(i),[c,d]=at(i+1),D=half(62),e=half(76);
      face(stone,turn(a,b,D-(D-e)*(b-62)/14),turn(a,76,e),turn(c,76,e),turn(c,d,D-(D-e)*(d-62)/14));
      face(stone,turn(a,b,D-(D-e)*(b-62)/14),turn(c,d,D-(D-e)*(d-62)/14),turn(c,d,r),turn(a,b,r));
    }
    // Between the arch and the corner of the pier.
    for(const s of sides){const q=[turn(s*r,62,half(62)),turn(s*half(62),62,half(62)),turn(s*half(76),76,half(76)),turn(s*r,76,half(76))];face(stone,...(s>0?q:q.reverse()));}
  }
  box(0,75.9,0,15.2,2.6,15.2,stone,16.4,16.4);
  box(0,78.5,0,17.4,1,17.4,pale);
  for(const [p,l] of walls(0,0,17,17)){beam(p(-l/2,80.7),p(l/2,80.7),.1,pale);if(detail)for(let i=1;i<=10;i++)beam(p(i*l/10-l/2,79.5),p(i*l/10-l/2,80.7),.06,pale);}
  box(0,79.5,0,7,2.5,7,pale,5,5);
  // Chapel between the piers, a fifth of the pedestal high.
  box(0,-4,0,16.4,20,16.4,pale);
  for(const [p] of walls(0,0,16.4,16.4)){panel(m,p,0,0,2.4,8,.1,dark);if(detail)for(const s of sides)panel(m,p,s*4,2,.8,11,.1,pane(m,p,s*4,2));}
  const c=wall(0,-8.2,0,-1);panel(m,c,0,10,.5,5,.3,stone);panel(m,c,0,13,2.6,.5,.3,stone);
  // Christ, 28 m from the hem to the head, with open arms.
  const oval=(y,w,d,z=0)=>Array.from({length:detail?14:7},(_,i,k=detail?14:7)=>[w*Math.sin(i*tau/k),y,z+d*Math.cos(i*tau/k)]);
  const rows=[[82,3.7,3.1],[90,3.1,2.6],[97,2.8,2.2],[101.6,3.3,2.1],[103.8,2.9,1.8],[104.8,1.1,1.1],[105.4,1.05,1.1],[107,1.6,1.7],[109,1.45,1.6],[110,.4,.5]];
  for(let i=1;i<rows.length;i++)skin(oval(...rows[i-1]),oval(...rows[i]),pale,i===rows.length-1);
  for(const s of sides) {
    pipe(m,[s*2,102.6,0],[s*8.4,102.8,-.4],1.35,pale,detail?8:5,1.2);
    pipe(m,[s*8.2,102.8,-.4],[s*12.4,103,-.6],.75,pale,6,.55);
    beam([s*12.2,103,-.6],[s*14,103.1,-.8],.34,pale);
    // Hanging sleeves.
    for(const f of sides){const q=[[s*3,101.4,f*.5-.3],[s*8.4,101.8,f*.4-.4],[s*8.6,98.4,-.4],[s*5,98.8,-.3]];face(pale,...(s*f>0?q.reverse():q));}
    if(detail)for(let i=0;i<3;i++)beam([s*(.7+i*.9),83,-3+i*.4],[s*(.5+i*.8),100,-2.15+i*.3],.16,stone);
  }
  if(detail)m.tower(0,99.2,-2.2,.8,1.2,.2,stone,6);
}

