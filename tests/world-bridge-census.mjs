// Optional full offline census. Run with node tests/world-bridge-census.mjs.
// Counts clipped physical corridors, not OSM features or unique bridges.
// The standard suite exercises smaller deterministic examples.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { addresses, archiveTile, available } from './world-bridge-archive.mjs';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { bridgeLimits, SPAN, STATION } from '../src/maps/world/bridge-format.js';

if(!available) {
  console.log('SKIP World bridge archive unavailable');
  process.exit(0);
}

const runs=[];
for(const cityProfile of ['software','low','medium','high'])for(const night of [false,true]) {
  runs.push({cityProfile,night,count:0,water:0,sections:0,partial:0,largest:0,slow:[],peak:0});
}
let pages=0,populated=0,corridors=0,water=0;

function validate(g,limit) {
  assert.ok(g.index instanceof Uint16Array && g.position.length<=3*limit.vertices);
  assert.equal(g.position.length,g.color.length);
  assert.ok(g.position.every(Number.isFinite)&&g.spans.every(Number.isFinite)&&g.stations.every(Number.isFinite));
  assert.equal(g.seams.length*SPAN,g.spans.length*2);
  for(const records of [g.forks,g.docks])if(records) {
    assert.equal(records.length%5,0);
    assert.ok(records.every(Number.isFinite));
    for(let j=0;j<records.length;j+=5) {
      const id=records[j];
      assert.ok(Number.isInteger(id) && id>=0);
      assert.ok(records===g.forks?g.seams[id]>0:id*STATION<g.stations.length);
    }
  }
  let station=0,index=0,vertex=0,sections=0;
  for(let i=0;i<g.spans.length;i+=SPAN) {
    const a=g.spans[i+8]*STATION,b=g.spans[i+9]*STATION;
    assert.equal(a,station);
    assert.ok(b>a && b<=g.stations.length);
    assert.equal(g.spans[i+4],index);
    for(let j=5;j<=7;j++) {
      const last=g.spans[i+j];
      assert.ok(last>=index && last<=g.index.length && last%3===0);
      while(index<last) {
        const v=g.index[index++];
        if(v<vertex||v>=g.stations[b-1])assert.fail('Index escapes its span');
      }
    }
    for(let j=a;j<b;j+=STATION) {
      const end=g.stations[j+4];
      assert.ok(end>vertex && end*3<=g.position.length);
      if(j>a) {
        // A nominally valid index can still make the inside of a turn
        // cross over the previous row. Check both actual Float32 faces.
        const p=g.position,u=3*(j===STATION?0:g.stations[j-STATION-1]),v=3*vertex;
        const ax=p[u+3]-p[u],az=p[u+5]-p[u+2],bx=p[v+3]-p[v],bz=p[v+5]-p[v+2];
        const x=p[v]-p[u],z=p[v+2]-p[u+2];
        if(ax*(z+bz)-az*(x+bx)>=0 || bx*z-bz*x>=0)assert.fail('Folded deck at station '+j/STATION);
        sections++;
      }
      vertex=end;
    }
    station=b;
  }
  assert.equal(index,g.index.length);
  assert.equal(station,g.stations.length);
  assert.equal(vertex*3,g.position.length);
  return sections;
}

for(const [x,y] of addresses()) {
  pages++;
  const t=archiveTile(x,y),bytes=gunzipSync(t.bytes);
  const paths=bridgePaths(bytes,t),expected=paths.length;
  if(!expected)continue;
  populated++;
  corridors+=expected;
  for(const p of paths)if(p.wet)water++;
  for(const r of runs) {
    const {night,cityProfile}=r;
    const job={...t,cityProfile,night,size:cityProfile==='low'?512:768};
    const start=performance.now();
    const g=bridgeGeometry(bytes,job);
    r.slow.push(performance.now()-start);
    const n=g?.spans.length/SPAN;
    assert.ok(n>0 && n<=expected,t.key+' '+cityProfile);
    try { r.sections+=validate(g,bridgeLimits(cityProfile,job.size===512)); }
    catch(e) { throw Error(t.key+' '+cityProfile+' night='+night,{cause:e}); }
    r.count+=n;
    for(let j=3;j<g.spans.length;j+=SPAN)if(g.spans[j]>=2)r.water++;
    r.partial+=+(n<expected);
    if(expected-n>r.largest) { r.largest=expected-n;r.tile=t.key; }
    const size=Object.values(g).reduce((sum,v)=>sum+v.byteLength,0);
    r.peak=Math.max(r.peak,size);
  }
  if(populated%5000===0)console.log('Checked',populated,'populated tiles');
}

assert.ok(populated);
console.log('PASS',pages,'local z14 tiles,',populated,'populated,',corridors,'clipped corridors,',water,'over water');
console.table(runs.map(r=>{
  const v=r.slow.sort((a,b)=>a-b);
  return {profile:r.cityProfile,night:r.night,corridors:r.count,water:r.water,sections:r.sections,partialTiles:r.partial,
    peakKiB:Math.ceil(r.peak/1024),p95ms:+v[Math.floor(v.length*.95)].toFixed(3),
    maxOmitted:r.largest,tile:r.tile||'-'};
}));
