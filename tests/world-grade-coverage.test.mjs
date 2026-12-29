import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group} from 'three';
import {regionCatalog} from '../src/maps/world/region-grid.js';
import {routeProjection} from '../src/maps/world/game-route.js';
import {airportRecord} from '../src/maps/world/game-map.js';
import {gameAirfield} from '../src/maps/world/game-airfield.js';

globalThis.document={createElement:()=>({getContext:()=>({
  translate(){},scale(){},rotate(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
  stroke(){},fillRect(){},fillText(){},measureText:text=>({width:text.length*43}),
})})};
const catalog=regionCatalog({loadJSON:p=>readFile(p,'utf8').then(JSON.parse)});
const tr=await catalog.read('tr');
for(const icao of ['LTFN','LTAT']){
  const apt=tr.runways.airports.find(a=>a.icao===icao);
  const open=apt.runways.find(s=>s.ends[0].ident===(icao==='LTFN'?'04':'03R'));
  const closed=apt.runways.find(s=>s!==open);
  const fix=e=>tr.grid.point(e.x,e.z);
  const active={
    a:fix(open.ends[0]),b:fix(open.ends[1]),aIdent:open.ends[0].ident,bIdent:open.ends[1].ident,
    lengthM:open.length,widthM:open.width,surface:'CON',geometry:'precise',estimatedEnd:false,
  };
  const field={...fix(apt.center),id:icao,icao,sourceId:'fixture',country:'TR',type:'medium_airport',
    provenance:{aipOwner:{id:icao,icao,sourceId:'fixture'}},elevationM:apt.elevation,runways:[active]};
  const aligned=await catalog.align(field);
  assert.equal(aligned.regional,'tr');
  assert.equal(aligned.runways.length,1);
  assert.equal(aligned.groundProfiles.length,1);
  assert.equal(aligned.groundProfiles[0].ends[0].ident,undefined);
  assert.equal((await catalog.align({...field,type:'closed'})).groundProfiles,undefined);
  for(const origin of [{lon:-122.374821,lat:37.619806},{lon:29,lat:41}]){
    const utm=routeProjection(origin,field);
    const projected=airportRecord(aligned,utm);
    assert.deepEqual(projected.airport.runways.map(r=>r.id),[open.id]);
    const root=new Group();
    const site=gameAirfield(root,projected.field,[projected.airport],utm);
    const [a,b]=closed.ends.map(e=>{
      const p=fix(e),[x,n]=utm.fwd(p.lon,p.lat);
      return {x,z:-n};
    });
    const k=icao==='LTFN'?.26:.5;
    const h=site.grade.height(a.x+(b.x-a.x)*k,a.z+(b.z-a.z)*k);
    const reference=icao==='LTFN'?872.2291:(closed.ends[0].elevation+closed.ends[1].elevation)/2;
    assert.ok(Math.abs(h-reference)<.06,icao+' '+h+' vs '+reference);
    assert.equal(site.grade.axes.length,2);
    assert.equal(projected.field.runways.length,1);
    site.approach.show(400);
    assert.ok(root.getObjectByName(icao+' '+open.id));
    assert.equal(root.getObjectByName(icao+' '+closed.id),undefined);
    site.dispose();
  }
}
console.log('PASS local grades survive a narrower published runway list without adding a runway');
