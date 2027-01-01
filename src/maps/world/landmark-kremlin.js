// The Moscow Kremlin: the wall of Red Square with four towers, and the
// cathedrals around the bell tower of Ivan the Great. Axes and heights:
// docs/map/world-landmarks.md.
import { angle, block, gilt, glow, hip, lathe, panel, range, sides, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';
import { cross, kokoshniks, lobe, onion } from './landmark-moscow.js';

const dark=0x2d3035, brick=0x8e4538, edge=0xddd3c0, tile=0x3f6f58;

function star(m,x,y,z,r) {
  const col=m.night?glow(0xff3020):0xc02a28;
  for(let i=0;i<5;i++)for(const s of sides) {
    const a=i*tau/5,q=(t,k)=>[x+k*Math.sin(t),y+k*Math.cos(t),z],c=[x,y,z+s*r*.2],l=[q(a-tau/10,r*.42),q(a,r),q(a+tau/10,r*.42)];
    for(let j=0;j<2;j++)m.face(col,...(s>0?[c,l[j+1],l[j]]:[c,l[j],l[j+1]]));
  }
}

// Red Square is at -Z, the Corner Arsenal tower at -X, the Saviour tower at +X.
export function kremlinWall(m) {
  const {box,beam,detail,night}=m, gold=gilt(m), granite=0x5b2f2e, black=0x3a3638;
  wash(m,[dark,tile,black],.68,0xffd6a4,.002);
  // Swallow-tailed merlons on a wall 12 m high.
  const run=(x0,x1,z0,z1)=>{
    const n=detail?Math.round((x1-x0)/4.4):0;
    range(m,[x0,z0],[x1,z1],4.4,-8,12,0,brick,0x7c5148,{});
    const at=t=>[x0+(x1-x0)*t,z0+(z1-z0)*t];
    range(m,at(0).map((v,i)=>i?v-1.8:v),at(1).map((v,i)=>i?v-1.8:v),.8,12,12.9,0,brick,brick,{});
    for(let i=0;i<n;i++){const [x,z]=at((i+.5)/n);for(const s of sides)box(x+s*.6,12.9,z-1.8,1,1.9,.8,brick,.7,.8);}
    if(!detail){range(m,at(0).map((v,i)=>i?v-1.8:v),at(1).map((v,i)=>i?v-1.8:v),.8,12.9,14,0,brick,brick,{});}
  };
  run(-256,-162.4,3.6,.2);run(-150,-8,0,-3.2);run(4,149,-3.2,0);
  // Tent roof of green tiles on eight sides.
  const tent=(x,z,y,r,h)=>{
    lathe(m,x,z,[[y,r],[y+h,r*.13,tile]],8);
    if(detail)for(let i=0;i<8;i++){const a=i*tau/8;beam([x+r*Math.sin(a),y,z+r*Math.cos(a)],[x+r*.13*Math.sin(a),y+h,z+r*.13*Math.cos(a)],.16,0x5a8a70);}
  };
  const turrets=(x,z,k,y,h,col)=>{for(const a of sides)for(const b of sides)m.tower(x+a*k,y,z+b*k,.8,h,.08,col,4);};
  // Saviour tower with the clock.
  {
    const x=156.2,z=0;
    box(x,-8,z,17,33,17,brick);box(x,25,z,18.4,1.4,18.4,edge);
    box(x,-8,z-11.6,13,20,7.4,brick);box(x,12,z-11.6,14,1,8.4,edge);
    const p=wall(x,z-15.3,0,-1);
    if(detail){m.arch(...p(0,0,.12),angle(p),4.4,7,dark,edge);panel(m,p,0,8,2.4,3,.14,edge);for(const s of sides)panel(m,p,s*5.8,-4,1,16,.2,edge);}
    else panel(m,p,0,0,4.4,6.6,.12,dark);
    for(const [q] of walls(x,z,17,17))if(detail)for(let i=-3;i<=3;i++){m.arch(...q(i*2.2,20,.12),angle(q),1.5,4.4,edge,edge);}
    turrets(x,z,7.8,26.4,6.6,edge);
    box(x,26.4,z,13.4,15,13.4,brick);box(x,41.4,z,14.6,1.2,14.6,edge);
    for(const [q] of walls(x,z,13.4,13.4)) {
      dial(m,q,35.4,3.06,0x25292b,gold,gold);
      if(detail)for(const s of sides)panel(m,q,s*6,27,1.2,14,.2,edge);
    }
    lathe(m,x,z,[[42.6,5.2],[49,5,brick],[49.6,5.8,edge],[50.4,5.6,edge]],8);
    for(let i=0;i<8;i++){const a=(i+.5)*tau/8,q=wall(x+4.75*Math.sin(a),z+4.75*Math.cos(a),Math.sin(a),Math.cos(a));if(detail)m.arch(...q(0,43.4,.12),angle(q),2.2,5,dark,edge);else if(i%2)panel(m,q,0,43.4,2.4,4.6,.12,dark);}
    tent(x,z,50.4,5,15.6);
    lathe(m,x,z,[[66,.7],[66.6,1,gold],[67.4,.3,gold]],6);star(m,x,69.1,z,1.9);
  }
  // Nikolskaya: white Gothic tracery above a square red foot.
  {
    const x=-156.2,z=0,white=0xe6dfd0;
    box(x,-8,z,14.6,30,14.6,brick);box(x,22,z,15.8,1.2,15.8,edge);
    box(x,-8,z-9.8,10,17,6,brick);box(x,9,z-9.8,10.8,.9,6.8,edge);
    const p=wall(x,z-12.8,0,-1);if(detail)m.arch(...p(0,0,.12),angle(p),3.8,6,dark,edge);else panel(m,p,0,0,3.8,5.6,.12,dark);
    turrets(x,z,6.6,23.2,8,white);
    lathe(m,x,z,[[23.2,6.2],[40,5.6,brick],[40.8,6.4,white],[41.6,6.2,white]],8);
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,q=wall(x+5.62*Math.sin(a),z+5.62*Math.cos(a),Math.sin(a),Math.cos(a));
      if(detail){m.arch(...q(0,26,.2),angle(q),2.8,10,white,white);m.arch(...q(0,26.4,.3),angle(q),1.5,8.6,dark,white);m.face(white,q(-2,41.4,.5),q(2,41.4,.5),q(0,46.4,.3));}
      else if(i%2)panel(m,q,0,26,3,11,.2,white);
      if(detail)m.tower(x+6*Math.sin(i*tau/8),41.4,z+6*Math.cos(i*tau/8),.5,5,.06,white,4);
    }
    lathe(m,x,z,[[41.6,5.2],[63.4,.7,0xb9a894],[64,1,gold],[66.4,.3,gold]],8);star(m,x,68.5,z,1.9);
  }
  // Senate tower behind the mausoleum.
  {
    const x=-2,z=-1.4;
    box(x,-8,z,13,26,11,brick);box(x,18,z,14,1,12,edge);
    box(x,19,z,9.4,5.4,8,brick);box(x,24.4,z,10.4,.8,9,edge);
    if(detail)for(const [q] of walls(x,z,13,11))for(const y of [3,11]){m.arch(...q(0,y,.1),angle(q),3,5,brick,edge);}
    hip(m,x,z,9.6,8.2,25.2,7.6,tile,4);lathe(m,x,z,[[32.4,.4],[33,.7,gold],[34.3,.05,gold]],6);
  }
  // Corner Arsenal tower, sixteen-sided with a stepped crown.
  {
    const x=-264,z=1.6;
    lathe(m,x,z,[[-8,9.6],[22,8.2,brick],[22.8,9.4,edge],[24,9.6,brick],[29,9.6,brick],[29.6,10,edge]],16);
    if(detail)for(let i=0;i<16;i++){const a=i*tau/16;box(x+9*Math.sin(a),29.6,z+9*Math.cos(a),1.5,1.9,1.5,brick,1.1,1.1);const q=wall(x+9.45*Math.sin(a+tau/32),z+9.45*Math.cos(a+tau/32),Math.sin(a+tau/32),Math.cos(a+tau/32));m.arch(...q(0,24.6,.1),angle(q),1.6,3.4,dark,edge);}
    lathe(m,x,z,[[29.6,8.4],[41,3.6,tile],[41.4,3.4,brick],[46,3.2,brick],[46.6,3.8,edge],[56.6,.4,tile],[57.4,.7,gold],[60.2,.06,gold]],8);
    if(detail)for(let i=0;i<8;i++){const a=(i+.5)*tau/8,q=wall(x+3.05*Math.sin(a),z+3.05*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...q(0,41.8,.1),angle(q),1.4,3.6,dark,edge);}
  }
  // Mausoleum: five steps of dark red granite.
  const x=-2.5,z=-36;
  box(x,-3,z,27,5,24,granite);box(x,2,z,24.6,.6,21.6,black);
  for(const [w,d,y,h] of [[21,18,2.6,2],[17.6,14.8,4.6,1.8],[14,11.4,6.4,1.6]])box(x,y,z,w,h,d,granite);
  box(x,8,z,10,.6,8,black);if(detail){for(const a of [-3.6,-1.2,1.2,3.6])for(const b of sides)box(x+a,8.6,z+b*2.8,.7,1.9,.7,granite);}else box(x,8.6,z,7,1.9,5,black);
  box(x,10.5,z,9.4,1,7.4,granite,8,6);
  const g=wall(x,z-12,0,-1);panel(m,g,0,-.4,3,2.4,.12,black);if(detail)panel(m,g,0,2.05,7,.5,.42,night?glow(0xc83a30):0xa8473c);
  // Firs in front of the wall.
  if(detail)for(const s of sides)for(let i=0;i<9;i++){const u=x+s*(20+i*9);box(u,-4,-9.4,.7,3.4,.7,0x4c3f35);m.tower(u,-1,-9.4,2,7.6,.1,0x39564a,6);}
}

