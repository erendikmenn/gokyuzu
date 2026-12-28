// Decode *each* polygon, not each MVT feature. OpenMapTiles groups
// unrelated buildings by render height; one feature can contain an entire
// neighbourhood. Keep the original rings, including interior courtyards.
import { classifyRings } from '@mapbox/vector-tile';
import { dimensions, featureSeed } from './city-styles.js';

function signedArea(ring) {
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=ring[i-1].x*ring[i].y-ring[i-1].y*ring[i].x;
  return sum*.5;
}

export function footprints(layer,span,x,y,zones) {
  if(!layer)return [];
  const {extent}=layer, scale=span/extent, result=[];
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i), tags=f.properties;
    if(f.type!==3||tags.hide_3d===true||tags.hide_3d===1)continue;
    for(const rings of classifyRings(f.loadGeometry())) {
      const exterior=rings[0];
      if(exterior.length<4)continue;
      let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
      for(const p of exterior) {
        x0=Math.min(x0,p.x); x1=Math.max(x1,p.x);
        z0=Math.min(z0,p.y); z1=Math.max(z1,p.y);
      }
      zones.clearBuilding(x0,z0,x1,z1,extent);
      const u=(x0+x1)/2,v=(z0+z1)/2;
      // MVT has an overlap margin. Exactly one cell owns the centre, even
      // when a building straddles 180 degrees or a north/south cell edge.
      if(u<0||v<0||u>=extent||v>=extent)continue;
      let area=0,corners=0;
      for(let j=0;j<rings.length;j++) {
        const r=rings[j], a=signedArea(r);
        // In x-east/z-south the exterior is clockwise, the holes opposite.
        if((a<0)!==(j>0))r.reverse();
        area+=(j?-1:1)*Math.abs(a);
        corners+=r.length-1;
      }
      area*=scale*scale;
      if(!(area>=12)||corners>4096)continue;
      const cx=(u-extent/2)*scale,cz=(v-extent/2)*scale;
      const key=featureSeed(2*x*extent+x0+x1,2*y*extent+z0+z1);
      const zone=zones.landUse(cx,cz);
      const dims=dimensions(tags,area,key,zone);
      if(!dims)continue;
      // Keep a distant skyline first. A small stable variation prevents
      // identical one-storey neighbours from disappearing in source order.
      const score=Math.sqrt(area)*Math.max(4,dims.height)*(.8+(key&255)/640);
      result.push({rings,tags,area,corners,cx,cz,key,zone,height:dims.height,base:dims.base,score});
    }
  }
  result.sort((a,b)=>b.score-a.score||a.key-b.key);
  return result;
}

export function flatten(rings,scale,half) {
  const flat=[],holes=[];
  for(const r of rings) {
    if(r.length<4)continue;
    if(flat.length)holes.push(flat.length/2);
    for(let j=0;j<r.length-1;j++)flat.push((r[j].x-half)*scale,(r[j].y-half)*scale);
  }
  return {flat,holes};
}
