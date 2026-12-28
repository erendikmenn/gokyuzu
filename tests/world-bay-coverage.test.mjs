import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bayFrame,mid,bayDistance,fieldMargin} from '../src/maps/world/sf-survey.js';
import {regionalGrid} from '../src/maps/world/region-grid.js';
const data=async path=>JSON.parse(await readFile(path,'utf8'));
const frame=await data('data/sf/region.json');
assert.deepEqual(frame.originUTM,bayFrame.originUTM);
assert.equal(frame.crs,bayFrame.crs);
assert.deepEqual((await data('assets/sf/terrain/index.json')).mid,mid);
const grid=regionalGrid(frame);
for(let z=0;z<=22000;z+=100){
  const p=grid.point(20000,z);
  assert.ok(bayDistance(p)<0);
}
const field={x:50,z:50,elevation:150,radius:1400};
assert.ok(fieldMargin({...field,y:155},[field])>10000);
assert.ok(fieldMargin({...field,y:1000},[field])<-2500);
assert.equal(fieldMargin({...field,y:150},[{...field,regional:'sf'}]),-Infinity);
assert.equal(bayDistance({lat:41,lon:29}),Infinity);
console.log('PASS Bay Area departure and circuit imagery and low-altitude fallback by non-regional strips');
