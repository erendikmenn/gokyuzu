// Prague: Saint Vitus, Charles Bridge, Church of Our Lady before Týn, Old
// Town Hall, Žižkov tower. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, figure, gilt, glow, hip, lancet, lathe, pane, panel, pipe, prism, saddle, sides, spire, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';
import { rose } from './landmark-gothic.js';

const sand=0x9d927f, pale=0xc2b69e, soot=0x7a7163, black=0x3c4046, slate=0x535c66, dark=0x2d3035, copper=0x7fae99, trim=0xa6cbbb;

// The nave runs to the west front at +Z, the choir to -Z. The great tower
// stands south of the crossing, +X.
export function stVitus(m) {
  const {box,beam,face,detail,night}=m, gold=gilt(m);
  wash(m,[dark,slate,black],.6,0xffe2b6,.002);
  const ridge=(a,b,c,...q)=>face(c,...(a?q:q.reverse()));
  // High vessel: nave, choir with its seven-sided end, transept.
  const wing=(z0,z1,n)=>{
    const L=z1-z0,mid=(z0+z1)/2;
    box(0,-8,mid,13.4,46,L,sand);
    for(const s of sides) {
      const p=wall(s*6.7,mid,s,0);
      for(let i=0;i<n;i++) {
        const u=(i+.5)*L/n-L/2,z=p(u,0)[2];
        if(detail) {
          lancet(m,p,u,19,L/n-2.6,16.6,pane(m,p,u,19,0x343b45),pale,.3,2);
          for(const k of [-1,1])panel(m,p,u+k*.9,19.2,.2,12.6,.2,pale);
          m.face(pale,p(u-2.6,35.6,.3),p(u+2.6,35.6,.3),p(u,40.6,.3));
        } else panel(m,p,u,19.4,3.4,14,.15,pane(m,p,u,19,0x343b45));
        if(i===0)continue;
        const b=z-L/n/2*(p(1,0)[2]>p(0,0)[2]?1:-1);
        // Double flyers from the outer piers of the chapels.
        for(const [y0,y1] of detail?[[19,27],[26,34]]:[[24,33]])beam([s*17.4,y0,b],[s*6.7,y1,b],detail?.62:.8,pale);
        box(s*17.6,-8,b,2.6,37,1.5,sand,1.9,1.2);
        if(detail){spire(m,s*17.6,b,29,1.1,7.6,pale,4,pale);box(s*7,37.6,b,.9,1.6,.9,pale);}
      }
    }
    if(detail)for(const s of sides)box(s*6.7,37.6,mid,.5,1.3,L,pale);
    const lap=z1?0:.3;
    saddle(m,0,mid+lap,13,L+2*lap,38,14.6,'z',slate,sand);
  };
  wing(0,52,7);
  wing(-46,0,6);
  // The ridge runs on over the west front to its gable.
  saddle(m,0,55.7,13,7.7,38,14.6,'z',slate,sand);
  // Chevet, chapels around it.
  const end=[];
  for(let i=0;i<=5;i++){const a=(i-2.5)*Math.PI/5.6;end.push([6.7*Math.sin(a),-46-7.6*Math.cos(a)]);}
  prism(m,[...end,[6.7,-45],[-6.7,-45]],-8,38,sand);
  // Between the choir roof and the seven sides.
  for(const s of sides) {
    const [x,z]=end[s>0?5:0],q=[[x,38,z],[s*6.7,38,-46],[0,52.6,-46]];
    face(slate,...(s>0?q.reverse():q));
  }
  for(let i=0;i<5;i++) {
    const [a,b]=end[i],[c,d]=end[i+1],w=Math.hypot(c-a,d-b),nx=(b-d)/-w,nz=(c-a)/-w,p=wall((a+c)/2,(b+d)/2,nx,nz);
    face(slate,p(-w/2,38),p(w/2,38),[0,52.6,-46]);
    panel(m,p,0,19,w*.6,15.6,.12,pane(m,p,0,19,0x343b45));
    const r=Math.atan2(nx,nz),q=k=>[k*Math.sin(r),-46+k*Math.cos(r)];
    const [u,v]=q(16.6);
    lathe(m,u,v,[[-8,4.6],[14.6,4.6,sand],[15,5,pale],[15.4,5,pale],[19.6,.4,slate]],6);
    if(detail) {
      const o=wall(...q(20.7),nx,nz);
      lancet(m,o,0,4,2.4,8.6,pane(m,o,0,4,0x343b45),pale,.25,2);
    }
    const t=r+Math.PI/11.2,[x,z]=[17.4*Math.sin(t),-46+17.4*Math.cos(t)];
    if(i<4) {
      box(x,-8,z,1.9,37,1.9,sand,1.4,1.4);
      if(detail)spire(m,x,z,29,1.1,7.6,pale,4,pale);
      beam([x,25,z],[7*Math.sin(t),33.6,-46+7*Math.cos(t)],.62,pale);
    }
  }
  prism(m,Array.from({length:7},(_,i)=>{const a=Math.PI+(i-3)*Math.PI/6.4;return [15*Math.sin(a),-46+15*Math.cos(a)];}).concat([[15,-44],[-15,-44]]),-8,16,sand,slate);
  // Aisles and chapels with lean-to roofs.
  for(const s of sides)for(const [z0,z1] of [[-45,-6.5],[6.5,46]]) {
    const L=z1-z0,mid=(z0+z1)/2,w=11.2;
    if(s>0&&z0>0){box(s*13,-8,(28+z1)/2,w,24,z1-28,sand);hip(m,s*13,(28+z1)/2,w,z1-28,16,2.4,slate,5);continue;}
    box(s*12.4,-8,mid,w,23,L,sand);
    ridge(s>0,0,slate,[s*6.7,18.4,z0],[s*6.7,18.4,z1],[s*18,15.1,z1],[s*18,15.1,z0]);
    const p=wall(s*18,mid,s,0),n=Math.round(L/6.8);
    for(let i=0;i<n;i++) {
      const u=(i+.5)*L/n-L/2;
      if(detail)lancet(m,p,u,3.4,3.4,9.6,pane(m,p,u,4,0x343b45),pale,.3,2);
      else panel(m,p,u,3.4,3.4,8.6,.12,pane(m,p,u,4,0x343b45));
    }
    if(detail)box(s*18,14.8,mid,.6,1.4,L,pale);
  }
  // Transept. The south arm carries the great window and the Golden Gate.
  box(4,-8,0,54,46,12.4,sand);
  saddle(m,4,0,54,12.4,38,13.6,'x',slate,sand);
  for(const s of sides) {
    const p=wall(4+s*27,0,s,0);
    if(detail)lancet(m,p,0,14,7.4,22,pane(m,p,0,15,0x3a4250),pale,.5,3);
    else panel(m,p,0,14,6.8,18,.15,pane(m,p,0,15,0x3a4250));
    if(detail)for(let i=-2;i<=2;i++)panel(m,p,i*1.35,14.2,.22,17,.25,pale);
    panel(m,p,0,10.4,11.6,2.2,.2,s>0?0xb98d4a:pale);
    if(s>0)for(let i=-1;i<=1;i++)if(detail)m.arch(...p(i*3.7,.1,.1),angle(p),2.9,6.6,dark,pale);
    for(const k of sides)spire(m,4+s*26.6,k*6,38,1.1,9,pale,4,pale);
  }
  // Great south tower: Gothic to the gallery, a Renaissance and Baroque
  // helmet of copper above it.
  const x=16.9,z=16.8;
  box(x,-8,z,13.6,63,13.6,sand);
  for(const a of sides)for(const b of sides) {
    box(x+a*7,-8,z+b*7,3.4,58,3.4,sand,2.2,2.2);
    if(detail)spire(m,x+a*7,z+b*7,50,1.2,6,pale,4,pale);
  }
  const faces=walls(x,z,13.6,13.6);
  for(const [p] of faces) {
    for(const [y,h] of [[8,9],[21,12],[37,14]])if(detail)for(const s of sides)lancet(m,p,s*2.2,y,2.6,h,y>30?dark:pane(m,p,s,y,dark),pale,.3,2);
      else panel(m,p,0,y,6,h,.12,dark);
    for(const y of [19,34.6,53])panel(m,p,0,y,13.8,.9,.3,pale);
  }
  // Gilded window grille and the two dials on the south face.
  if(detail)panel(m,faces[1][0],0,23,5.6,7,.4,0xb48c3c);
  dial(m,faces[1][0],36,2.3,night?glow(0xeadfb6):0x23303f,gold,detail?gold:undefined);
  dial(m,faces[1][0],31.7,1.4,night?glow(0xeadfb6):0x23303f,gold,detail?gold:undefined);
  box(x,55,z,16,1.3,16,pale);
  lathe(m,x,z,[[56.3,6.9],[63.6,6.7,sand],[64.4,7.6,pale],[65.2,7.6,pale]],8);
  for(const [p] of faces)if(detail)m.arch(...p(0,57.4,-.45),angle(p),2.6,5,dark,pale);
  for(const a of sides)for(const b of sides) {
    lathe(m,x+a*6.4,z+b*6.4,[[56.3,1.3],[61,1.2,sand],[61.6,1.6,copper],[64.4,.9,copper],[66.4,.9,copper],[69,.1,trim]],8);
  }
  lathe(m,x,z,[[65.2,6.4],[67,6.8,copper],[70.4,6,copper],[73.4,3.6,copper],[75,2.9,trim],[75,2.5,copper],[79.6,2.4,dark],[80.2,3.2,copper],[82,3.1,copper],[84.4,1.7,copper],[85.4,1.4,trim],[88.6,1.3,dark],[89.2,1.8,copper],[91.4,.5,copper],[93,.16,trim],[93.4,.6,gold],[94.4,.1,gold]],detail?16:8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,s=Math.sin(a),c=Math.cos(a);
    beam([x+2.7*s,75,z+2.7*c],[x+2.7*s,79.8,z+2.7*c],.24,trim);
    beam([x+1.5*s,85.4,z+1.5*c],[x+1.5*s,88.8,z+1.5*c],.16,trim);
  }
  beam([x,94.2,z],[x,96.6,z],.1,gold);
  // West front: portals, rose and two pierced spires.
  const front=wall(0,59.6,0,1);
  box(0,-8,55.7,14,46,7.8,pale);
  if(detail) {
    rose(m,front,26,5.2,pale,20);
    for(const u of [-5.4,0,5.4])lancet(m,front,u,.1,u?3.4:4,u?7.6:9.4,dark,sand,.6,3);
    m.face(pale,front(-6.6,38,.1),front(6.6,38,.1),front(0,52.9,.1));
    for(const s of sides)beam(front(s*6.6,38,.2),front(0,52.9,.2),.35,sand);
    panel(m,front,0,40.4,1.8,4.4,.2,dark);
  } else {panel(m,front,0,21.6,8,8.6,.12,dark);m.face(pale,front(-6.6,38,.1),front(6.6,38,.1),front(0,51,.1));}
  for(const s of sides) {
    const u=s*10.6,v=55.3;
    box(u,-8,v,9.6,52,9.6,pale);
    for(const a of sides)for(const b of sides) {
      box(u+a*4.7,-8,v+b*4.7,1.9,50,1.9,pale,1.2,1.2);
      spire(m,u+a*4.7,v+b*4.7,42,.9,7,pale,4,pale);
    }
    for(const [p] of walls(u,v,9.6,9.6))for(const [y,h] of [[14,10],[28,13]])if(detail)for(const k of sides)lancet(m,p,k*1.7,y,1.9,h,dark,sand,.25,2);
      else panel(m,p,0,y,4.4,h,.12,dark);
    if(detail)lancet(m,wall(u,v+4.8,0,1),0,.1,3,7.4,dark,sand,.5,2);
    lathe(m,u,v,[[44,4.3],[58,4,pale],[58.6,4.6,sand],[59.4,4.6,pale]],8);
    if(detail)for(let i=0;i<8;i++) {
      const a=i*tau/8,p=wall(u+3.85*Math.sin(a),v+3.85*Math.cos(a),Math.sin(a),Math.cos(a));
      lancet(m,p,0,46,1.6,11,dark,sand,.2,2);
      if(i%2)spire(m,u+4.4*Math.sin(a+tau/16),v+4.4*Math.cos(a+tau/16),59.4,.5,4,pale,4,pale);
    }
    spire(m,u,v,59.4,3.8,22.6,pale,8,gold);
    if(detail)for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8;
      for(let j=1;j<6;j++)m.tower(u+(3.8-j*.58)*Math.sin(a),59.4+j*3.3,v+(3.8-j*.58)*Math.cos(a),.3,.9,.05,sand,4);
    }
  }
  // Slender turret over the crossing.
  spire(m,0,0,50,1.3,15,slate,8,gold);
}

