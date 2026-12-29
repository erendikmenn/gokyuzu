// node tests/world-taxi-replay.mjs COMPACT/map.json COMPACT/local-files.json [ICAO ...]
// Rebuild each immutable taxi page from its source vectors. Compare the
// database bytes too, even where compression metadata differs by platform.
import assert from 'node:assert/strict';
import {gunzipSync,gzipSync} from 'node:zlib';
import {surveyFiles} from '../tools/qa/world-survey-files.mjs';
import {taxiChart} from '../tools/geo/world/taxi-geometry.mjs';
import {airportGeometry} from '../src/maps/world/airport-geometry.js';
import {gatePositions} from '../data/world/airfield-gates.js';

const [path,manifest,...codes]=process.argv.slice(2);
const {index,surveys,read}=await surveyFiles([path,manifest]);
const ids=codes.length ? codes : Object.keys(index).filter(k=>k.startsWith('taxi/')).map(k=>k.slice(5));
assert.ok(ids.length,'No taxi pages selected');
function planAt(x,y) {
  const k='osm/'+x+'-'+y, slot=index[k]??surveys?.range(k);
  if (!slot) return null;
  return airportGeometry(gunzipSync(read(slot),{maxOutputLength:6_000_000}),{x,y,size:1024});
}
const summary={matched:0,compressed:0,failed:[]};
for (const id of ids) {
  try {
    assert.ok(Object.hasOwn(gatePositions,id),'stand is not in this revision');
    const [,,lon,lat]=gatePositions[id], raw=taxiChart(id,lon,lat,planAt);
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
