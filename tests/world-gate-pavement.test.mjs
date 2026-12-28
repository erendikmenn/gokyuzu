import assert from 'node:assert/strict';
import { Group } from 'three';
import { gatePositions } from '../data/world/airfield-gates.js';
import { airfieldPlans } from '../data/world/airfield-plans.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { localFrame } from '../src/maps/world/geo.js';
import { worldApron } from '../src/ground/world-apron.js';
import { pavement } from '../src/ground/guidance.js';
import { atStand } from '../src/ground/stands.js';
import spec from '../src/aircraft/a350/spec.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
}) }) };
function field(icao, lon, lat, regional) {
  const frame=localFrame({lon,lat}), x=9000000, z=-4100000;
  const utm={ fwd(lon,lat) {
    const p=frame.toLocal({lon,lat});
    return [x+p.x,-z-p.z];
  }};
  const group=new Group();
  const airport={ icao,runways:[{width:45,ends:[
    {x:x-600,z:z-1400,ident:'18'},{x:x-600,z:z+1400,ident:'36'},
  ]}] };
  const site=gameAirfield(group,{id:icao,regional},[airport],utm);
  return {site,apt:worldApron(site,airport,group,spec),utm};
}

const [, ,lon,lat]=gatePositions.KJFK;
const mapped=field('KJFK',lon,lat);
const paths=mapped.apt.taxiPaths();
assert.equal(paths.filter(p=>!p.apronExit).length,airfieldPlans.KJFK.taxi.length);
assert.equal(paths.filter(p=>p.apronExit).length,1);
assert.ok(paths.every(line=>line.every(p=>Math.hypot(p.x-9000000,p.z+4100000)<8000)));
assert.equal(paths,mapped.site.taxiPaths());

const {site,apt}=field('ZZZZ',.0109863,-.0109863);
const gate=site.gate, axis={...gate,h:gate.headingDeg};
const fallback=apt.taxiPaths();
assert.equal(fallback.length,2);
for (const path of fallback) {
  const p=atStand(axis,-73);
  assert.ok(Math.hypot(p.x-path[0].x,p.z-path[0].z)<1e-6);
}
assert.equal(apt.ground.children,apt.ground.children);
const tile={slot:4,key:'example',x:8192,y:8192};
const plan={tile:[tile.x,tile.y],taxi:[[2300,2000,2170,1890]],apron:[]};
site.install(tile,plan);
assert.equal(apt.taxiPaths().length,1);
assert.notEqual(apt.taxiPaths(),fallback);
// A diagonal cell can be in the field perimeter but outside the gate's
// manoeuvring area. Keep its taxi paint without scanning its apron.
const remote={slot:6,key:'distant',x:8191,y:8191};
site.install(remote,{...plan,tile:[8191,8191],taxi:[[3980,3980,4040,4020]]});
assert.equal(apt.taxiPaths().length,2);
assert.ok(apt.ground.children.length>0);
assert.equal(apt.ground.children,apt.ground.children);
site.install(remote,null);
site.install({...tile,slot:5},plan);
assert.equal(apt.taxiPaths().length,2);
site.install(tile,null);
assert.equal(apt.taxiPaths().length,1);
site.install({...tile,slot:5},null);
assert.deepEqual(apt.taxiPaths(),fallback);
site.dispose();
assert.deepEqual(apt.taxiPaths(),[]);

const native=field('KJFK',lon,lat,'mock').apt;
const {x,z}=native.gate;
const sample=(dx,dz)=>({x:x+dx,z:z+dz});
const crossing=[sample(-600,85),sample(600,85)];
const distant=[sample(-100,245),sample(100,245)];
const apron=()=>pavement(native,native.gate,300);
assert.equal(apron()(sample(100,85)),false);
native.gate.regionalTaxi=()=>[crossing,distant,[crossing[0],crossing[0]]];
assert.equal(native.ground.children.filter(m=>m.name==='apt-taxiway').length,1);
const loaded=apron();
assert.equal(loaded(sample(100,97.9)),true);
assert.equal(loaded(sample(100,98.1)),false);
assert.equal(loaded(sample(240,85)),false);
native.gate.regionalTaxi=()=>[];
assert.equal(apron()(sample(100,85)),false);
console.log('PASS permanent, streamed, rotated and late native taxi paths with 26 m local pavement');
