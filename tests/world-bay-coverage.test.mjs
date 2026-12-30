import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bayFrame,mid,bayDistance,fieldMargin} from '../src/maps/world/sf-survey.js';
import {regionalGrid} from '../src/maps/world/region-grid.js';
const data=async path=>JSON.parse(await readFile(path,'utf8'));
const frame=await data('data/sf/region.json');
assert.deepEqual(frame.originUTM,bayFrame.originUTM);
assert.equal(frame.crs,bayFrame.crs);
const index = 'assets/sf/terrain/index.json';
if (existsSync(index)) assert.deepEqual((await data(index)).mid, mid);
else console.log('SKIP comparison with the generated Bay terrain index');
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

// San Carlos sits beside the approach to both 28s. Its own pavement must
// stay available without compositing the global ocean over San Francisco.
const sql={x:11157,z:11802,radius:860,elevation:1.5};
const sfo=(await data('data/sf/runways.json')).airports.find(a=>a.icao==='KSFO');
for(const r of sfo.runways)for(const e of r.ends.filter(e=>e.ident.startsWith('28'))){
  const a=e.headingTrue*Math.PI/180;
  for(let m=0;m<=16000;m+=20){
    const p={x:e.x-m*Math.sin(a),z:e.z+m*Math.cos(a),y:sfo.elevation+(m+300)*Math.tan(Math.PI/60)};
    assert.ok(fieldMargin(p,[sql])<=-2500,'foreign airfield over KSFO '+e.ident+' at '+m+' m');
  }
}
let last=-2500;
for(let d=8000;d>=0;d-=20) {
  const p={...sql,x:sql.x+d,y:sql.elevation+d*.052};
  const weight=Math.max(-2500,fieldMargin(p,[sql]));
  if (d<sql.radius+500) assert.ok(weight>=10000);
  if (d>sql.radius+5000) assert.ok(weight<=-2500);
  assert.ok(weight>=last && weight-last<=65);
  last=weight;
}
console.log('PASS 28L/28R protected approaches, continuous local-to-global descent over San Carlos');
