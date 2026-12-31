// Optional read-only OpenFreeMap / OpenMapTiles audit. The local archive
// (© OpenStreetMap contributors, ODbL 1.0) is not part of this fixture.
import assert from 'node:assert/strict';
import { closeSync,existsSync,openSync,readFileSync,readSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { fromHalfFloat } from 'three/src/extras/DataUtils.js';
import { footprints } from '../src/maps/world/city-footprints.js';
import { cityZones } from '../src/maps/world/city-zones.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { vertexBudget } from '../src/maps/world/city-profile.js';
import { cells,named } from '../src/maps/world/city-styles.js';

const root='.cache/simge51/';
const index=existsSync(root+'map.json')&&JSON.parse(readFileSync(root+'map.json','utf8'));
function tile(key) {
  if(!index||!Object.hasOwn(index,key))return;
  const [id,start,size]=index[key];
  assert.match(id,/^[a-f0-9]{24}$/);
  assert.ok(Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(size)&&size>0&&start+size<=24*1024*1024);
  const bytes=Buffer.alloc(size),fd=openSync(root+'map/'+id+'.bin','r');
  try { assert.equal(readSync(fd,bytes,0,size,start),size); }
  finally { closeSync(fd); }
  return gunzipSync(bytes,{maxOutputLength:24*1024*1024});
}

// Measure the vertical surface in the original rings and in the actual
// transferred buffers. The skirt is part of the wall, even on slopes.
function check(mesh,b,rank,scale,key) {
  const {anchors,pos,normal,layer,uv}=mesh;
  const start=anchors[3*rank-1]||0,end=anchors[3*rank+2];
  assert.equal(anchors[3*rank],Math.fround(b.cx),key);
  assert.equal(anchors[3*rank+1],Math.fround(b.cz),key);
  const bottom=b.base||-Math.min(14,3+Math.sqrt(b.area)*.21);
  let perimeter=0,area=0,low=Infinity,high=-Infinity;
  for(const ring of b.rings)for(let j=1;j<ring.length;j++) {
    const a=ring[j-1],p=ring[j];
    perimeter+=scale*Math.hypot(p.x-a.x,p.y-a.y);
  }
  for(let i=start;i<start+b.corners;i++) {
    assert.equal(pos[3*i+1],Math.fround(b.height),key);
    assert.equal(normal[3*i+1],127,key);
  }
  for(let i=start+b.corners;i<end;i+=4) {
    const j=i*3,y=pos[j+1],Y=pos[j+7],w=Math.hypot(pos[j]-pos[j+3],pos[j+2]-pos[j+5]);
    const u=fromHalfFloat(uv[2*i]),U=fromHalfFloat(uv[2*i+2]);
    const v=fromHalfFloat(uv[2*i+1]),V=fromHalfFloat(uv[2*i+5]);
    // A restored return may only occupy the open gap below an upper
    // plate. Check these extra faces separately from the original wall
    // area and keep the same absolute height assertions on every wall.
    if(b.base>=35&&Y<=b.base&&y<=b.base&&layer[2*i]===named.blank_stucco.index) {
      assert.ok(y>=b.base-28&&Y===Math.fround(b.base)&&w>0,key);
      assert.ok(y<Y||normal[j+1]===-127,key);
      assert.ok(Number.isFinite(u+U+v+V),key);
      assert.equal(layer[2*i+1],b.key>>>24,key);
      continue;
    }
    assert.ok(Y>y&&w>0&&U>u&&V>v&&Number.isFinite(u+U+v+V),key);
    // The eight layers behind the shared ones hold the set of the country.
    assert.ok(layer[2*i]<cells.length+8,key);
    assert.equal(layer[2*i+1],b.key>>>24,key);
    low=Math.min(low,y);high=Math.max(high,Y);
    area+=w*(Y-y);
  }
  assert.equal(low,Math.fround(bottom),key);
  assert.equal(high,Math.fround(b.height),key);
  const expected=perimeter*(b.height-bottom);
  // Each endpoint is rounded to float32 metres about its own tile centre.
  assert.ok(Math.abs(expected-area)<=.0002*b.corners*(b.height-bottom)+.001,key);
}

const sites=[
  [2809,6542],[2810,6542],                     // Downtown LA
  [4824,6157],[4824,6158],[4825,6157],[4823,6160],         // Midtown and lower Manhattan
  [14549,6451],[14552,6452],[12918,8133],      // Tokyo and Singapore
  [8436,6002],[9687,6207],[9427,6295],         // Marseille, Ankara and Izmir
];
let tiles=0,checked=0;
for(const [x,y] of sites) {
  const key='osm/'+x+'-'+y,bytes=tile(key);
  if(!bytes)continue;
  const {layers}=new VectorTile(new PbfReader(bytes));
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384,extent=layers.building.extent;
  const zones=cityZones(layers,span),plans=footprints(layers.building,span,x,y,zones);
  const mesh=makeCityMesh(plans,zones,{x,y,lat,size:768,cityProfile:'high'},span,extent);
  assert.ok(mesh.pos.length/3<=vertexBudget(false,'high'),key);
  assert.equal(mesh.ends.at(-1),mesh.faces.length,key);
  for(let i=0;i<plans.length;i++)if(plans[i].height>=38) {
    check(mesh,plans[i],i,span/extent,key+' rank '+i);
    checked++;
  }
  tiles++;
}
if(tiles) {
  assert.ok(checked>0);
  console.log('PASS World facade survey elevations, ranks, UVs and surface area',tiles,'tiles',checked,'parts');
} else console.log('SKIP no local World facade survey tiles');
