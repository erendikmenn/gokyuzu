// Original low-poly construction for the two positively identified spans.
// Tower positions, heights, widths and deck axes come from bridge-east-river.
// Profiles, trusses, lamp colours and Manhattan light spacing are illustrative.
import { CABLE } from './bridge-format.js';
import { masonryBlock } from './bridge-anchorages.js';

const stone=0xb2a18b, cap=0xd2c4ac, shade=0x766a60, steel=0x597487, rim=0x8fa4ad;
const asphalt=0x444342, dark=0x36444c, amber=0xffca76;

export function suspension(r,g,detail) {
  const {a,b,axis,stone:masonry,west,east,upper}=r.suspension;
  const {vertex,quad,box,night}=g,{dx,dz,length}=axis;
  const w=r.width/2,span=b.s-a.s,center=(a.s+b.s)/2;
  const at=s=>({x:axis.x+s*dx,z:axis.z+s*dz,nx:-dz,nz:dx});
  const deck=s=>{
    const t=s/length;
    return west+(east-west)*t+(44.5-(west+east)/2)*4*t*(1-t);
  };
  const metal=masonry?0x6c7472:steel;
  const cable=masonry?0x9a8873:0x7a94a8;
  const panels=detail===2?36:detail===1?16:10;
  const marks=[-12.5,-4.2,4.2,12.5];
  function stripe(p,u,y,j,prev) {
    const k=vertex(p,u-.115,y+.07,0xd1cbbc);
    vertex(p,u+.115,y+.07,0xd1cbbc);
    if(prev>=0)quad(2,prev+k-j,k,k+1,prev+k-j+1);
  }

  // Each tier is an indexed continuous box girder. The two upper roads
  // on Manhattan leave a void down the middle over the lower level.
  function girder(lane,dy,depth) {
    let prev=-1;
    for(let i=0;i<=panels;i++) {
      const t=i/panels,s=length*t;
      const offset=lane?lane.u0+(lane.u1-lane.u0)*t:0;
      const half=lane?(!i||i===panels?lane.width/2:4.75):w;
      const left=offset-half,right=offset+half;
      const p=at(lane?lane.s0+(lane.s1-lane.s0)*t:s),y=deck(s)+dy;
      const j=vertex(p,left,y,asphalt,0,-half,s);
      vertex(p,right,y,asphalt,0,half,s);
      vertex(p,left,y-depth,metal);vertex(p,right,y-depth,dark);
      vertex(p,left,y+1.1,rim);vertex(p,right,y+1.1,rim);
      if(detail===2) {
        if(lane)stripe(p,offset,y,j,prev);
        else if(masonry)for(const u of marks)stripe(p,u,y,j,prev);
      }
      if(i) {
        quad(0,prev,j,j+1,prev+1);
        quad(0,prev,j,j+2,prev+2);
        quad(0,prev+1,prev+3,j+3,j+1);
        quad(1,prev,j,j+4,prev+4);
        quad(1,prev+1,j+1,j+5,prev+5);
        quad(1,prev+2,prev+3,j+3,j+2);
      }
      prev=j;
    }
  }
  girder(null,0,masonry?3.3:3.8);
  if(upper)for(const lane of upper)girder(lane,7.6,1.4);

  // The surveyed promenade divides around the centre leg of both
  // Brooklyn towers. Keep this split even in the medium-distance mesh.
  if(masonry) {
    const walk=Array.from({length:panels+1},(_,i)=>length*i/panels);
    for(const {s} of [a,b])walk.push(s-16,s-8.6,s+8.6,s+16);
    walk.sort((x,y)=>x-y);
    const gap=s=>2.55*Math.min(1,Math.max(0,(16-Math.min(Math.abs(s-a.s),Math.abs(s-b.s)))/7.4));
    for(const sign of [-1,1]) {
      let prev=-1;
      for(const s of walk) {
        const p=at(s),y=deck(s),outer=sign*(2.45+.72*gap(s));
        const j=vertex(p,sign*gap(s),y+3.7,0xb8a58d);
        vertex(p,outer,y+3.7,0xb8a58d);vertex(p,outer,y+2.7,metal);
        if(detail===2)vertex(p,outer,y+4.7,0x827763);
        if(prev>=0) {
          quad(1,prev,j,j+1,prev+1);
          quad(1,prev+1,j+1,j+2,prev+2);
          if(detail===2)quad(2,prev+1,j+1,j+3,prev+3);
        }
        prev=j;
      }
    }
  }

  function band(t,p,q,u,v,y,Y,r,c) {
    const j=vertex(p,u,y-r,c);
    vertex(p,u,y+r,c);vertex(q,v,Y+r,c);vertex(q,v,Y-r,c);
    quad(t,j,j+1,j+2,j+3);
  }
  function vertical(t,p,u,y,Y,r,c) {
    const j=vertex(p,u-r,y,c);
    vertex(p,u+r,y,c);vertex(p,u+r,Y,c);vertex(p,u-r,Y,c);
    quad(t,j,j+1,j+2,j+3);
    if(detail===2) {
      const k=vertex(p,u,y,c,-r);
      vertex(p,u,y,c,r);vertex(p,u,Y,c,r);vertex(p,u,Y,c,-r);
      quad(t,k,k+1,k+2,k+3);
    }
  }

  function brooklyn(p,top,h) {
    // Two pointed openings between three masonry legs. Keep a clear
    // road through each portal instead of the survey's solid extrusions.
    box(0,p,-20,20,-6,h-3,8.1,stone,shade);
    box(0,p,-19,19,h-3.15,h-.1,8.6,cap,stone);
    for(const u of [-15,0,15])box(0,p,u-2.35,u+2.35,h-.2,top-4,7.5,cap,stone);
    for(const u of [-7.5,7.5]) {
      const n=detail?4:2,d=7.54,step=5.2/n;
      let prev=-1,low;
      for(let j=-n;j<=n;j++) {
        const x=u+j*step,y=top-22+11*Math.sqrt(1-Math.abs(j/n));
        const k=vertex(p,x,y,stone,-d);
        vertex(p,x,top-4,stone,-d);
        vertex(p,x,y,stone,d);vertex(p,x,top-4,stone,d);
        if(prev>=0) {
          quad(0,prev,k,k+1,prev+1);
          quad(0,prev+2,k+2,k+3,prev+3);
          quad(1,prev,prev+2,k+2,k);
          if(detail===2)for(const sign of [-1,1]) {
            const q={...p,x:p.x+dx*sign*d*1.006,z:p.z+dz*sign*d*1.006};
            band(2,q,q,x-step,x,low+.65,y+.65,.65,j%2?0xc4b7a0:cap);
          }
        }
        prev=k;low=y;
      }
    }
    box(0,p,-17.8,17.8,top-5,top,8,cap,stone);
    if(detail) {
      box(1,p,-17.8,17.8,top-6.1,top-5.1,8.3,cap,shade);
      for(const u of [-15,15])box(1,p,u-1.5,u+1.5,top-2.8,top,8.25,night?amber:cap,stone);
    }
    if(detail===2) {
      for(const y of [3,h-7])box(2,p,-20.5,20.5,y,y+1.1,8.6,stone,shade);
      for(const u of [-15,0,15]) {
        box(2,p,u-2.65,u+2.65,h,h+1.2,7.9,cap,shade);
        box(2,p,u-2.56,u+2.56,top-23,top-22,7.8,cap,shade);
        box(2,p,u-2,u+2,top-5,top,8.36,cap,stone);
      }
      box(2,p,-18.2,18.2,top-1,top-.2,8.45,cap,shade);
    }
  }

  function manhattan(p,top,h) {
    box(0,p,-20.2,20.2,-6,6.8,6,0x939087,shade);
    for(const u of [-16,16]) {
      const edge=Math.sign(u)*17.7;
      box(0,p,u-2.35,u+2.35,5.8,h-3,3.9,rim,steel);
      box(0,p,edge-.72,edge+.72,h-3,h+13,3.9,rim,steel);
      box(0,p,u-2.35,u+2.35,h+13,top,3.9,rim,steel);
      if(detail)box(1,p,u-3.1,u+3.1,top-4,top,5,night?amber:rim,steel);
      if(detail===2) {
        for(const z of [-4,4]) {
          const q={...p,x:p.x+dx*z,z:p.z+dz*z};
          vertical(2,q,u,7,h-3,1.62,0x43576c);
          vertical(2,q,u,h+13,top-4,1.62,0x43576c);
          q.x+=dx*z*.03;q.z+=dz*z*.03;
          for(let i=0;i<12;i++) {
            const y=8+i*7.4,s=i%2?1.55:-1.55;
            if(y<h+13 && y+7.4>h-3)continue;
            band(2,q,q,u-s,u+s,y,y+7.4,.63,rim);
          }
        }
        for(const y of [8,h-6,h+13,top-29,top-14])box(2,p,u-2.7,u+2.7,y,y+1.4,4.3,steel,dark);
      }
    }
    for(const y of [h-4,top-29,top-14,top-3])box(0,p,-15,15,y,y+2.9,3.6,rim,steel);
    // Through-bracing at both sides of the tower, above traffic.
    for(const z of [-3.7,3.7])for(const y of [top-26,top-11]) {
      const q={...p,x:p.x+dx*z,z:p.z+dz*z};
      for(const u of [-13,0]) {
        band(1,q,q,u,u+13,y,y+8,1.04,rim);
        band(1,q,q,u,u+13,y+8,y,1.04,steel);
      }
    }
  }
  for(const tower of [a,b]) {
    g.tower({stone:masonry,deck:deck(tower.s)});
    (masonry?brooklyn:manhattan)(at(tower.s),tower.height,deck(tower.s));
    g.tower(null);
  }

  let left=masonry?0:a.s-span*.5,right=masonry?length:b.s+span*.5;
  for(const block of r.suspension.blocks) {
    masonryBlock(block,r.suspension,g,at,deck,detail);
    if(!masonry && !block.wing) {
      if(block.west)left=block.hi;
      else right=block.lo;
    }
  }
  // NYC DOT reports 166 necklace LEDs on Brooklyn Bridge. Assign 83
  // intervals per modelled side. Store their pitch on the cable itself
  // so it survives changes to panel count and lower-detail approaches.
  // https://www.nyc.gov/html/dot/html/pr2024/brooklyn-bridge-glow-up.shtml
  const period=masonry?(right-left)/83:22;
  const necklace=(CABLE+Math.round(period*8))/32;
  for(const sign of [-1,1]) {
    const u=sign*(masonry?14.2:w-.35);
    const crown=Math.min(a.height,b.height)-2.2,sag=deck(center)+(masonry?5.5:11.5);
    const cableY=s=>{
      if(s<a.s)return deck(left)+4+(crown-deck(left)-4)*((s-left)/(a.s-left))**1.6;
      if(s>b.s)return deck(right)+4+(crown-deck(right)-4)*((right-s)/(right-b.s))**1.6;
      return sag+(crown-sag)*((s-center)*2/span)**2;
    };
    const n=detail===2?16:detail===1?8:6;
    let last=-1;
    for(const [s0,s1,steps] of [[left,a.s,n/2],[a.s,b.s,n],[b.s,right,n/2]]) {
      for(let i=0;i<steps;i++) {
        const s=s0+(s1-s0)*i/steps,t=s0+(s1-s0)*(i+1)/steps;
        const p=at(s),q=at(t),y=cableY(s),Y=cableY(t);
        if(last<0) {
          last=vertex(p,u,y-.72,cable,0,-necklace,s);
          vertex(p,u,y+.72,cable,0,necklace,s);
        }
        const end=vertex(q,u,Y-.72,cable,0,-necklace,t);
        vertex(q,u,Y+.72,cable,0,necklace,t);
        quad(0,last,last+1,end+1,end);
        last=end;
        if(detail===2) {
          // A second face preserves the cable when seen from above.
          const j=vertex(p,u-.53,y,cable,0,-necklace,s);
          vertex(p,u+.53,y,cable,0,necklace,s);vertex(q,u+.53,Y,cable,0,necklace,t);vertex(q,u-.53,Y,cable,0,-necklace,t);
          quad(2,j,j+1,j+2,j+3);
        }
        if(i && y>deck(s)+2)vertical(1,p,u,deck(s),y,.22,metal);
        if(detail===2 && masonry && i%2===0) {
          const tower=s0===a.s && i>=steps/2 || s0===b.s ? b:a;
          band(2,at(tower.s),q,u,u,tower.height-5,deck(t)+.3,.22,metal);
        }
      }
    }
    for(let i=0;i<panels;i++) {
      const s=length*i/panels,t=length*(i+1)/panels,p=at(s),q=at(t);
      const y=deck(s),Y=deck(t);
      const truss=masonry?3:6.35;
      if(detail===2) {
        band(2,p,q,u,u,y+truss,Y+truss,.3,metal);
        band(2,p,q,u,u,y+(i%2?truss:0),Y+(i%2?0:truss),.3,rim);
      }
      if(night && i%2===0) {
        // Seat each reflector on the top edge of the parapet.
        // Snap its position to the 34 m illumination period on the deck.
        const light=Math.min(length-.48,(Math.floor(s/34)+.5)*34);
        const support=at(light),h=deck(light)+1.07;
        const j=vertex(support,sign*w,h,amber,-.43);
        vertex(support,sign*w,h,amber,.43);
        if(!detail) {
          vertex(support,sign*(w-.22),h+.17,amber);
          g.triangle(0,j,j+1,j+2);
          continue;
        }
        vertex(support,sign*(w-.22),h+.17,amber,.43);
        vertex(support,sign*(w-.22),h+.17,amber,-.43);
        quad(0,j,j+1,j+2,j+3);
      }
    }
  }
  // Shore trestles stop before the anchorages. No generic river piers.
  if(!masonry)for(let i=1;i<=4;i++)for(const s of [left*i/5,length-(length-right)*i/5]) {
    box(1,at(s),-w*.68,w*.68,-5,deck(s)-3.8,1.8,stone,shade);
  }
  g.station(at(center),.5,0);
}