// Old Town is at -Z, the Lesser Town at +Z. Zero is the river. The relief of
// the game climbs to 15 m from Kampa on, higher than the real bank: the deck
// follows it, or the last arches and both gate towers would stand in the ground.
const path=[[-256,-.4,9.2],[-241.7,-.8,8.4],[-155.9,-2.3,10.4],[-60,1.8,11.2],[29.8,5.6,11],[73.9,4.9,10.9],[106.9,2.9,11.2],[182.6,-2.5,13.2],[205.5,-4.8,14.4],[227.5,-8.2,15.6],[256,-10.4,17.4]];
export function charlesRoad(z) {
  let i=1;
  while(i<path.length-1&&z>path[i][0])i++;
  const [a,x,y]=path[i-1],[b,u,v]=path[i],t=(z-a)/(b-a);
  return [x+(u-x)*t,y+(v-y)*t];
}
export function charlesBridge(m) {
  const {face,box,beam,detail,night}=m, stone=0x9a8b71, wet=0x6b6250, paving=0x8d8677, statue=0x45423d;
  wash(m,[dark,wet,paving],.62,0xffd9a0,.003);
  const w=4.9,first=-238,arches=16,pitch=29.4;
  const at=(x,z,h)=>{const [cx,y]=charlesRoad(z);return [cx+x,h===undefined?y:h,z];};
  const n=detail?8:4,pier=3.9;
  for(let k=0;k<arches;k++) {
    const a=first+k*pitch,b=a+pitch,lo=a+pier,hi=b-pier,mid=(lo+hi)/2,half=(hi-lo)/2;
    const crown=charlesRoad(mid)[1]-1.7,rise=Math.min(crown-1.2,half*.86);
    const soffit=i=>{const t=Math.PI*i/n;return [mid-half*Math.cos(t),crown-rise+rise*Math.sin(t)];};
    for(let i=0;i<n;i++) {
      const [z,y]=soffit(i),[Z,Y]=soffit(i+1);
      face(wet,at(-w,z,y),at(w,z,y),at(w,Z,Y),at(-w,Z,Y));
      for(const s of sides) {
        const q=[at(s*w,z,y),at(s*w,Z,Y),at(s*w,Z),at(s*w,z)];
        face(stone,...(s<0?q:q.reverse()));
        if(detail)beam(at(s*(w+.04),z,y+.2),at(s*(w+.04),Z,Y+.2),.3,pale);
      }
    }
    // Each side of a pier, with its pointed cutwaters.
    for(const [z0,z1] of [[a,lo],[hi,b]])for(const s of sides) {
      const q=[at(s*w,z0,-9),at(s*w,z1,-9),at(s*w,z1),at(s*w,z0)];
      face(stone,...(s<0?q:q.reverse()));
    }
    for(const [z,d] of [[lo,1],[hi,-1]]) {
      const q=[at(-w,z,-9),at(w,z,-9),at(w,z,crown-rise),at(-w,z,crown-rise)];
      face(wet,...(d>0?q:q.reverse()));
    }
    if(k) {
      const [x,y]=charlesRoad(a);
      // A house of Kampa stands against one of the piers.
      for(const s of sides)if(k!==11||s<0)prism(m,[[x+s*w,a-pier],[x+s*w,a+pier],[x+s*(w+5.6),a]],-9,y-3.4,stone,pale);
    }
    // Statues on both parapets above the piers, groups and single figures.
    if(k)for(const s of sides) {
      const [x,y]=charlesRoad(a),u=x+s*(w+.5),group=(k*3+(s>0?1:0))%3;
      if(detail)box(u,y-1,a,2.2,3.4,group?2.8:2,stone,1.9,group?2.5:1.8);
      if(k===3&&s<0) {
        // Calvary with its gilded letters.
        beam([u,y+2.4,a],[u,y+8,a],.2,statue);
        beam([u,y+6.6,a-1.5],[u,y+6.6,a+1.5],.2,statue);
        beam([u,y+7.4,a-.7],[u,y+7.4,a+.7],.12,gilt(m));
        for(const t of sides)figure(m,u,y+2.4,a+t*1.1,2.6,statue);
      } else {
        figure(m,u,y+2.4,a,3.4,statue);
        if(group)for(const t of sides)if(detail)figure(m,u,y+2.4,a+t*.95,2.5,statue);
      }
    }
  }
  const cuts=detail?48:12,z0=-256,z1=243;
  face(stone,at(w,z0,-14),at(-w,z0,-14),at(-w,z0),at(w,z0));
  face(stone,at(-w,z1,-14),at(w,z1,-14),at(w,z1),at(-w,z1));
  for(let i=0;i<cuts;i++) {
    const a=z0+(z1-z0)*i/cuts,b=z0+(z1-z0)*(i+1)/cuts,up=(x,z,h)=>{const p=at(x,z);return [p[0],p[1]+h,z];};
    face(paving,up(-w+.5,b,.02),up(w-.5,b,.02),up(w-.5,a,.02),up(-w+.5,a,.02));
    for(const s of sides) {
      const o=s*w,k=s*(w-.55);
      const put=(c,...q)=>face(c,...(s>0?q:q.reverse()));
      put(stone,up(o,b,0),up(o,a,0),up(o,a,1.15),up(o,b,1.15));
      put(pale,up(k,b,1.15),up(o,b,1.15),up(o,a,1.15),up(k,a,1.15));
      put(stone,up(k,a,0),up(k,b,0),up(k,b,1.15),up(k,a,1.15));
      if(a<-238||b>232)put(stone,up(o,b,-14),up(o,a,-14),up(o,a,0),up(o,b,0));
    }
    if(detail&&i%3===1)for(const s of sides) {
      const [x,y]=charlesRoad(a);
      beam([x+s*4.6,y+1,a],[x+s*4.6,y+4.2,a],.1,dark);
      box(x+s*4.6,y+4.2,a,.5,.8,.5,night?glow(0xffd58c):dark,.3,.3);
    }
  }
  tower(m,0,-247,11.4,31,49,true);
  tower(m,-18,250.5,11.8,28,46,false);
  // Low Judith tower and the crenellated gate between the two.
  const y=charlesRoad(247)[1];
  block(m,0,247,9.6,10.6,-8,y+19,0xa89a80,{rows:[[y+9,2.4],[y+14,2.2]],size:.3,bay:4,day:dark});
  hip(m,0,247,10.4,11.4,y+19,9,0x8a4b38,4.9);
  spire(m,0,247,y+27.6,.7,3,slate,4);
  for(const u of [-12.4,-6.2])box(u,-8,248.4,1.8,8+y+8,4.6,sand);
  box(-9.3,y+5.2,248.4,8,4.6,4.6,sand);
  for(let i=0;i<4;i++)box(-12+i*1.8,y+9.8,248.4,1,1.4,4.8,sand);
}

