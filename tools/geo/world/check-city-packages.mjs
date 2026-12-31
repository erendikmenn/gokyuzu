// Check the byte ranges and count only geometry the live worker can actually build.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync,openSync,readFileSync,readSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {cityGeometry} from '../../../src/maps/world/city-geometry.js';
import {airportGeometry} from '../../../src/maps/world/airport-geometry.js';
import {cells,layerName} from '../../../src/maps/world/city-styles.js';
import {vertexBudget} from '../../../src/maps/world/city-profile.js';
import {stageReader} from '../../../src/maps/world/stage-reader.js';

const [base,dir,archive] = process.argv.slice(2);
const existing = JSON.parse(readFileSync(base));
const nested = ['survey52','planet53'].filter(name=>Object.hasOwn(existing,name));
assert.ok(archive||!nested.length,nested.join(' and ')+' need the archive folder as the third argument');
// The live reader decides what the base already serves. A supplement that
// repeats a page would silently replace the survey or planet copy.
const reader = stageReader(existing,'http://archive.invalid/',async(url,{headers})=>{
  const [,lo,hi] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range).map(Number);
  const file = openSync(join(archive,'map',new URL(url).pathname.split('/').pop()),'r');
  try {
    const part = Buffer.alloc(hi-lo+1);
    assert.equal(readSync(file,part,0,part.length,lo),part.length,url);
    return new Response(part,{status:206,headers:{'Content-Range':`bytes ${lo}-${hi}/*`}});
  } finally {closeSync(file);}
});
if(nested.length)await Promise.all([reader.openSurveys(),reader.openPlanet()]);
const pages = JSON.parse(readFileSync(join(dir,'pages.json')));
const report = {pages:0,blocks:0,bytes:0,renderedCityTiles:0,triangles:0,placements:0,trees:0,
                layers:Object.fromEntries(cells.map(c=>[c.name,0])),
                mappedFieldTiles:0,taxiPaths:0,aprons:0};
const byBlob = Map.groupBy(Object.entries(pages), ([, [hash]])=>hash);
const rows = ['tile,lon,lat,triangles,placements,mapped,taxi,apron'];
for(const [hash,entries] of byBlob) {
  assert.match(hash, /^[0-9a-f]{24}$/);
  const raw = readFileSync(join(dir,hash+'.bin'));
  assert.equal(createHash('sha256').update(raw).digest('hex').slice(0,24),hash);
  assert.ok(raw.length<=6*1024**2);
  let pos = 0;
  for(const [key,[,off,n]] of entries.sort((a,b)=>a[1][1]-b[1][1])) {
    assert.match(key,/^osm\/\d+-\d+$/);
    assert.ok(!Object.hasOwn(existing,key),key);
    if(nested.length)assert.equal(await reader.bytes(key),null,key+' is already in the archive');
    assert.ok(Number.isSafeInteger(n)&&n>0&&off===pos&&off+n<=raw.length,key);
    pos += n;
    const [x,y] = key.slice(4).split('-').map(Number);
    assert.ok(x<16384 && y<16384,key);
    const lon = (x+.5)*360/16384-180;
    const lat = Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
    const job = {lat,x,y,size:768};
    const tile = gunzipSync(raw.subarray(off,off+n),{maxOutputLength:6e6});
    const city = cityGeometry(tile,job);
    const air = airportGeometry(tile,job);
    const triangles=city?.faces?city.faces.length/3:0;
    const placed=city?.ends?.length||0;
    if(city?.trees) {
      const count=new DataView(city.trees.buffer).getUint32(12,true);
      assert.equal(city.trees.length,16+12*count,key);
      report.trees+=count;
    }
    if(city?.ends) {
      const n=city.pos.length/3;
      assert.ok(n<=vertexBudget(false),key);
      assert.equal(city.anchors.length,placed*3,key);
      assert.equal(city.anchors.at(-1),n,key);
      assert.equal(city.ends.at(-1),city.faces.length,key);
      assert.ok(city.faces.every(index=>index<n),key);
      assert.ok(city.anchors.every(Number.isFinite),key);
      assert.ok(city.pos.every(Number.isFinite),key);
      assert.ok(city.uv.every(v=>(v&0x7c00)!==0x7c00),key);
      assert.equal(city.uv.length,n*2,key);
      assert.equal(city.normal.length,n*3,key);
      assert.equal(city.tint.length,n*4,key);
      for(let i=0;i<n;i++)report.layers[layerName(city.layer[2*i])]++;
      report.renderedCityTiles++;
      report.triangles+=triangles;
      report.placements+=placed;
    }
    if (air) {
      assert.ok(air.taxi.every(line=>line.every(Number.isFinite)));
      assert.ok(air.apron.every(poly=>poly.every(ring=>ring.every(Number.isFinite))));
      report.mappedFieldTiles++;
      report.taxiPaths += air.taxi.length;
      report.aprons += air.apron.length;
    }
    rows.push([key,lon.toFixed(6),lat.toFixed(6),triangles,placed,+!!air,
               air?.taxi.length??0,air?.apron.length??0].join(','));
    report.pages++;
  }
  assert.equal(pos,raw.length);
  report.blocks++;
  report.bytes += pos;
}
assert.deepEqual(readdirSync(dir).filter(f=>f.endsWith('.bin')).sort(),
  [...byBlob.keys()].map(h=>h+'.bin').sort(),'Blocks without a page. Build into a clean folder');
const merged = JSON.parse(readFileSync(join(dir,'map.json')));
for(const [key,row] of Object.entries(existing))assert.deepEqual(merged[key],row,key);
assert.ok(report.pages,'No pages to check');
assert.equal(Object.keys(merged).length,Object.keys(existing).length+report.pages);
for(const key of Object.keys(pages))assert.deepEqual(merged[key],pages[key],key);
writeFileSync(join(dir,'geometry.csv'),rows.join('\n')+'\n');
writeFileSync(join(dir,'geometry.json'),JSON.stringify(report,null,2));
console.log(report);
