// node tests/world-taxi-replay.mjs COMPACT/map.json COMPACT/local-files.json [--native=DIR] [ICAO ...]
// Rebuild each immutable taxi page from its source vectors. Compare the
// database bytes too, even where compression metadata differs by platform.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import {surveyFiles} from '../tools/qa/world-survey-files.mjs';
import {taxiChart} from '../tools/geo/world/taxi-geometry.mjs';
import {airportGeometry} from '../src/maps/world/airport-geometry.js';
import {gatePositions} from '../data/world/airfield-gates.js';

const [path,manifest,...args]=process.argv.slice(2);
const dir=args.find(v=>v.startsWith('--native='))?.slice(9);
const codes=args.filter(v=>!v.startsWith('--native='));
// The native IST and SF packages own their own meshes. Their centre-line
// source vectors are deliberately absent from the drawable world index.
// Read only the offline OSM extract, never a derived taxi page.
const native=new Map();
if (dir) {
  const files=new Map();
  for(const [key,[hash,start,size]] of Object.entries(JSON.parse(readFileSync(join(dir,'pages.json'))))) {
    assert.match(key,/^osm\/\d+-\d+$/);
    assert.match(hash,/^[a-f0-9]{24}$/);
    if(!files.has(hash)) {
      const bytes=readFileSync(join(dir,hash+'.bin'));
      assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,24),hash);
      files.set(hash,bytes);
    }
    const bytes=files.get(hash);
    assert.ok(Number.isSafeInteger(start)&&Number.isSafeInteger(size)&&start>=0&&size>0&&start+size<=bytes.length);
    native.set(key,bytes.subarray(start,start+size));
  }
}
const {index,surveys,read}=await surveyFiles([path,manifest]);
const ids=codes.length ? codes : Object.keys(index).filter(k=>k.startsWith('taxi/')).map(k=>k.slice(5));
assert.ok(ids.length,'No taxi pages selected');
function planAt(x,y,regional) {
  const k='osm/'+x+'-'+y, slot=index[k]??surveys?.range(k);
  const bytes=slot?read(slot):regional?native.get(k):null;
  if (!bytes) return null;
  return airportGeometry(gunzipSync(bytes,{maxOutputLength:6_000_000}),{x,y,size:1024});
}
const summary={matched:0,compressed:0,failed:[]};
for (const id of ids) {
  try {
    assert.ok(Object.hasOwn(gatePositions,id),'stand is not in this revision');
    const regional=['LTFJ','LTBA','KOAK'].includes(id);
    const [,,lon,lat]=gatePositions[id], raw=taxiChart(id,lon,lat,(x,y)=>planAt(x,y,regional));
    assert.ok(raw,'missing source lines');
    const bytes=Buffer.from(JSON.stringify(raw)), original=read(index['taxi/'+id]);
    const decoded=gunzipSync(original,{maxOutputLength:1_048_576});
    assert.ok(bytes.equals(decoded),decoded.length+' bytes vs '+bytes.length+' rebuilt');
    summary.matched++;
    if(gzipSync(bytes,{level:9}).equals(original))summary.compressed++;
  } catch(e) {summary.failed.push({id,reason:e.message});}
}
console.log(JSON.stringify(summary));
assert.equal(summary.failed.length,0,'one or more taxi pages do not match their source');