// Gothic bridge tower with a passage, corner turrets and a wedge roof.
function tower(m,x,z,w,wallH,top,passage) {
  const {box,detail}=m,y=charlesRoad(z)[1]-.4,h=wallH,r=w/2;
  if(passage) {
    for(const s of sides)box(x+s*(r/2+1.35),-9,z,r-2.7,9+y+9,w,soot);
    box(x,y+7,z,w,h-7,w,soot);
  } else box(x,-9,z,w-.6,9+y+h,w-.6,soot);
  walls(x,z,passage?w:w-.6,passage?w:w-.6).forEach(([p],i)=>{
    const road=passage&&i%2===0;
    if(road) {
      if(detail)for(let k=0;k<6;k++) {
        const at=(t,o)=>{const a=Math.PI*t/6;return p((2.7+o)*Math.cos(a),y+4.6+(2.9+o)*Math.sin(a),.12);};
        m.face(pale,at(k,0),at(k,.7),at(k+1,.7),at(k+1,0));
      }
      if(detail)for(let k=-3;k<=3;k++)figure(m,...p(k*1.4,y+12+(k?0:1.4),.35),k?2.2:3.2,pale);
      panel(m,p,0,y+11,10.4,.8,.3,pale);
    }
    for(const v of [16.4,22.6])if(detail)for(const s of sides)lancet(m,p,s*2.1,y+v,1.7,4.2,dark,pale,.25,2);
      else panel(m,p,0,y+v,5,3.4,.12,dark);
    panel(m,p,0,y+h-2,w-.2,.8,.3,pale);
  });
  box(x,y+h-.6,z,w+1.2,1.8,w+1.2,pale);
  for(const a of sides)for(const b of sides) {
    lathe(m,x+a*r,z+b*r,[[y+h-3,.3],[y+h-1,1.2,pale],[y+h+4.4,1.2,soot]],8);
    spire(m,x+a*r,z+b*r,y+h+4.4,1.5,6.4,black,8);
  }
  hip(m,x,z,w-1,w-1,y+h+1.2,top-h-3,black,4.6);
  for(const s of sides)spire(m,x+s*.4,z+s*.4*(passage?1:-1),y+top-2.2,.3,2.6,black,4);
}

