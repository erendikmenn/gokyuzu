import { vertexBudget } from './city-profile.js';

// Give the tallest outlines one course before the first large floor
// plates can spend everything on piers. The input is ordered by projected
// size, which can put an entire block ahead of a slender skyscraper.
const heights=[90,125,160,200,250,300];
export const crestCost=(b,threshold)=>b.height>=threshold&&b.height-b.base>=35&&b.area>=90?
  4*(b.rings[0].length-1):0;

// Only needed when the worst case (a shop on every edge) would cross a
// buffer limit. Count possible shop fronts without triangulating twice.
// Any overestimate leaves room unused. A hip can replace four roof
// vertices with eighteen and its eaves can be below the street threshold.
function reserve(buildings,zones,scale,half,minimum,limit,reach) {
  let n=minimum;
  for(const b of buildings) {
    if(b.base)continue;
    const pitch=b.corners===4&&b.height<=16;
    if(pitch)n+=14;
    if(b.height<=5||n>=limit)continue;
    const ring=b.rings[0];
    for(let i=1;i<ring.length;i++) {
      const a=ring[i-1],p=ring[i];
      const x=(a.x-half)*scale,z=(a.y-half)*scale,X=(p.x-half)*scale,Z=(p.y-half)*scale;
      const dx=X-x,dz=Z-z;
      const length=Math.hypot(dx,dz);
      // The narrowest ground module is six metres (gf_lobby).
      if(length<.55*6)continue;
      const street=zones.road((x+X)*.5,(z+Z)*.5,dz/length,-dx/length,reach);
      if(street===2||street===1&&(pitch||b.height<9))n+=4;
      if(n>=limit)return n;
    }
  }
  return n;
}

// Buy extra *whole* sets of facade quads only from spare vertices. No
// change to the existing profile limit, the ranked prefix, or the index
// width of a tile that still fits 16-bit indices.
export function facadeBudget(buildings,zones,scale,half,compact,profile,distant,reach=0) {
  const limit=vertexBudget(compact,profile);
  const crests=new Uint32Array(heights.length);
  let minimum=0,original=0,ceiling=0,tall=false,raised=0;
  for(const b of buildings) {
    const c=b.corners;
    minimum+=5*c;
    original+=9*c+14;
    ceiling+=(b.base?5:9)*c+(c===4&&b.height<=16?14:0);
    if(b.height>=38)tall=true;
    if(distant&&b.base>=35)raised++;
    const cost=crestCost(b,heights[0]);
    if(cost)for(let i=0;i<heights.length&&heights[i]<=b.height;i++)crests[i]+=cost;
  }
  let extra=0;
  const stop=minimum<=65535?Math.min(65535,limit):limit;
  if(tall&&minimum<stop) {
    const rate=distant?.08:profile==='software'?.02:compact||profile==='low'?.04:profile==='medium'?.075:.12;
    const max=distant?512:profile==='software'?512:compact?1800:profile==='low'?3200:profile==='medium'?7800:14400;
    // Two open storeys must fit even in a sparse, four-piece skyline.
    // Protect up to 96 vertices within the existing 512 vertex cap.
    const floor=distant?32+32*Math.min(3,raised):192;
    const wanted=Math.min(max,Math.max(floor,Math.floor(minimum*rate)));
    const held=distant?minimum:ceiling+wanted<=stop?ceiling:reserve(buildings,zones,scale,half,minimum,stop,reach);
    extra=Math.max(0,Math.min(wanted,stop-held));
  }
  const tier=crests.findIndex(cost=>cost<=extra*.5);
  return {capacity:Math.min(limit,original+extra),extra,
    protectedHeight:heights[tier]??Infinity,held:crests[tier]||0};
}
