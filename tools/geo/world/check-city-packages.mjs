// Check the byte ranges and count only geometry the live worker can actually build.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {cityGeometry} from '../../../src/maps/world/city-geometry.js';
import {airportGeometry} from '../../../src/maps/world/airport-geometry.js';
import {layoutCSV,parseLayout,types} from '../../../src/maps/world/building-layout.js';

const [base,dir] = process.argv.slice(2);
const existing = JSON.parse(readFileSync(base));
const pages = JSON.parse(readFileSync(join(dir,'pages.json')));
const report = {pages:0,blocks:0,bytes:0,renderedCityTiles:0,irregular:0,placements:0,
                models:Object.fromEntries(types.map(type=>[type,0])),
                mappedFieldTiles:0,taxiPaths:0,aprons:0};
const byBlob = Map.groupBy(Object.entries(pages), ([, [hash]])=>hash);
const rows = ['tile,lon,lat,irregular,placements,mapped,taxi,apron'];
for(const [hash,entries] of byBlob) {
  assert.match(hash, /^[0-9a-f]{24}$/);
  const raw = readFileSync(join(dir,hash+'.bin'));
  assert.equal(createHash('sha256').update(raw).digest('hex').slice(0,24),hash);
  assert.ok(raw.length<=6*1024**2);
  let pos = 0;
  for(const [key,[,off,n]] of entries.sort((a,b)=>a[1][1]-b[1][1])) {
    assert.match(key,/^osm\/\d+-\d+$/);
    assert.ok(!Object.hasOwn(existing,key),key);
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
    const irregular = city ? city.anchors.length/3 : 0;
    const placed = city ? city.houses.length/8 : 0;
    if (city) {
      assert.ok(irregular+placed<=2000, key);
      assert.ok(city.pos.length/3<=65535, key);
      assert.ok(city.faces.every(index=>index<city.pos.length/3), key);
      assert.ok(city.anchors.every(Number.isFinite), key);
      assert.ok(city.pos.every(Number.isFinite), key);
      const decoded = parseLayout(layoutCSV(city.houses));
      assert.deepEqual(decoded,city.houses,key);
      for(let i=0;i<decoded.length;i+=8) report.models[types[decoded[i]]]++;
      report.renderedCityTiles++;
      report.irregular += irregular;
      report.placements += placed;
    }
    if (air) {
      assert.ok(air.taxi.every(line=>line.every(Number.isFinite)));
      assert.ok(air.apron.every(poly=>poly.every(ring=>ring.every(Number.isFinite))));
      report.mappedFieldTiles++;
      report.taxiPaths += air.taxi.length;
      report.aprons += air.apron.length;
    }
    rows.push([key,lon.toFixed(6),lat.toFixed(6),irregular,placed,+!!air,
               air?.taxi.length??0,air?.apron.length??0].join(','));
    report.pages++;
  }
  assert.equal(pos,raw.length);
  report.blocks++;
  report.bytes += pos;
}
assert.equal(report.placements,Object.values(report.models).reduce((a,b)=>a+b,0));
writeFileSync(join(dir,'geometry.csv'),rows.join('\n')+'\n');
writeFileSync(join(dir,'geometry.json'),JSON.stringify(report,null,2));
console.log(report);