// Two towers at the west front, +Z, above the arcaded houses of the square.
export function tynChurch(m) {
  const {box,beam,face,detail}=m, gold=gilt(m), stone=0x8f8573;
  wash(m,[dark,black,slate],.68,0xffe0b0,.001);
  box(0,-4,-2,11.8,34,52,stone);
  saddle(m,0,-2,11.4,52,30,17.6,'z',0x5b4a42,stone);
  prism(m,Array.from({length:6},(_,i)=>{const a=Math.PI+(i-2.5)*Math.PI/5;return [5.9*Math.sin(a),-27+3*Math.cos(a)];}),-4,30,stone,slate);
  for(const s of sides) {
    box(s*10.1,-4,-1,8.4,20,47,stone);
    const q=[[s*5.9,24,-24.5],[s*5.9,24,18.6],[s*14.45,16,18.6],[s*14.45,16,-24.5]];
    face(0x6b5247,...(s>0?q:q.reverse()));
    const p=wall(s*14.3,-1,s,0),v=wall(s*5.9,-2,s,0);
    for(let i=0;i<6;i++) {
      const u=(i-2.5)*7.4,free=s<0||i===1||i>2;
      // Houses lean on the south wall.
      if(detail) {
        if(free)lancet(m,p,u,3.6,2.6,9.6,pane(m,p,u,4),pale,.3,2);
        const b=p(u+3.7,0)[2];
        if(s<0||i>2)box(s*14.9,-4,b,1.4,18,1.2,stone,.8,1.2);
        if(i<5)lancet(m,v,u,23.4,1.8,5.4,pane(m,v,u,4),pale,.2,2);
      } else if(free)panel(m,p,u,3.6,2.6,8.6,.12,pane(m,p,u,4));
    }
    // Tower with eight turrets around its slate spire.
    const x=s*10.1,z=23;
    box(x,-4,z,9.4,59,9.4,stone);
    for(const [q] of walls(x,z,9.4,9.4)) {
      for(const [y,h] of [[24,6],[34,7],[45,6.4]])if(detail)for(const k of sides)lancet(m,q,k*1.6,y,1.9,h,dark,pale,.25,2);
        else panel(m,q,0,y,4.6,h-1,.12,dark);
      for(const y of [21,32,43,53.4])panel(m,q,0,y,9.4,.6,.25,pale);
    }
    box(x,54.6,z,10.6,1.6,10.6,pale);
    for(const a of sides)for(const b of sides) {
      lathe(m,x+a*4.7,z+b*4.7,[[51.6,.2],[54,1.2,pale],[59,1.15,stone]],detail?8:5);
      spire(m,x+a*4.7,z+b*4.7,59,1.5,7.4,black,detail?8:5,gold);
    }
    lathe(m,x,z,[[56.2,4.2],[77.4,.35,black],[77.6,.7,gold],[78.4,.1,gold]],8);
    beam([x,78,z],[x,80.4,z],.1,gold);
    for(let i=0;i<4;i++) {
      const a=i*tau/4,u=x+2.7*Math.sin(a),k=z+2.7*Math.cos(a);
      lathe(m,u,k,[[60.4,.2],[63,.75,black],[66,.75,black]],5);
      spire(m,u,k,66,1,5.4,black,5,gold);
    }
  }
  // Gable between the towers with the gilded Virgin and her halo.
  const p=wall(0,26.8,0,1);
  box(0,-4,23.2,11,38,7.2,stone);
  face(stone,p(-5.4,34),p(5.4,34),p(0,50.4));
  face(stone,p(5.4,34,-1),p(-5.4,34,-1),p(0,50.4,-1));
  if(detail) {
    lancet(m,p,0,17,5.4,15,pane(m,p,0,18),pale,.4,3);
    for(const u of [-1.3,1.3])panel(m,p,u,17.2,.22,11,.2,pale);
    for(const s of sides)beam(p(s*5.4,34,.1),p(0,50.4,.1),.35,pale);
    for(let i=0;i<12;i++){const a=i*tau/12;beam(p(.7*Math.cos(a),41+.9*Math.sin(a),.2),p(1.5*Math.cos(a),41+1.8*Math.sin(a),.2),.12,gold);}
  } else panel(m,p,0,17,4.6,13,.12,pane(m,p,0,18));
  figure(m,...p(0,39,.3),3.4,gold);
}

