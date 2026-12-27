import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { regionCatalog, edgeDistance } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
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
assert.ok(edgeDistance(a,[28.62,40.82,29.40,41.37])<0);
assert.ok(edgeDistance(b,[28.62,40.82,29.40,41.37])>100000);
assert.equal((await reg.align({...a,id:'KJFK',runways:[]})).regional,undefined);
console.log('PASS',n,'native thresholds, local and intercontinental coordinates');
