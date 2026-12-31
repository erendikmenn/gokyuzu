// Offline collision test, in the site's tangent plane. Clip the actual mesh
// to each retained building's vertical interval, including its terrain skirt.
// A plan-only check would reject overhanging roofs and observation decks.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';

// The Skytree columns pass through the Solamachi roof. Kocatepe rests on a
// shared shopping/parking podium. Neither foundation may cross an outer wall.
const podiums={
  'tokyo-skytree':{area:12515,height:19},
  kocatepe:{area:22249,height:4},
};

// Lots which a model rises out of: malls and podiums around the foot of a
// tower, mosques under their own domes and minarets. Area in square metres.
const through={
  'masjid-al-haram':[51009,70538,68776,5466,21447],
  'makkah-clock':[32293],
  'masjid-an-nabawi':[98494],
  'kingdom-centre':[41915],
  'al-faisaliah':[11636],
  'emirates-office':[19994,25514,568],
  'emirates-hotel':[25514],
};

function clip(poly,y,sign) {
  const result=[];
  for(let i=0;i<poly.length;i++) {
    const p=poly[i],q=poly[(i+1)%poly.length];
    if((p[1]-y)*sign>=0)result.push(p);
    if((p[1]-y)*(q[1]-y)<0) {
      const t=(y-p[1])/(q[1]-p[1]);
      result.push([p[0]+t*(q[0]-p[0]),y,p[2]+t*(q[2]-p[2])]);
    }
  }
  return result;
}

function inside([x,,z],rings) {
  let result=false;
  for(const ring of rings)for(let j=0;j<ring.length;j++) {
    const [u,,v]=ring[j],[U,,V]=ring[(j+1)%ring.length];
    if((z>v)!==(z>V)&&x<u+(U-u)*(z-v)/(V-v))result=!result;
  }
  return result;
}

const side=(u,v,w)=>(v[0]-u[0])*(w[2]-u[2])-(v[2]-u[2])*(w[0]-u[0]);
function crosses(p,q,a,b) {
  return side(p,q,a)*side(p,q,b)<0 && side(a,b,p)*side(a,b,q)<0;
}

function clearOfWalls(poly,rings,support) {
  // Proper crossings, complete containment in either direction, and holes.
  if(inside(rings[0][0],[poly]))return false;
  for(let i=0;i<poly.length;i++) {
    const p=poly[i],q=poly[(i+1)%poly.length];
    if(inside(p,rings)!==support)return false;
    for(const ring of rings)for(let j=1;j<ring.length;j++)
      if(crosses(p,q,ring[j-1],ring[j]))return false;
  }
  return true;
}

export function checkClearance(site,neighbours) {
  const podium=podiums[site.id],own=through[site.id]||[];
  for(const area of own)assert.ok(neighbours.some(p=>p.area===area),site.id+' retained its '+area+' m² lot');
  for(const detail of [false,true]) {
    const g=landmarkGeometry(site,0,detail),pos=g.attributes.position,idx=g.index.array;
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    const points=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i)]);
    let seated=false;
    for(const {rings,area,height,base} of neighbours) {
      if(own.includes(area))continue;
      const xs=rings[0].map(p=>p[0]),zs=rings[0].map(p=>p[2]);
      const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
      if(max.x<=west||min.x>=east||max.z<=north||min.z>=south)continue;
      const support=!!podium&&area===podium.area&&height===podium.height&&inside([0,0,0],rings);
      const bottom=base||-Math.min(14,3+.21*Math.sqrt(area));
      for(let j=0;j<idx.length;j+=3) {
        const a=points[idx[j]],b=points[idx[j+1]],c=points[idx[j+2]];
        if(Math.min(a[1],b[1],c[1])>=height||Math.max(a[1],b[1],c[1])<=bottom||
          Math.min(a[0],b[0],c[0])>=east||Math.max(a[0],b[0],c[0])<=west||
          Math.min(a[2],b[2],c[2])>=south||Math.max(a[2],b[2],c[2])<=north)continue;
        const poly=clip(clip([a,b,c],bottom,1),height,-1);
        assert.ok(clearOfWalls(poly,rings,support),
          site.id+' '+(detail?'near':'far')+' triangle '+j/3+' intersects '+area+' m² OSM lot');
        if(support)seated=true;
      }
    }
    assert.equal(seated,!!podium,site.id+' retained structural podium');
    g.dispose();
  }
}