// The Astronomical Clock is on the south face, +X, and the houses of the
// council stand in a row to the west, +Z.
export function oldTownHall(m) {
  const {box,beam,face,detail,night}=m, gold=gilt(m), stone=0xa3937a, plaster=0xe0cfae, rose_=0xcf9d86, tile=0xa2563f;
  wash(m,[dark,slate,tile],.62,0xffe0b0,.002);
  const row=[[7.3,-4.9,8.4,21.2,14.6,0xd9c7a4],[14.8,-4.9,6.6,21.2,15.6,rose_],[24.2,-4.3,12.4,21.6,15,plaster],[39.4,-3.8,17,21.8,17.4,0xbdb3a2]];
  for(const [z,x,d,w,h,col] of row) {
    block(m,x,z,w,d,-4,h,col,{rows:[[1,3.2],[6.2,2.8],[10.6,2.4]],size:.42,bay:3.2,trim:0xeae0cc,only:[1,3],cornice:0xeae0cc,out:.35});
    if(d===17&&detail)for(const s of sides){const p=wall(x+s*w/2,z,s,0);for(let i=0;i<5;i++)for(const y of [4.8,9.4,13.6])panel(m,p,(i-2)*3.2,y,2.9,1,.06,0x5a544c);}
    saddle(m,x,z,w,d,h,5.6,'z',tile,col);
  }
  // Tower with the bay of the chapel at the square.
  block(m,0,0,11.8,11.8,-4,41,stone,{rows:[],only:[]});
  walls(0,0,11.8,11.8).forEach(([p],i)=>{
    for(const [y,h] of [[21,4],[29.6,4.4]])if(detail)for(const s of sides)lancet(m,p,s*2.4,y,1.7,h,pane(m,p,s,y,dark),pale,.25,2);
      else panel(m,p,0,y,6,h-.6,.12,dark);
    dial(m,p,37.2,1.9,night?glow(0xefe2bb):0x24303f,gold,detail?gold:undefined);
    panel(m,p,0,27,11.8,.6,.25,pale);
    if(i!==1)return;
    // Two dials of the Orloj below its little roof.
    panel(m,p,0,1,5.2,13.4,.5,0x7d7263);
    for(const [y,c] of [[9,0x3b6a94],[4,0xc9a24a]]) {
      const n=detail?20:8;
      for(let j=0;j<n;j++) {
        const at=(k,r)=>p(r*Math.sin(k*tau/n),y+r*Math.cos(k*tau/n),.62);
        face(c,p(0,y,.62),at(j+1,1.75),at(j,1.75));
        face(gold,at(j,1.75),at(j+1,1.75),at(j+1,2.1),at(j,2.1));
      }
    }
    face(slate,p(-2.9,14.2,1),p(2.9,14.2,1),p(0,18,.3));
    if(detail)for(const s of sides)for(const y of [3.2,8])figure(m,...p(s*2.4,y,.9),1.6,0xb08d56);
  });
  lathe(m,0,-6.4,[[-4,4.4],[13.6,4.4,pale],[14.2,4.8,pale],[14.8,4.8,pale],[21,.3,slate]],8);
  if(detail)for(let i=-1;i<=1;i++) {
    const a=Math.PI+i*tau/8,p=wall(4.1*Math.sin(a),-6.4+4.1*Math.cos(a),Math.sin(a),Math.cos(a));
    lancet(m,p,0,5,1.9,7.4,pane(m,p,0,5),stone,.25,2);
  }
  // Gallery with corner turrets under the wedge of the roof.
  box(0,41,0,13,1.2,13,pale);
  box(0,42.2,0,9.4,3.4,9.4,stone);
  if(detail)for(const [p] of walls(0,0,12.4,12.4))for(let i=-3;i<=3;i++)panel(m,p,i*1.7,42.2,1,1.3,0,pale);
  for(const a of sides)for(const b of sides) {
    lathe(m,a*5.6,b*5.6,[[39,.2],[41,1.3,pale],[47.6,1.2,stone]],8);
    spire(m,a*5.6,b*5.6,47.6,1.5,6.4,slate,8,gold);
  }
  hip(m,0,0,10.6,10.6,45.6,14.6,slate,4.5);
  lathe(m,0,0,[[60.2,1.2],[63.4,1.1,dark],[63.8,1.7,slate],[66.6,.4,slate],[67,.6,gold],[67.6,.1,gold]],8);
  beam([0,67.4,0],[0,69.5,0],.09,gold);
}

