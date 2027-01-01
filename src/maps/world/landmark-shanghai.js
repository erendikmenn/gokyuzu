// The four towers of Lujiazui in Shanghai. Outlines from OpenStreetMap, sizes
// published by the architects and engineers.
import { glow, panel, pipe, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, chance, curtain, edges, haze, outwards, slant } from './landmark-tower-kit.js';

const ring=(r,y,n,x=0,z=0)=>Array.from({length:n},(_,i)=>[x+r*Math.sin(tau*i/n),y,z+r*Math.cos(tau*i/n)]);

// Three shafts carry a string of spheres, propped by three slanting legs.
export function orientalPearl(m) {
  const {detail,face,night,beam}=m, concrete=0xb9b7b1, joint=0x9c9b97;
  const shafts=[[-5.6,-7.2],[-3.6,8.7],[9.2,-1.5]], n=detail?14:7;
  // Facets of rose and silver glass.
  const pinks=[0xb0527a,0xc26a8c,0x9a3f69,0xcf8aa3], lights=[0xf06aa8,0xd84fb0,0xff9ac4,0x9a62e0];
  function sphere(y,r,x=0,z=0,around=detail?30:12,rows=detail?14:6,plain=false) {
    const at=(i,j)=>{ const a=Math.PI*j/rows,b=tau*(i+(j%2)/2)/around; return [x+r*Math.sin(a)*Math.sin(b),y-r*Math.cos(a),z+r*Math.sin(a)*Math.cos(b)]; };
    const tint=(i,j)=>{
      const k=(i*3+j*5+(i*j)%4)%4;
      if(night)return chance(i,j,k)<.7?glow(lights[k]):pinks[k];
      return plain?[0xb9c0c4,0xc78ba1][(i+j)%2]:pinks[k];
    };
    for(let j=0;j<rows;j++)for(let i=0;i<around;i++) {
      const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1),odd=j%2;
      // Alternate rows are turned by half a facet.
      if(j===0)face(tint(i,j),a,c,d);
      else if(j===rows-1)face(tint(i,j),a,b,d);
      else if(odd) { face(tint(i,j),a,b,c);face(tint(i+1,j+2),a,c,d); }
      else { face(tint(i,j),a,b,d);face(tint(i+1,j+2),b,c,d); }
    }
  }
  for(const [x,z] of shafts) {
    m.skin(ring(4.5,-12,n,x,z),ring(4.5,276,n,x,z),concrete);
    if(detail)for(let y=14;y<250;y+=9)lathe(m,x,z,[[y,4.5],[y,4.62,joint],[y+.5,4.62,joint],[y+.5,4.5,joint]],n,false);
  }
  // Lift shaft in the middle.
  lathe(m,0,0,[[-12,3.6],[276,3.6,0x8d979c]],detail?10:5);
  const lower=93, upper=272.5;
  sphere(lower,25);sphere(upper,22.5,0,0,detail?28:12,detail?12:6);
  // Open galleries round the waist of both.
  for(const [y,r] of [[lower-4,25],[upper-9,22.5]]) {
    const q=Math.sqrt(r*r-(y-(r===25?lower:upper))**2);
    lathe(m,0,0,[[y-1.2,q-1],[y-1,q+1.6,0xd9dadb],[y+.4,q+1.6,night?glow(0xffe0ee):0xe6e7e8],[y+.6,q-1,0xaeb2b4]],detail?30:12,false);
  }
  // Five small spheres of hotel rooms between the shafts, and the ring beams.
  for(const y of [134,156.5,179,201.5,224])sphere(y,6,0,0,detail?12:7,detail?8:4,true);
  for(const y of [122.5,145,167.5,190,212.5,235])
    lathe(m,0,0,[[y-4,4],[y-3.2,10.8,joint],[y+1.6,10.8,night?glow(0xe4a8dc):0xc6c5c0],[y+2.4,4,joint]],detail?18:8,false);
  // The legs meet the ground at 60 degrees.
  for(const [x,z] of [[-.988,.151],[.38,-.925],[.67,.742]]) {
    const at=y=>{ const r=6+.577*(87-y); return [x*r,y,z*r]; };
    pipe(m,at(87),at(1.5),3.5,concrete,detail?12:6);
    lathe(m,at(3)[0],at(3)[2],[[-12,5.4],[3.4,5.4,joint],[4.6,3.6,joint]],detail?10:6);
  }
  // Round entrance hall.
  lathe(m,0,0,[[-12,46],[3.6,46,night?glow(0xe8cfa8):0x7f9099],[4.6,48,0xd6d6d2],[5.2,34,0xa9b19e],[9.6,33,night?glow(0xd9a7c4):0x8a8f99],[11,34.5,0xd6d6d2],[11.6,10,0xbfc0bd],[24,8.6,night?glow(0xf0a6cc):0x8b98a0]],detail?36:14);
  // Upper shaft, the small sphere at 350 metres and the aerial.
  lathe(m,0,0,[[292,8.5],[298,7.6,0xc7c8c6],[299,4.7,0xc7c8c6],[343,4.4,concrete]],detail?14:7);
  sphere(349,7,0,0,detail?14:8,detail?8:5);
  lathe(m,0,0,[[355,3],[358,2.6,0xc7c8c6],[388,2.2,0xd0d2d3],[389,1.6,0xb0402f],[418,1.3,0xe2e3e2],[419,.9,0xb0402f],[446,.6,0xe2e3e2],[468,.12,0xb0402f]],detail?8:4);
  if(detail)for(const y of [366,374,382,396,404,412]){ beam([-3,y,0],[3,y,0],.12,0x8c8f90);beam([0,y,-3],[0,y,3],.12,0x8c8f90); }
}

