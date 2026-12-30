import assert from 'node:assert/strict';
import { assetManifest } from '../src/world-sf/airports_buildings.js';
import { airportManifest } from '../src/world-sf/airport-manifest.js';
import { AssetLoadError } from '../src/core/assets.js';

const requests=[];
const loader={async loadJSON(url){requests.push(url);return {url};}};
const roots=['assets/tr/airports/','assets/sf/airports/','assets/ist/airports/'];
const a=await Promise.all([...roots,roots[0]].map(root=>assetManifest(loader,root)));
assert.equal(requests.length,3);
for(const [i,root] of roots.entries())assert.equal(a[i].url,root+'manifest.json');
assert.equal(a[3],a[0]);
console.log('PASS cross-region flights load independent terminal manifests and reuse only the same region');

const base=roots[0], url=base+'manifest.json';
for (const failure of [new AssetLoadError(url,404),new AssetLoadError(url,502),new DOMException('closed','AbortError')]) {
  let attempts=0;
  const region={loadJSON(path){assert.equal(path,url);if (++attempts===1) throw failure;return Promise.resolve({loaded:true});}};
  const first=airportManifest(region,base);
  const buildings=assetManifest(region,base);
  assert.equal(airportManifest(region,base),first);
  const [a,b]=await Promise.allSettled([first,buildings]);
  assert.equal(attempts,1);
  assert.equal(a.reason,failure);
  if (failure.status===404) assert.deepEqual(b.value,{});
  else assert.equal(b.reason,failure);
  assert.deepEqual(await airportManifest(region,base),{loaded:true});
  assert.equal((await assetManifest(region,base)).loaded,true);
  assert.equal(attempts,2);
}
let release;
const old={loadJSON:()=>new Promise(resolve=>{release=resolve;})};
const next={loadJSON:async()=>({id:'new'})};
const inFlight=airportManifest(old,base);
assert.equal((await assetManifest(next,base)).id,'new');
release({id:'old'});
assert.equal((await inFlight).id,'old');
assert.equal((await airportManifest(next,base)).id,'new');
console.log('PASS field selection, buildings and props share a load without retaining failures or previous contexts');