/** Plan of a three-armed cabin that reaches L metres out. */
const cabin=(L,w)=>[0,1,2].flatMap(k=>{
  const a=-k*tau/3,c=Math.cos(a),s=Math.sin(a);
  return [[w,L*.5],[w,L-2.2],[w-2,L],[2-w,L],[-w,L-2.2],[-w,L*.5]].map(([x,z])=>[x*c+z*s,1.4+z*c-x*s]);
});
export function zizkovTower(m) {
  const {box,beam,detail,night}=m, metal=0xb9bfc2, ribs=0x8b9498, white=0xe9ebea, red=0xc23a30;
  if(night)m.floodlight(0xbccdff,(code,x,y)=>y<136?.42:.2);
  const tubes=[[-.5,7.9,3.2,136],[-7.5,-2.3,2.4,134],[6.5,-2.3,2.4,134]],n=detail?16:8;
  for(const [x,z,r,top] of tubes) {
    lathe(m,x,z,[[-6,r],[top,r,metal],[top+.8,r*.7,ribs]],n);
    if(detail)for(let y=8;y<top-4;y+=8.4)lathe(m,x,z,[[y,r+.09],[y+.5,r+.09,ribs]],n,false);
  }
  // Three cabins, each with a belt of windows. Bracing in between.
  for(const [y,h,L] of [[61,11,12],[91.6,9.6,11.6],[103,9,11.5]]) {
    const plan=cabin(L,6.6);
    prism(m,plan,y,y+h,metal,ribs);
    // The floor, seen from below.
    plan.forEach(([x,z],i)=>{const [u,v]=plan[(i+1)%plan.length];m.face(ribs,[0,y,1.4],[x,y,z],[u,y,v]);});
    for(let i=0;i<plan.length;i++) {
      const [x,z]=plan[i],[u,v]=plan[(i+1)%plan.length],w=Math.hypot(u-x,v-z);
      const area=plan.reduce((a,[p,q],k)=>{const [e,f]=plan[(k+1)%plan.length];return a+p*f-e*q;},0),s=area>0?-1:1;
      const p=wall((x+u)/2,(z+v)/2,s*(z-v)/w,s*(u-x)/w);
      for(const b of h>10?[2.2,6.6]:[3.4])panel(m,p,0,y+b,w-.3,2.6,.12,night?glow((i+Math.round(b))%4?0xffdf9e:0x9fb8ff):0x34424c);
      if(detail)for(const b of [.4,h-1])panel(m,p,0,y+b,w,.6,.2,ribs);
    }
  }
  for(const y of detail?[20,40,56,78,122]:[40,78])for(let i=0;i<3;i++) {
    const [a,b]=tubes[i],[c,d]=tubes[(i+1)%3];
    beam([a,y,b],[c,y,d],.7,ribs);
    if(detail)beam([a,y,b],[c,y+8,d],.4,ribs);
  }
  // Mast in red and white on the widest tube.
  const mast=[[136,3],[150,3],[163,3],[176,2.9],[180,1.6],[190,1.1],[199,.9],[208,.55],[216,.15]];
  for(let i=1;i<mast.length;i++) {
    const [a]=mast[i-1],[b,r]=mast[i];
    lathe(m,-.5,7.9,[[a,r],[b,r,i<4?white:i%2?white:red]],detail?12:6);
    if(i%2)lathe(m,-.5,7.9,[[b-.4,r+.5],[b+.4,r+.5,night?glow(0xff3721):0x8c2f28]],6);
  }
  // Ten crawling babies by David Černý.
  if(detail)[[0,24,.6],[0,46,2.4],[0,84,-1.2],[1,18,-2],[1,52,-2.6],[1,80,-1.4],[1,118,-2.2],[2,34,2],[2,74,1.6],[2,120,2.4]].forEach(([k,y,a])=>{
    const [x,z,r]=tubes[k],s=Math.sin(a),c=Math.cos(a),g=0x2e2d2c,at=(u,v,o)=>[x+(r+o)*s+u*c,y+v,z+(r+o)*c-u*s];
    pipe(m,at(0,0,1),at(0,2,1.1),.62,g,6);
    m.tower(...at(0,2.1,1.2),.62,1.1,.4,g,6);
    for(const t of sides) {
      beam(at(t*.5,.2,1),at(t*.9,-.7,.2),.26,g);
      beam(at(t*.5,1.8,1),at(t*1,2.6,.2),.22,g);
    }
  });
  box(-.5,-4,1.4,16,8,13,0x9c9d9b);
}
