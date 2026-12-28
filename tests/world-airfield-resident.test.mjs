// Hub geometry must exist before the first city tile or service request.
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { available, directory } from './world-airfield-archive.mjs';
import { extract } from './world-airfield-pack.mjs';
import { worldAirfieldPlan } from '../src/maps/world/world-airfield-plans.js';

globalThis.document = {createElement:()=>({getContext:()=>({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
  measureText:text=>({width:text.length*43}),
})})};

// OurAirports samples allow testing startup without installing the archive.
// The full catalogue test additionally checks every generated coordinate.
function sample(id) {
  const [lon,lat,aIdent,ax,ay,bIdent,bx,by,widthM,lengthM] = {
    SBGR:[-46.469954,-23.431274,'10L',-46.482548,-23.434059,'28R',-46.449203,-23.425043,45.11,3700],
    EGLL:[-.459909,51.470748,'09L',-.489439,51.47749,'27R',-.433227,51.477681,49.987,3901],
    LFPG:[2.554117,49.00896,'08L',2.55274,48.9957,'26R',2.61018,48.998798,45.11,4215],
    KJFK:[-73.779317,40.639447,'13R',-73.816704,40.648399,'31L',-73.771599,40.627899,60.96,4423],
  }[id];
  return {id,lon,lat,runways:[{a:{lon:ax,lat:ay},b:{lon:bx,lat:by},
    aIdent,bIdent,widthM,lengthM,geometry:'precise',surface:id==='KJFK'?'PEM':'ASP'}]};
}

// Points inside the two Guarulhos piers, Heathrow satellites and CDG
// central hall / eastern concourses, in the local frame of each record.
for (const [id,bay,n,contact,probes] of [
  ['SBGR',null,315,false,[[-1320,-255],[-1030,-290],[-1764,-603]]],
  ['EGLL','417',450,true,[[-1484,-52],[-1125,-88]]],
  ['LFPG','A38',850,true,[[-897,-605],[2254,514],[2666,486]]],
  ['KJFK','B47',207,true,[]],
]) {
  if (available) assert.ok(JSON.stringify(worldAirfieldPlan(id))===JSON.stringify(await extract(id)),id+' differs from the archive');
  for (const record of available ? [sample(id),await directory.get(id)] : [sample(id)]) {
    const utm = freeGrid(record);
    const {field,airport} = airportRecord(record,utm);
    const object = new Group();
    const site = gameAirfield(object,field,[airport],utm,.9);
    const hub = object.getObjectByName('airfield-'+id);
    assert.ok(hub && !site.needsTiles && !object.getObjectByName('regional-station'),id+' has a resident survey');
    assert.deepEqual(site.gate,worldGate(airport,utm));
    assert.equal(site.gate.mapped,!!bay);
    if (bay) assert.equal(site.gate.id,bay);
    else assert.ok(object.getObjectByName('gate-underlay'),'preserve the existing open stand when no stop is known');
    const cab = site.cab, paths = site.taxiPaths();
    assert.equal(!!cab,contact);
    assert.ok(paths.length>=n);
    const hall = hub.getObjectByName('terminals');
    assert.ok(hall.geometry.index.count>500);
    object.updateMatrixWorld();
    for (const [x,z] of probes) {
      const ray = new Raycaster(new Vector3(x,site.elevation+180,z),new Vector3(0,-1,0));
      assert.equal(ray.intersectObject(hall,false).length,1,id+' single roof above '+[x,z]);
    }
    assert.ok(hub.getObjectByName('aprons').geometry.index.count>300);
    const initial = site.gate;
    for (let i=0;i<25;i++) {
      site.install({slot:i,x:0,y:0,key:'0-0'},null);
      site.update(initial);
      assert.equal(site.gate,initial);
      assert.equal(site.cab,cab);
      assert.equal(site.taxiPaths(),paths);
      assert.equal(hub.getObjectByName('terminals'),hall);
    }
    console.log('PASS',id,paths.length,'paths and stable terminal at initial stand');
    site.dispose();
  }
}
