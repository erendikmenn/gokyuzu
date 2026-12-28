// Render-only ownership. A route can carry a second strip survey and the
// reverse of the first record. Neither the menu nor its gate may move.
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
  measureText: text => ({width: text.length * 43}),
}) }) };

const x = 12800000, z = -3300000;
const a = { x, z, ident: '18L' }, b = { x, z: z + 3000, ident: '36R' };
const first = { width: 45, surface: 'ASP', ends: [a, b] };
const parallel = { ...first, ends: [{ ...a, x: x - 190, ident: '18R' }, { ...b, x: x - 190, ident: '36L' }] };
const cross = { width: 46, surface: 'CON', ends: [
  { x: x - 1400, z: z + 550, ident: '09' }, { x: x + 1460, z: z + 550, ident: '27' },
] };
const reversed = { ...first, ends: [{ ...b, x: x - 1 }, { ...a, x: x + 2 }] };
const airport = { icao: 'TEST', elevation: 124, runways: [first, reversed, parallel, cross] };
const before = structuredClone(airport);
const group = new Group();
const site = gameAirfield(group, { id: 'TEST' }, [airport]);
assert.deepEqual(group.children.map(m => m.name), ['TEST 18L/36R', 'TEST 18R/36L', 'TEST 09/27']);
assert.deepEqual(site.gate, worldGate(before));
assert.deepEqual(airport, before);
for (const [i, r] of [first, parallel, cross].entries()) {
  const plane = group.children[i].children[1];
  for (const [k, end] of r.ends.entries()) {
    const v = plane.localToWorld(new Vector3(0, 0, (.5 - k) * plane.geometry.parameters.height));
    assert.ok(Math.hypot(v.x - end.x, v.y - site.elevation, v.z - end.z) < 1e-6);
  }
}
assert.equal(gameAirfield(new Group(), { id: 'MISSING' }, [airport]), null);
assert.equal(gameAirfield(new Group(), { id: 'TEST' }, [{ ...airport, runways: [{ ...first, ends: [a, a] }] }]), null);
console.log('PASS one runway per alignment, parallel and crossing thresholds, immutable gate and flight records');

// A crossing has a single wearing course. Test the rendered triangles,
// including an off-centre point that cannot be on either diagonal.
const lanes = group.children.map(g => g.children[1]);
group.updateMatrixWorld();
const probe = new Raycaster(new Vector3(x + 3, 200, z + 551), new Vector3(0, -1, 0));
assert.equal(probe.intersectObjects(lanes, false).length, 1, 'one surface at the crossing');
const markings = group.getObjectByName('runway-markings');
assert.ok(markings, 'vector threshold and touchdown paint');
assert.ok(markings.receiveShadow && markings.material.polygonOffset);
// Markings use the same local station axis as the aircraft and lights.
const ink = (right, station) => {
  probe.ray.origin.set(x - right, 200, z + station);
  return probe.intersectObject(markings, false).length > 0;
};
assert.ok(ink(2.5,20) && ink(-2.5,20) && !ink(0,20), 'paired threshold stripes with a central gap');
assert.ok(ink(12,320) && !ink(9,320), 'aiming point blocks');
assert.ok(ink(2.5,2980) && !ink(0,2980), 'reciprocal threshold');
assert.ok(ink(21.9,1400) && !ink(21,1400), 'edge stripe');
let dashes = 0, prev = false;
for (let station = 150; station < 2850; station += 5) {
  const painted = ink(.05,station);
  if (painted && !prev) dashes++;
  prev = painted;
}
assert.ok(dashes >= 44 && dashes <= 46);
for (const lane of lanes) {
  assert.equal(lane.material.roughnessMap, lanes[0].material.roughnessMap);
  assert.equal(lane.material.map, null, 'paint does not need a per-strip texture');
  const skirt=lane.parent.children[0];
  assert.ok(!skirt.material.map && skirt.material.roughnessMap===lane.material.roughnessMap,
    'no separate canvas for the verge');
  assert.equal(skirt.material.depthWrite,false);
}
site.dispose();
const surface = new Group();
const grass = { ...first, width:30, surface: 'GRASS', ends: [a, { ...b, z: z + 443 }] };
const soft = gameAirfield(surface, {id:'TEST'}, [{ ...airport, runways: [grass] }]);
assert.equal(surface.getObjectByName('runway-markings'), undefined);
assert.equal(surface.getObjectByName('TEST 18L/36R').children[1].material.map, null);
assert.ok(!surface.children[0].children.some(m => m.geometry?.getAttribute('fixture')));
const edge=surface.children[0].children[0];
assert.ok(edge.geometry.parameters.width>=54 && edge.geometry.parameters.height>=443+50,
  'hide the 42 m base map stroke around a narrow turf runway');
