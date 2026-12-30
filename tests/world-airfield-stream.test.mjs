import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { gatePositions } from '../data/world/airfield-gates.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
  measureText: text => ({width:text.length*42}),
}) }) };

const [, ,lon,lat] = gatePositions.OMDB;
const utm = freeGrid({lon,lat});
const object = new Group(), airport = {icao:'OMDB',elevation:19,runways:[{width:45,ends:[
  {x:-650,z:-1500,ident:'18'}, {x:-650,z:1500,ident:'36'},
]}]};
const site = gameAirfield(object,{id:'OMDB'},[airport],utm);
const {gate} = site, before = structuredClone(gate);
const tile = p => [(p.lon+180)*16384/360, (1-Math.asinh(Math.tan(p.lat*Math.PI/180))/Math.PI)*8192];
const [x,y] = tile({lon,lat}).map(Math.floor);
const t = {slot:0,x,y,key:x+'-'+y};
const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
const at = (side,aft) => ({x:gate.x + c*side - s*aft, z:gate.z + s*side + c*aft});
function ring(points) {
  return new Float32Array(points.flatMap(([u,v])=>{
    const p = at(u,v), [a,b] = tile(utm.inv(p.x,-p.z));
    return [(a-x)*4096,(b-y)*4096];
  }));
}
const hall = ring([[-60,-164],[40,-164],[40,-57],[-60,-57]]);
const midLat = Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
const midLon = (x+.5)*360/16384-180;
const span = 40030228.88*Math.cos(midLat*Math.PI/180)/16384;
const [east,north] = utm.fwd(midLon,midLat);
const [a,b,k,d] = surfaceFrame(utm,midLon,midLat);
const p = at(-10,-110.5), [u,v] = tile(utm.inv(p.x,-p.z));
const anchors = new Float32Array([(u-x-.5)*span,(v-y-.5)*span]);
const anchor = [east+a*anchors[0]+k*anchors[1],-north+b*anchors[0]+d*anchors[1]];
const plan = {tile:[x,y],taxi:[],apron:[],buildings:[[18,hall]],anchors};
globalThis.irtifaHasAsset=key=>key==='osm/'+t.key;
assert.equal(site.surveyReady,false);
delete globalThis.irtifaHasAsset;
assert.ok(!site.excludes(...anchor));
site.install(t,plan);
assert.equal(site.surveyReady,false,'wait for city and bridge attachment');
site.update(gate);
assert.equal(site.surveyReady,true);
const surface = object.getObjectByName('aeroways-'+t.key);
const wall = surface?.getObjectByName('terminals');
assert.ok(wall?.castShadow && surface.visible, 'terminal-only tile installs with no generic city prerequisite');
const skin = object.getObjectByName('regional-station').getObjectByName('terminals').material;
assert.equal(wall.material,skin,'one facade material per field, including the fallback');
let dropped=0;
skin.map.addEventListener('dispose',()=>dropped++);
assert.ok(site.excludes(...anchor),'do not extrude the same hall in the city');
assert.ok(!site.excludes(anchor[0]+4,anchor[1]+10),'other buildings retain their own layer');
const cab = site.cab;
assert.ok(cab?.active(),'the projected gate wall supports the existing bridge');
assert.deepEqual(gate,before);
const paths = site.taxiPaths();
site.install(t,plan);
site.install(t,{...plan,tile:[x-1,y]});
site.update(gate);
assert.equal(site.taxiPaths(),paths,'no change on replay or mismatched completion');
assert.equal(object.getObjectByName('aeroways-'+t.key),surface);
assert.equal(site.cab,cab);
let freed=0;
wall.geometry.addEventListener('dispose',()=>freed++);
const blocked = ring([[-120,-2],[120,-2],[120,15],[-120,15]]);
site.install(t,{...plan,buildings:[[12,blocked]]});
site.update(gate);
assert.equal(freed,1);
assert.equal(dropped,0,'replacing a slot does not release the shared texture');
assert.equal(site.cab,null,'an unsafe outline cannot hold a moving sleeve');
object.updateMatrixWorld();
const visible=[];
object.traverseVisible(m=>{if(m.name==='terminals') visible.push(m);});
for (const side of [-33,-15,0,15,33]) {
  const p = at(side,5);
  const ray = new Raycaster(new Vector3(p.x,100,p.z),new Vector3(0,-1,0));
  assert.equal(ray.intersectObjects(visible,false).length,0,'unobstructed wing and service corridor');
}
function underRoof(side,aft) {
  const halls=object.getObjectByName('aeroways-'+t.key)?.getObjectByName('terminals');
  object.updateMatrixWorld();
  const p=at(side,aft);
  const ray=new Raycaster(new Vector3(p.x,100,p.z),new Vector3(0,-1,0));
  return halls && ray.intersectObject(halls,false).length;
}
assert.ok(underRoof(-94,6) && underRoof(94,6),'retain both distant ends of an intersected pier');
const clash=ring([[-101,-132],[96,-132],[96,-21],[-101,-21]]);
const court=ring([[-78,-93],[-78,-71],[-49,-71],[-49,-93]]);
site.install(t,{...plan,buildings:[[18,clash,court]]});
site.update(gate);
assert.ok(!underRoof(-17,-32) && !underRoof(-68,-78),'preserve the service notch and courtyard');
assert.ok(underRoof(-17,-80) && underRoof(51,-25),'retain the rest of the roof');
assert.equal(site.cab,null,'a new cut edge is not a surveyed bridge attachment');
site.install(t,{...plan,ribbed:[0]});
site.update(gate);
assert.equal(site.cab,null,'a plain apron shell cannot turn an open stand into a contact gate');
site.install(t,null);
assert.ok(!site.excludes(...anchor));
site.dispose();
site.install(t,plan);
assert.equal(object.getObjectByName('aeroways-'+t.key),undefined);
console.log('PASS surveyed terminal ownership, bridge, stand clearance, idempotent slots and release');
