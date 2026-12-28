// SAMPLE=10000 node tools/qa/world-residential.mjs map.json files.json [map-dirs...]
// Audit the retained city prefix, lot clearances and raw worker output
// on an evenly distributed sample from the real offline inventory.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { vectorSample } from './world-survey-files.mjs';
import { cityZones } from '../../src/maps/world/city-zones.js';
import { footprints } from '../../src/maps/world/city-footprints.js';
import { addHouses } from '../../src/maps/world/city-residential.js';
import { makeCityMesh } from '../../src/maps/world/city-mesh.js';
import { canopy } from '../../src/maps/world/city-canopy.js';

const {available,keys,bytes}=await vectorSample(process.argv.slice(2));
const stats={available,sampled:0,eligible:0,changed:0,measured:0,generated:0,transferred:0,
  maxTransfer:0,gardens:0,maxGardenBytes:0,wet:0,wrongZone:0,overlap:0,examples:[]};
const time=[],worker=[];
for(const key of keys) {
  const raw=bytes(key),data=raw[0]===31?gunzipSync(raw,{maxOutputLength:6000000}):raw;
  const l=new VectorTile(new PbfReader(data)).layers;
  stats.sampled++;
  if(!l.transportation||!l.landuse||l.aeroway?.length)continue;
  stats.eligible++;
  const [x,y]=key.slice(4).split('-').map(Number);
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const zones=cityZones(l,span),extent=l.building?.extent||4096;
  const job={x,y,lat,size:1024,cityProfile:'high'};
  const plans=footprints(l.building,span,x,y,zones),n=plans.length;
  stats.measured+=n;
  const t0=performance.now();
  const gardens=[];
  const added=addHouses(plans,l,span,job,extent,gardens);
  time.push(performance.now()-t0);
  if(!added)continue;
  stats.changed++;
  stats.generated+=added;
  const city=makeCityMesh(plans,zones,job,span,extent);
  const trees=canopy(zones,job,gardens);
  worker.push(performance.now()-t0);
  assert.equal(plans.length,n+added,key);
  assert.ok(city && city.inferred && city.inferred[0]<=n,key);
  stats.transferred+=city.ends.length-city.inferred[0];
  stats.maxTransfer=Math.max(stats.maxTransfer,Object.values(city).reduce((b,a)=>b+a.byteLength,0));
  const occupied=new Map(),q=256/extent;
  for(let i=0;i<plans.length;i++) {
    const h=plans[i],extra=i>=n;
    assert.equal(!!h.inferred,extra,key);
    if(extra && zones.landUse(h.cx,h.cz)!=='residential')stats.wrongZone++;
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for(const p of h.rings[0]) {
      a=Math.min(a,p.x);b=Math.min(b,p.y);c=Math.max(c,p.x);d=Math.max(d,p.y);
      if(extra&&zones.submerged(p.x*q,p.y*q))stats.wet++;
    }
    const box={a,b,c,d},ratio=32/extent;
    for(let v=Math.max(0,Math.floor(b*ratio));v<=Math.min(31,d*ratio);v++) {
      for(let u=Math.max(0,Math.floor(a*ratio));u<=Math.min(31,c*ratio);u++) {
        const id=u+32*v,group=occupied.get(id)??[];
        if(extra&&group.some(r=>a<r.c&&c>r.a&&b<r.d&&d>r.b))stats.overlap++;
        group.push(box);
        occupied.set(id,group);
      }
    }
  }
  if(gardens.length) {
    const original=canopy(zones,job),prefix=original?.byteLength||16;
    if(original)assert.deepEqual(trees.subarray(16,prefix),original.subarray(16),key);
    if(trees) {
      stats.maxGardenBytes=Math.max(stats.maxGardenBytes,trees.byteLength-prefix);
      assert.ok(trees.length<=16+23600*12,key);
      const view=new DataView(trees.buffer);
      for(let i=prefix;i<trees.length;i+=12) {
        const a=view.getFloat32(i,true),b=view.getFloat32(i+4,true);
        if(zones.landUse(a,b)!=='residential')stats.wrongZone++;
        if(zones.submerged(a/zones.step+128,b/zones.step+128))stats.wet++;
        const x=(a/span+.5)*extent,y=(b/span+.5)*extent;
        const group=occupied.get(Math.floor(x*32/extent)+32*Math.floor(y*32/extent));
        if(group?.some(h=>x>h.a&&x<h.c&&y>h.b&&y<h.d))stats.overlap++;
        stats.gardens++;
      }
    }
  }
  if(stats.examples.length<8)stats.examples.push({key,measured:n,added});
}
function report(times) {
  times.sort((a,b)=>a-b);
  return [.5,.95,.99,1].map(q=>Number(times[Math.max(0,Math.ceil(q*times.length)-1)]?.toFixed(3)));
}
console.log(JSON.stringify({...stats,lotMs:report(time),lotAndMeshMs:report(worker)}));
if(!stats.generated||stats.overlap||stats.wet||stats.wrongZone)process.exitCode=1;
