// Only an explicit AIP taxi designation and a set of surveyed junctions
// permit ground traffic on the second strip. It never becomes a flight option.
import assert from 'node:assert/strict';
import { parallelTaxi } from '../src/maps/world/regional-taxi.js';

const strip=(a,b)=>({width:45,ends:[{ident:a,x:0,z:0},{ident:b,x:0,z:3500}]});
const active=strip('03R','21L'), spare=strip('03L','21R');
const data={airports:[{icao:'LTDB',runways:[active,spare]}]};
const field={icao:'LTDB',runways:[active]};
const grid={point:(x,z)=>({lon:x,lat:z})},utm={fwd:(x,z)=>[x,-z]};
const link=parallelTaxi('LTDB',data,grid,utm);
const paths=[
  [{x:200,z:100},{x:-2.28,z:100}],
  [{x:300,z:600},{x:4.03,z:600}],
  [{x:200,z:1000},{x:5.4,z:1000}],
  [{x:200,z:1200},{x:-240,z:1200}],
  [{x:0,z:3100},{x:-240,z:3100}],
];
assert.equal(parallelTaxi('XXXX',data,grid,utm),undefined);
assert.equal(link(paths,{...field,runways:[active,spare]}),paths);
assert.equal(link(paths,{...field,runways:[spare]}),paths);
assert.equal(link(paths,{...field,icao:'LTBJ'}),paths);
assert.equal(link(paths),paths,'local stand clearance is not a taxi chart');
const first=paths.slice(0,2);
assert.equal(link(first,field),first,'no long corridor without confirmed joins');
const result=link(paths,field);
assert.equal(paths.length,5);
assert.equal(result.length,6);
assert.deepEqual([...result.at(-1)],[paths[0][1],paths[1][1],paths[4][0]]);
assert.equal(field.runways.length,1);
console.log('PASS civilian taxi-only parallel, active strip guard and genuine junctions');
