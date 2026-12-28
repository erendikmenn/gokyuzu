// Optional offline audit of the actual OpenMapTiles building anchors. Reads
// the packed OpenFreeMap extract (© OpenStreetMap contributors, ODbL 1.0)
// without writing, downloading, or committing any source tiles.
import assert from 'node:assert/strict';
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group } from 'three';
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { footprints } from '../src/maps/world/city-footprints.js';
import { cityZones } from '../src/maps/world/city-zones.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameLandmarks } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

// Rounded plan areas in square metres distinguish the surveyed parts even
// where several neighbours share a single render_height and MVT feature.
const surveyed={
  'notre-dame':[12,12,24,84,84,100,151,192,205,512,658,1344,2427,2912,6248],
  'louvre-pyramid':[63,63,67,1342],
  'catedral-da-se':[144,144,519,666,2507],
  masp:[180,207,2138],
  copan:[2648,2904],
  'altino-arantes':[17,30,210],
  'edificio-italia':[103,105,217,218,813,920],
  martinelli:[1678],
};
const root='.cache/simge51/';
const manifest=existsSync(root+'map.json') && JSON.parse(readFileSync(root+'map.json','utf8'));
const cache=new Map();
function anchors(x,y) {
  const key='osm/'+x+'-'+y;
  if(cache.has(key))return cache.get(key);
  if(!manifest[key])return [];
  const [hash,offset,length]=manifest[key];
  assert.match(hash,/^[0-9a-f]{24}$/);
  assert.ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>0&&length<=24*1024*1024);
  const fd=openSync(root+'map/'+hash+'.bin','r'), bytes=Buffer.alloc(length);
  try { assert.equal(readSync(fd,bytes,0,length,offset),length); }
  finally { closeSync(fd); }
  const layers=new VectorTile(new PbfReader(gunzipSync(bytes))).layers;
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const result=footprints(layers.building,span,x,y,cityZones(layers,span))
    .map(({cx,cz,area})=>[cx,cz,Math.round(area)]);
  cache.set(key,result);
  return result;
}

function audit(site) {
  const grid=freeGrid(site), layer=gameLandmarks(new Group(),grid);
  const x=(site.lon+180)*16384/360, y=8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI);
  const margin=300*16384/(40030228.88*Math.cos(site.lat*Math.PI/180));
  const masked=[];
  // Close landmarks share a search disc. Charge a replaced footprint only
  // to its nearest site, retaining the full 240 m check for neighbouring lots.
  const nearby=landmarkSites.filter(s=>s!==site).map(s=>grid.fwd(s.lon,s.lat))
    .filter(([x,n])=>Math.hypot(x,n)<480);
  let kept=0;
  for(let i=Math.floor(x-margin);i<=x+margin;i++)for(let j=Math.floor(y-margin);j<=y+margin;j++) {
    const lon=(i+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-(j+.5)/8192)))*180/Math.PI;
    const [X,N]=grid.fwd(lon,lat),[a,b,k,d]=surfaceFrame(grid,lon,lat);
    for(const [u,v,area] of anchors(i,j)) {
      const east=X+a*u+k*v, south=-N+b*u+d*v;
      const distance=Math.hypot(east,south);
      if(distance>240)continue;
      if(!layer.excludes(east,south))kept++;
      else if(!nearby.some(([x,n])=>Math.hypot(east-x,south+n)<distance))masked.push(area);
    }
  }
  layer.dispose();
  assert.deepEqual(masked.sort((a,b)=>a-b),surveyed[site.id],site.id+' replaced polygons');
  assert.ok(kept>0,site.id+' neighbouring buildings');
  console.log('PASS',site.id,masked.length,'OSM parts replaced,',kept,'neighbours retained');
}
const sites=landmarkSites.filter(s=>s.detailM);
assert.deepEqual(Object.keys(surveyed).sort(),sites.map(s=>s.id).sort());
if(manifest)for(const site of sites)audit(site);
else console.log('SKIP no local landmark OSM archive');