// A rounded triangle turns by 120 degrees on its way up and shrinks to 56
// percent between 45 and 605 metres. A notch down one corner draws the spiral:
// it begins in the south-west and ends in the north.
export function shanghaiTower(m) {
  const {detail,face,night}=m, top=605;
  const steps=detail?39:15, turnAt=y=>(-50-120*Math.max(0,y)/560)*Math.PI/180;
  const scale=y=>Math.exp(-.5823*Math.max(0,y-45)/560);
  // Angle from the notch; three arcs of 88.4 metres with softened corners.
  const reach=a=>{
    const t=((a*180/Math.PI+60)%120+120)%120-60, c=47.565*Math.cos(t*Math.PI/180), s=47.565*Math.sin(t*Math.PI/180);
    return Math.sqrt(88.38**2-s*s)-c-5.2*Math.max(0,(Math.abs(t)-36)/24)**2;
  };
  const angles=Array.from({length:steps},(_,i)=>(4.5+(351*i)/(steps-1))*Math.PI/180);
  // Corners lie at 60 degrees from the middle of an arc.
  const plan=y=>{
    const k=scale(y),a0=turnAt(y),p=(a,r)=>[k*r*Math.sin(a0+a),k*r*Math.cos(a0+a)];
    return [...angles.map(a=>p(a,reach(a+Math.PI/3))),p(0,reach(Math.PI/3)-7.5)];
  };
  const n=steps+1, at=(y,lift=()=>0)=>plan(y).map(([x,z],i)=>[x,y+lift(i),z]);
  const glass=[0x8fa7b3,0x86a0ad,0x9ab0ba,0x7d98a6], rows=detail?62:24, body=561;
  let low=at(-6);
  for(let j=0;j<rows;j++) {
    const Y=body*(j+1)/rows, high=at(Y), zone=(j+1)%Math.round(rows/8)===0;
    for(let i=0;i<n;i++) {
      const k=(i+1)%n, dark=i>=steps-1;
      const lit=night&&!dark&&(zone||!detail||chance(i,j)<.2);
      face(lit?glow(zone?detail?0xf6e4bd:0xb8a98a:!detail?haze(i,j):[0xe7d3a4,0xcfdce4][(i+j)%2]):dark?0x5b717d:zone?0xb9c4c8:glass[(i*2+j*3)%4],low[i],low[k],high[k],high[i]);
    }
    // Thin ledges mark the storeys of the outer glass.
    if(detail&&j%2)for(let i=0;i<steps-1;i++) {
      const u=low[i],v=low[i+1],f=q=>[q[0]*1.006,q[1]+.5,q[2]*1.006];
      face(0xc2ccd0,f(u),f(v),[f(v)[0],f(v)[1]+.8,f(v)[2]],[f(u)[0],f(u)[1]+.8,f(u)[2]]);
    }
    low=high;
  }
  // The parapet climbs round the open crown to 632 metres beside the notch.
  const lift=i=>i>=steps?0:26+45*((steps-1-i)/(steps-1))**1.5, crown=at(body,lift).map((p,i)=>{ const [x,z]=plan(Math.min(top,p[1]))[i]; return [x,p[1],z]; });
  crown[steps]=[...plan(588)[steps]];crown[steps]=[crown[steps][0],588,crown[steps][1]];
  const inner=p=>[p[0]*.9,p[1],p[2]*.9];
  for(let i=0;i<steps-1;i++) {
    const a=low[i],b=low[i+1],c=crown[i+1],d=crown[i];
    face(night?glow(i%3?0xcfe0ea:0xf4e6c6):glass[i%4],a,b,c,d);
    face(0x6f838d,inner(b),inner(a),inner(d),inner(c));
    face(0xd4dadb,d,c,inner(c),inner(d));
  }
  for(const [i,k] of [[steps-1,steps],[steps,0]])face(0x5b717d,low[i],low[k],crown[k],crown[i]);
  // Close the two ends of the wall at the notch.
  const [s,e]=[0,steps-1];
  face(0xd4dadb,inner(low[s]),low[s],crown[s],inner(crown[s]));
  face(0xd4dadb,low[e],inner(low[e]),inner(crown[e]),crown[e]);
  face(0xd4dadb,crown[steps],crown[s],inner(crown[s]));
  // Roof with the machine deck inside the crown.
  for(let i=1;i<n-1;i++)face(0x8b9498,low[0],low[i],low[i+1]);
  lathe(m,0,0,[[body,13],[580,12,0x7b888e],[581,3,0x9aa3a6]],detail?14:7);
  // Retail podium to the west of the tower and the hall in the south-east.
  const pod={wall:0xb7c0c3,roof:0x9ea59f,glass:[0x7f949e,0x8a9ea7],floor:5.5,sill:.3,band:0xc9cfd0,bay:6,open:.8,pier:0xc9cfd0,lit:.35,far:3};
  block(m,[[-58.3,15.4],[-63.9,13.3],[-67.5,5.2],[-107.2,-1.5],[-105.7,-43.8],[-102.6,-48.9],[-81.2,-54.5],[-47.1,-54.5],[-3.2,-49.9],[-21,-35.7],[-38.9,-14.7],[-51.6,7.2]],-5,36,pod,2);
  block(m,[[12.1,-49.9],[34,-45.9],[46.8,-38.7],[51.4,-22.9],[48.8,-17.3],[37.1,-13.7],[28.9,-29]],-5,14,pod,5);
}

