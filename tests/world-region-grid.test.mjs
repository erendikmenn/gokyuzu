import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { regionCatalog, edgeDistance } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { isPavedSurface } from '../src/maps/world-airports/runways.js';
import {precise} from '../src/maps/world/catalog.js';
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const reg=regionCatalog({loadJSON:json});
const a={lon:28.75,lat:41.27},b={lon:-122.37,lat:37.61};
let n=0;
for(const id of ['sf','ist','tr']){
  const p=await reg.read(id);
  assert.equal(await reg.read(id),p);
  for(const apt of p.runways.airports){
    if(id==='tr'&&['LTFM','LTFJ','LTBA'].includes(apt.icao))continue;
    const center=p.grid.point(apt.center.x,apt.center.z);
    const record={...center,id:apt.icao,runways:[]};
    const aligned=await reg.align(record);
    if(!apt.runways.length)continue;
    assert.equal(aligned.regional,id,apt.icao);
    assert.equal(aligned.runways.length,apt.runways.length,apt.icao);
    for(const [i,r] of aligned.runways.entries()){
      assert.ok(precise(record,r),apt.icao+' '+r.aIdent);
      for(const [j,end] of [r.a,r.b].entries()){
        const e=apt.runways[i].ends[j];
        const q=p.grid.position(end);
        assert.ok(Math.hypot(q.x-e.x,q.z-e.z)<.001);
        assert.equal(end.elevationM,e.elevation??apt.runways[i].elevation??apt.elevation);
        for(const u of [routeProjection(a,b),routeProjection(b,a)]){
          const [x,y]=u.fwd(end.lon,end.lat);
          const t=p.grid.transform(u,x,-y);
          assert.ok(Math.hypot(t.u-e.x,t.v-e.z)<.002);
          assert.ok(t.a*t.d-t.b*t.c>0);
        }
        n++;
      }
    }
  }
}
// LCEN 11L/29R has concrete in the global directory but the airport
// survey reports composite pavement. Both lead to a usable runway.
const ercan=await reg.align({id:'LCEN',icao:'LCEN',lon:33.507352,lat:35.153064,
  runways:[{aIdent:'11L',bIdent:'29R',surface:'CONCRETE'}]});
assert.equal(ercan.runways[0].surface,'PEM');
assert.ok(ercan.runways.every(r=>isPavedSurface(r.surface)));
assert.equal(ercan.runways[1].surface,'concrete');
assert.ok(!isPavedSurface('composite'), 'no new free-text surface exception');
assert.ok(edgeDistance(a,[28.62,40.82,29.40,41.37])<0);
assert.ok(edgeDistance(b,[28.62,40.82,29.40,41.37])>100000);
assert.equal((await reg.align({...a,id:'KJFK',runways:[]})).regional,undefined);
console.log('PASS',n,'native thresholds, local and intercontinental coordinates');