assert.ok(!edge.material.map && edge.material.roughnessMap);
soft.dispose();
console.log('PASS runway crossing priority and no paved markings or approach array on turf');

for (const surface of ['UNPAVED','GRAS','TURF.','GRADED EARTH','ERBA','GRV','CORAL','SAN','CLA',
  'LAT','GRVL-P','CRUSHED ROCK','HARD SAND','CALICHE','TREATED DIRT','BLUE ICE']) {
  const group=new Group(),r={...first,surface};
  assert.ok(stripFrame(r).soft,surface+' natural surface');
  const site=gameAirfield(group,{id:'TEST'},[{...airport,runways:[r]}],null,1);
  assert.equal(group.getObjectByName('runway-markings'),undefined,surface+' no asphalt paint');
  assert.equal(group.getObjectByName('apt-lights-TEST'),undefined,surface+' no inferred runway fixtures');
  const material=group.children[0].children[1].material;
  assert.equal(material.name,'world-strip-soft');
  if (surface==='BLUE ICE') assert.ok(material.color.b>material.color.r);
  site.dispose();
}
for (const surface of [null,'UNK','PAVED','CONC-TURF-G','PER','BIT','ASPH-GRVL']) {
  assert.equal(stripFrame({...first,surface}).soft,false,'retain original pavement fallback for '+surface);
}
console.log('PASS natural surface names, abbreviated soil types and sealed or unknown fallback');

// Different common names and reported lengths for the same hard surface.
// A genuinely parallel strip or a neighbouring turf lane stays independent.
function axis(ident,reverse,offset,drift,station=0,extra=0,width=30,surface='ASP') {
  return {width,surface,ends:[{x:offset,z:station,ident},{x:drift,z:1400+extra,ident:reverse}]};
}
const samples=[
  [[axis('11C','29C',0,0,0,0,45),axis('11','29',13,12,13,0,45)],1],
  [[axis('10','28',0,0),axis('09','27',10.5,-10.7,0,0,27)],1],
  [[axis('09','27',0,0,0,0,20),axis('09C','27C',-2.8,0,-193,0,20,'PAVED')],1],
  [[axis('18L','36R',0,0),axis('18R','36L',12,12)],2],
  [[axis('12R','30L',0,-10,0,0,40,'GRS'),axis('12L','30R',0,0,3,0,8)],2],
  [[axis('18','36',0,0),axis('17','35',12,-32)],2],
];
for (const [runways,n] of samples) {
  const target=new Group(), airport={icao:'PAIR',runways};
  const site=gameAirfield(target,{id:'PAIR'},[airport]);
  assert.equal(target.children.length,n,runways.map(r=>r.ends[0].ident).join(','));
  assert.deepEqual(site.gate,worldGate(airport));
  site.dispose();
}

// The catalogue explicitly marks NZHN's older parallel record for
// deletion. It has the same heading but is too far for a position match.
const obsolete=axis('07R','25L',55,55,0,0,60,'DELETE DUPLICATE');
const live=axis('07','25',0,0,0,0,30,'GRS');
for (const runways of [[obsolete,live],[live,obsolete],[obsolete]]) {
  const object=new Group(),airport={icao:'DUP',runways}, before=structuredClone(airport);
  const view=gameAirfield(object,{icao:'DUP'},[airport]);
  assert.equal(object.children.length,1,'never overlay a deleted catalogue row');
  if (runways.length>1) {
    assert.ok(object.getObjectByName('DUP 07/25'));
    assert.equal(object.getObjectByName('apt-lights-DUP'),undefined);
  }
  assert.deepEqual(airport,before);
  assert.deepEqual(view.gate,worldGate(before));
  view.dispose();
}
console.log('PASS explicit duplicate status, both input orders and single-record fallback');
console.log('PASS named variants and shifted thresholds retain distinct parallel, turf and crossing surfaces');