// A square prism whose two opposite corners are pared away by great arcs, so
// that it ends in a blade with an opening below the top.
export function shanghaiWfc(m) {
  const {detail,face,night}=m, H=492, R=42.4, e=[.641,-.768], f=[.768,.641];
  const p=(a,b)=>[a*e[0]+b*f[0],a*e[1]+b*f[1]];
  // The two corners which stay end in a flat edge, 7 metres wide. The blade
  // is as wide as the square, its faces narrow from the roof down.
  const E=3.5, cut=y=>Math.max(4.6,R-.6-(R-5.2)*(Math.max(0,y)/H)**1.5), flank=y=>R+E-cut(y);
  const plan=y=>{ const c=cut(y),r=flank(y); return outwards([p(R,-E),p(R,E),p(r,c),p(-r,c),p(-R,E),p(-R,-E),p(-r,-c),p(r,-c)]); };
  const skinStyle={wall:0x8ba0ac,glass:[0x7b95a4,0x86a0ae,0x708b9b],floor:4.3,sill:.24,band:0xa9b9c1,bay:3.4,open:.8,lit:.14,far:5,blind:0x9db0ba};
  // Leaning walls between two levels, without a lid.
  const loft=(low,high,y,Y,seed)=>{
    m.skin(low.map(([x,z])=>[x,y,z]),high.map(([x,z])=>[x,Y,z]),skinStyle.wall,false);
    low.forEach((a,i)=>{ const j=(i+1)%low.length,b=low[j],w=Math.min(Math.hypot(b[0]-a[0],b[1]-a[1]),Math.hypot(high[j][0]-high[i][0],high[j][1]-high[i][1]));if(w>3)curtain(m,slant(a,b,high[i],high[j],y,Y),w,Math.max(0,y),Y,skinStyle,seed+i); });
  };
  // The opening takes 60 % of the width at its sill and 77 % at its head.
  const sillY=440, headY=474, sillW=25.5, headW=32.5;
  const levels=detail?[-6,40,80,120,160,200,240,280,320,360,400,sillY]:[-6,110,220,330,sillY];
  for(let i=1;i<levels.length;i++)loft(plan(levels[i-1]),plan(levels[i]),levels[i-1],levels[i],i*7);
  const lid=(r,y,col,down)=>{ const q=r.map(([x,z])=>[x,y,z]);if(down)q.reverse();for(let i=2;i<q.length;i++)face(col,q[0],q[i-1],q[i]); };
  lid(plan(sillY),sillY,night?glow(0xbfd6e4):0x93a3aa);
  // Two horns either side of the opening, which is wider at the top.
  for(const s of sides) {
    const horn=(y,u)=>{ const c=cut(y),r=flank(y); return outwards([p(s*R,-E),p(s*R,E),p(s*r,c),p(s*u,c),p(s*u,-c),p(s*r,-c)]); };
    loft(horn(sillY,sillW),horn(headY,headW),sillY,headY,s+9);
  }
  lid(plan(headY),headY,night?glow(0xd9e6ee):0x8a979d,true);
  loft(plan(headY),plan(H),headY,H,3);
  lid(plan(H),H,0x9aa5a9);
  // Edges of the blade and of the opening.
  const edge=night?glow(0xb9d3e6):0xc7d2d7;
  for(const s of sides)for(const c of sides) {
    const u=(y,a)=>{ const [x,z]=p(s*a,c*(cut(y)+.15)); return [x,y,z]; };
    m.beam(u(sillY,sillW),u(headY,headW),detail?.5:.8,edge);
  }
  for(const c of sides)for(const [y,a] of [[sillY,sillW],[headY,headW]]) {
    const q=s=>{ const [x,z]=p(s*a,c*(cut(y)+.15)); return [x,y,z]; };
    m.beam(q(-1),q(1),detail?.5:.8,edge);
  }
  // Stone base and the shopping hall, which goes round the tower in the east.
  const base={wall:0xa89f92,roof:0x9c9c96,glass:[0x64747c,0x6d7d85],floor:6,sill:.3,bay:5,open:.55,pier:0xb3aa9d,deep:.4,lit:detail?.4:.15,far:3};
  block(m,[p(R+7,3),p(3,R+7),p(-3,R+7),p(-R-7,3),p(-R-7,-3),p(-3,-R-7),p(3,-R-7),p(R+7,-3)],-6,17,base,4);
  block(m,[[-8.4,-74.4],[74.3,-46.4],[74.8,-33.1],[69.2,-27.5],[73.2,78.1],[84.5,90.8],[84.5,101.5],[69.2,105.6],[48.2,101.5],[-5.8,118.4],[-10.9,104.6],[-18.1,106.1],[-12.4,76],[-15.5,31.7],[32.4,27.1],[27.3,-32.6],[-19.6,-28],[-20.1,-41.3],[-7.9,-48.9],[-12.4,-66.8]],
    -5,19,{...base,wall:0xb1b7b6,pier:detail?0xc2c6c4:undefined,bay:8},5);
}