// The square of the cathedrals lies in the middle, the bell tower at +X.
export function kremlinCathedrals(m) {
  const {box,detail}=m, gold=gilt(m), white=0xe6e1d4, trim=0xf0ebdf, roof=0x5f7a6c, silver=0xb9bfc2;
  wash(m,[dark,roof,0x7a8a80],.72,0xffe6be,.0014);
  const drum=(x,z,r,y0,y1,h,col,k=1.18,c=2.4)=>{
    if(!detail&&r<2){m.box(x,y0,z,r*1.5,y1-y0,r*1.5,white);onion(m,x,z,y1,r*k,h,[col],{n:4});return;}
    lathe(m,x,z,[[y0,r],[y1,r,white],[y1+.4,r*1.12,trim],[y1+.9,r*1.05,trim]],detail?r>2?12:6:5,detail);
    if(detail)for(let i=0;i<8;i+=r>2?1:2){const a=i*tau/8,p=wall(x+r*.98*Math.sin(a),z+r*.98*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,y1-Math.min(6,(y1-y0)*.7),r*.18,Math.min(5,(y1-y0)*.55),.08,dark);}
    onion(m,x,z,y1+.9,r*k,h,[col],{n:detail?r>2?10:6:5});if(detail||r>4)cross(m,x,y1+h+.7,z,c+r*.4);
  };
  // Bell tower of Ivan the Great.
  {
    const x=52.8,z=7.2;
    lathe(m,x,z,[[-4,8],[1.4,7.8,trim],[24,6.9,white],[24.8,7.8,trim],[25.8,7.5,trim],[26,5.4,white],[45,4.9,white],[45.8,5.7,trim],[46.8,5.4,trim],[47,4.2,white],[58,3.9,white],[58.6,4.6,trim],[59.4,4.4,trim]],8);
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8;
      for(const [y,h,r,w] of [[14.4,7.6,6.75,2.6],[36,7,4.72,1.9],[49.6,6.6,3.78,1.5]]) {
        const p=wall(x+r*Math.sin(a),z+r*Math.cos(a),Math.sin(a),Math.cos(a));
        if(detail)m.arch(...p(0,y,.16),angle(p),w,h,dark,trim);else if(i%2)panel(m,p,0,y,w,h,.2,dark);
      }
    }
    if(detail)kokoshniks(m,x,z,3.9,59.4,2.4,2.4,8,white,trim,.5);
    lathe(m,x,z,[[59.4,3.6],[61.4,3.1,white],[61.8,2.9,0x2c4a78],[66,2.9,0x2c4a78],[66.6,3.4,gold]],12);
    if(detail)for(const y of [62.6,64.2])lathe(m,x,z,[[y,2.94],[y+.7,2.96,gold]],12);
    onion(m,x,z,66.6,4.3,9.4,[gold],{n:detail?20:10});cross(m,x,75.4,z,5.6);
  }
  // Belfry and Philaret's annexe.
  block(m,52.4,-13.6,13.4,24,-4,30,white,{rows:[[2,5],[11,5]],bay:6,size:.3,trim,cornice:trim,out:.5});
  for(const s of sides){const p=wall(52.4+s*6.7,-13.6,s,0);for(const u of [-7,0,7])if(detail)m.arch(...p(u,20,.15),angle(p),3.6,8,dark,trim);else panel(m,p,u,20,3.4,7,.12,dark);}
  hip(m,52.4,-13.6,14,24.6,30,2.4,roof,5);
  drum(52.4,-13.6,4,31,40.6,8.4,gold,1.15,3.6);
  box(50,-4,-30.4,8,32,9,white);box(50,28,-30.4,8.8,1,9.8,trim);
  if(detail)for(const [p] of walls(50,-30.4,8,9)){m.arch(...p(0,18,.12),angle(p),2.6,7,dark,trim);m.arch(...p(0,5,.12),angle(p),2.4,6,dark,trim);}
  if(detail)for(const a of sides)for(const b of sides)m.tower(50+a*3.6,29,-30.4+b*4,.6,4,.06,trim,4);
  lathe(m,50,-30.4,[[29,3.8],[42,.6,roof],[42.4,.9,gold],[43.6,.4,gold]],8);cross(m,50,43,-30.4,3);
  // Dormition: five gold domes over a plain white cube.
  const zakomary=(x,z,w,d,y,n,k)=>walls(x,z,w,d).forEach(([p,l],i)=>{const c=i%2?k:n;for(let j=0;j<c;j++){const u=(j-(c-1)/2)*l/c;if(detail){lobe(m,p,u,y-.05,l/c-.4,l/c*.5,l/c*.6,white,trim);panel(m,p,u-l/c/2+.35,-3,.7,y+3,.2,trim);panel(m,p,u,y-8,1.1,6,.08,dark);panel(m,p,u,y-10.4,l/c-1,.8,.16,trim);if(i%2===0)panel(m,p,u,y-16,1,4,.08,dark);}else {if(j%2===0||c<4)panel(m,p,u,y-9,1.6,7,.1,dark);}}});
  box(-9,-4,-38,35,24,26.6,white);zakomary(-9,-38,35,26.6,20,4,3);
  hip(m,-9,-38,33.4,25,20,3.6,roof,7);
  drum(-5.4,-37.8,4.9,21,34,9.4,gold,1.2,3);
  for(const a of sides)for(const b of sides)drum(-5.4+a*8.6,-37.8+b*8.6,3.7,20.6,30,7,gold,1.2,2.4);
  if(detail)for(let i=0;i<5;i++)lathe(m,9.2,-47.6+i*4.9,[[-4,2.3],[15.6,2.3,white],[17.4,.3,roof]],6);
  // Archangel cathedral, turned to its own axis, with silver side domes.
  range(m,[-6.6,50.9],[20.4,56.4],21,-4,19.4,0,white,roof,{cornice:trim,out:.5});
  {
    const u=[.98,.2],v=[-.2,.98],c=[6.9,53.65],at=(a,b)=>[c[0]+u[0]*a+v[0]*b,c[1]+u[1]*a+v[1]*b];
    for(const s of sides)for(let i=0;i<5;i++) {
      const [x,z]=at((i-2)*5.4,s*10.55),p=wall(x,z,s*v[0],s*v[1]);
      if(detail){lobe(m,p,0,19.4,5,2.6,3,white,trim);m.arch(...p(0,11,.1),angle(p),1.4,5,dark,trim);m.arch(...p(0,2,.1),angle(p),1.4,5,dark,trim);panel(m,p,2.7,-3,.6,21,.2,trim);}
      else panel(m,p,0,4,1.8,11,.1,dark);
    }
    for(const s of sides)for(let i=-1;i<=1;i++){const [x,z]=at(s*13.8,i*6.6),p=wall(x,z,s*u[0],s*u[1]);if(detail){lobe(m,p,0,19.4,5.8,2.8,3,white,trim);m.arch(...p(0,8,.1),angle(p),1.6,7,dark,trim);}}
    range(m,at(-12,0),at(12,0),18,19.4,20.6,2.4,white,roof,{});
    drum(...at(3.6,0),3.6,20,31,7.4,gold,1.2,2.6);
    for(const [a,b] of [[-3.6,-6.4],[-3.6,6.4],[9,-6],[9,6]])drum(...at(a,b),2.7,20,27.6,5.4,silver,1.2,2);
  }
  // Annunciation: nine gilded domes over galleries.
  box(-51,-4,53,19,15,19,white);box(-51,11,53,20,.8,20,trim);hip(m,-51,53,19.4,19.4,11.8,1.6,gold,3);
  box(-51,11,53,12.4,9,12.4,white);
  if(detail){kokoshniks(m,-51,53,6.3,19,5,3.4,4,white,trim);for(const [p] of walls(-51,53,19,19))for(const u of [-6,0,6])m.arch(...p(u,1.6,.1),angle(p),2.6,6,dark,trim);}
  hip(m,-51,53,12.4,12.4,20,2,gold,3.4);
  drum(-51,53,2.3,20.6,28.4,5.4,gold,1.25,2.2);
  for(const a of sides)for(const b of sides){drum(-51+a*4.4,53+b*4.4,1.6,19.6,24.6,4,gold,1.25,1.6);drum(-51+a*8,53+b*8,1.3,11.6,17,3.4,gold,1.25,1.4);}
  // Palace of Facets and the rest of the west side.
  block(m,-44.1,-3,31.2,28,-4,20,white,{rows:[[2,3],[9,4.4],[15.4,2]],bay:5,size:.34,trim:0xc9a56a,cornice:trim});
  hip(m,-44.1,-3,31.8,28.6,20.2,4.6,0x7a8a80,12);
  // Patriarch's palace and the church of the Twelve Apostles.
  range(m,[-32.3,-65.86],[3.6,-69.4],17,-4,13.6,3.4,white,roof,{hips:[5,0],rows:[[2,3],[8,3]],bay:4.6,size:.32,trim,cornice:trim});
  range(m,[3.6,-69.4],[18.6,-71],22,-4,18,4,white,roof,{hips:[4,0],rows:[[2,3],[8,3],[13.6,2.4]],bay:4.6,size:.32,trim,cornice:trim,ends:false});
  box(28,-4,-76.6,17,24,15.4,white);zakomary(28,-76.6,17,15.4,20,3,3);hip(m,28,-76.6,16,14.4,20,2.6,roof,4);
  drum(28,-76.6,2.5,21,28,5.4,silver,1.2,2);
  for(const a of sides)for(const b of sides)drum(28+a*4.8,-76.6+b*4.4,1.8,20.6,25.6,4.2,silver,1.2,1.6);
}
