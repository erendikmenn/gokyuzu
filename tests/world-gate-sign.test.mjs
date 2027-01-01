import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { gatePositions } from '../data/world/airfield-gates.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { localFrame } from '../src/maps/world/geo.js';

const labels=new Map();
globalThis.document = {createElement:()=>({ getContext:()=>({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {},
  fillText(name,x,y) { labels.set(name,y); },
}) })};
const fleet=[];
for (const [type,id] of [['A350','a350'],['B737','b737'],['A320','a320neo']]) {
  const spec=(await import('../src/aircraft/'+id+'/spec.js')).default;
  fleet.push([type,spec.contacts.find(c=>c.kind==='nose').position.z]);
}
for (const [icao,regional] of [['LTFM','ist'],['KSFO','sf']]) {
  const [ref,,lon,lat]=gatePositions[icao];
  const frame=localFrame({lon,lat});
  const utm={fwd(lon,lat) {
    const p=frame.toLocal({lon,lat});
    return [p.x+9800000,4850000-p.z];
  }};
  const group=new Group();
  const airport={icao,elevation:93,runways:[{width:58,ends:[
    {x:9799000,z:-4851450},{x:9799000,z:-4848550},
  ]}]};
  labels.clear();
  const field=gameAirfield(group,{id:icao,regional},[airport],utm);
  const {gate}=field, marker=group.getObjectByName('world-gate-'+icao);
  assert.ok(labels.has(ref) && labels.has(icao) && labels.has(gate.label));
  for (const [type,z] of fleet) assert.ok(Math.abs(labels.get(type)-.51-z)<.001);
  assert.equal(marker.getObjectByName('gate-underlay'),undefined);
  const sign=marker.getObjectByName(gate.label), support=marker.getObjectByName('gate-sign-support');
  const paint=marker.getObjectByName('gate-lead-in'), pos=paint.geometry.attributes.position;
  let samples=0;
  const height=(x,z)=>{samples++;return 94+(x-gate.x)*.018-(z-gate.z)*.006;};
  field.update({x:gate.x+280,z:gate.z},height);
  assert.ok(!marker.getObjectByName('gate-locator').visible,'no arrow for a fighter, a helicopter or a departure');
  gate.inbound=true;
  field.update({x:gate.x+280,z:gate.z},height);
  assert.ok(sign.visible && support.visible && marker.getObjectByName('gate-locator').visible);
  assert.ok(sign.geometry.parameters.width<6);
  gate.inbound=false;
  field.update({x:gate.x+1460,z:gate.z},height);
  assert.ok(sign.visible && support.visible && !marker.getObjectByName('gate-locator').visible);
  gate.inbound=true;
  field.update({x:gate.x+3400,z:gate.z},height);
  assert.ok(!marker.getObjectByName('gate-locator').visible);
  field.update({x:gate.x+1460,z:gate.z},height);
  assert.ok(marker.getObjectByName('gate-locator').visible,'returning to the field');
  for (let i=0;i<pos.count;i++) {
    const v=paint.localToWorld(new Vector3().fromBufferAttribute(pos,i));
    assert.ok(Math.abs(v.y-height(v.x,v.z)-.142)<.011);
  }
  const foot=support.localToWorld(new Vector3(0,0,-42.2));
  assert.ok(Math.abs(foot.y-height(foot.x,foot.z))<.001);
  samples=0;
  for (let i=0;i<20;i++) field.update(gate,height);
  assert.equal(samples,20,'no per-frame geometry resampling at a parked aircraft');
  assert.ok(sign.visible && support.visible && !marker.getObjectByName('gate-locator').visible);
}
console.log('PASS taxi and gate signage, all fleet stop paint, draped native markings and support clearance');