// Steps get shorter towards the top, as on a pagoda. Every step leans out a
// little under its cornice.
export function jinMao(m) {
  const {detail,face,night,beam}=m, silver=0xaeb6b8, bright=0xcfd5d5;
  const style={wall:silver,glass:[0x71838c,0x7b8d95,0x687a84],floor:detail?4:8,sill:.3,band:detail?0xa3adb1:undefined,bay:detail?3.4:5,open:.56,pier:bright,deep:.45,lit:detail?.1:.05,far:3,blank:detail?3.4:12,blind:0x94a3a9};
  // A square with stepped corners and a bay in the middle of every side.
  const plan=(h,c,b)=>{
    const q=detail?[[b,h+2.8],[b,h],[h-c,h],[h-c,h-c*.5],[h-c*.5,h-c*.5],[h-c*.5,h-c],[h,h-c],[h,b],[h+2.8,b]]:[[b,h+2.8],[h-c,h],[h-c*.5,h-c*.5],[h,h-c],[h+2.8,b]];
    const out=[];
    for(let k=0;k<4;k++)for(const [x,z] of q)out.push([[x,z],[z,-x],[-x,-z],[-z,x]][k]);
    return outwards(out);
  };
  const tiers=[[-6,66,27,5],[66,118,26.4,6],[118,163,25.7,7],[163,203,25,8],[203,238,24.2,8.8],[238,269,23.4,9.6],[269,296,22.4,10.2],[296,318,21.4,10.6],[318,335,20.2,10.6],[335,348,18.8,10.2]];
  const ringAt=(r,y)=>r.map(([x,z])=>[x,y,z]);
  // The outline has re-entrant corners, all of them in sight of the middle.
  const lid=(r,y)=>r.forEach(([x,z],i)=>{ const [u,v]=r[(i+1)%r.length];face(bright,[0,y,0],[x,y,z],[u,y,v]); });
  tiers.forEach(([y,Y,h,c],k)=>{
    const r=plan(h,c,9.2),lip=plan(h+1.1,c,9.2),foot=Math.max(0,y);
    m.skin(ringAt(r,y),ringAt(r,Y-5),silver,false);
    edges(r,(p,w,i)=>curtain(m,p,w,foot,Y-5,style,k*9+i));
    // The flared cornice lights up at night.
    m.skin(ringAt(r,Y-5),ringAt(lip,Y-.6),night?glow(k%2?0xf3dca6:0xe8cf98):bright,false);
    m.skin(ringAt(lip,Y-.6),ringAt(lip,Y),bright,false);
    lid(lip,Y);
  });
  // Four smaller steps, then a cluster of blades round the mast.
  for(const [y,Y,h] of detail?[[348,360,15.5],[360,370,12.4],[370,378,9.4],[378,384,6.6]]:[[348,366,14.6],[366,384,8.6]]) {
    const r=plan(h,h*.44,h*.3),lip=plan(h+.8,h*.44,h*.3);
    m.skin(ringAt(r,y),ringAt(r,Y-2),night?glow(0xe6cf9c):0x93a0a5,false);
    m.skin(ringAt(r,Y-2),ringAt(lip,Y),bright,false);
    lid(lip,Y);
  }
  for(const s of sides)for(const t of sides)for(const [d,h] of detail?[[4.2,392],[2.6,399]]:[[3.4,397]])
    face(bright,[0,384,0],[s*d,384,t*d],[s*d*.35,h,t*d*.35],[0,h+3,0]),face(bright,[s*d,384,t*d],[0,384,0],[0,h+3,0],[s*d*.35,h,t*d*.35]);
  lathe(m,0,0,[[384,2.2],[398,1.4,bright],[406,.8,bright],[407,1.3,bright],[409,.7,bright],[420.5,.1,bright]],detail?8:4);
  if(detail)for(const s of sides)for(const t of sides)beam([s*5,384,t*5],[s*1.2,396,t*1.2],.25,bright);
  // Entrance halls on all four sides and the curved shopping hall.
  const low={...style,floor:5,bay:4,far:4,lit:.2};
  for(const [x,z,w,d] of [[0,37,18.4,15],[0,-37,18.4,15],[37,0,15,18.4],[-37,0,15,18.4]])block(m,[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]],-5,11,low,Math.abs(x+2*z));
  const hall=[[-85.1,58.2],[-88.6,-71.4],[-85.6,-81.1],[-72.8,-81.6],[-58.5,-74.9],[-44.8,-66.3],[-39.7,63.8]];
  block(m,hall,-5,19,{...low,roof:0xb7bcbc},3);
  if(detail)edges(outwards(hall),(p,w)=>panel(m,p,0,19,w,1.1,.3,bright));
}
