// Exercise the game's gate, grain and SF runway lights without a renderer.
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { grainMap } from '../src/maps/world/airfield-material.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import './world-airfield-fixtures.mjs';

function strip(type, width, length, id = 'LOCAL') {
  return { field: { type, id }, ends: [{ ident:'17R', x:0, z:0 },{ ident:'35L', x:0, z:length }],
    width, length, surface:'ASP' };
}
const small = strip('small_airport',18,950);
const large = strip('large_airport',60,4127);
const samples = [small,strip('medium_airport',36,2333),large,strip('large_airport',75,8000)];
const pixels = s => grainMap(s).image.data;
assert.deepEqual(pixels(large),pixels(structuredClone(large)));
assert.notDeepEqual(pixels(large),pixels(strip('large_airport',60,4127,'OTHER')));
for (const sample of samples) {
  const { width,length,field } = sample;
  const airport = { icao:field.id, runways:[sample], center:{x:115,z:length/2}, elevation:35 };
  const plan = worldGate(airport);
  const frame = stripFrame(sample);
  assert.deepEqual(plan,worldGate(structuredClone(airport)));
  assert.equal(plan.mapped,false);
  assert.ok(plan.link.x > 0 && Math.abs(plan.link.x-width/2)<.001);
  assert.ok(plan.link.z >= 92 && plan.link.z < length-92);
  assert.ok(plan.x-width/2 > 100 && plan.x-width/2 < 150);
  for (const {x,z} of [plan,plan.entry,plan.stop]) assert.ok(!frame.contains(x,z,18));
  const group = new Group();
  const site = gameAirfield(group,field,[airport]);
  assert.deepEqual(site.gate,plan);
  assert.ok(site.taxiPaths().length > 0);
  assert.ok(group.getObjectByName('gate-lead-in'));
  assert.ok(group.getObjectByName('gate-underlay'));
  const lamps = group.getObjectByName('apt-lights-LOCAL');
  const { iPos,iCol,iDir,iPar } = lamps.geometry.attributes;
  assert.equal(lamps.geometry.instanceCount,iPos.count);
  assert.ok(iPos.count < 2400 && lamps.material.transparent && !lamps.material.depthWrite);
  const thresholds = [0,0], approach = [0,0], slope = [0,0];
  for (let i=0; i<iPos.count; i++) {
    const { x,z } = lamps.localToWorld(new Vector3().fromBufferAttribute(iPos,i));
    const side = Math.abs(frame.across(x,z)), station = frame.along(x,z);
    const end = +(station > length/2);
    const offset = end ? length-station : station;
    assert.ok(side < width/2+50 && offset >= -270.01);
    if (offset < 0) {
      assert.ok(side <= 10.51 && Math.abs(offset/30-Math.round(offset/30)) < .001);
      approach[end]++;
    }
    if (Math.abs(offset-.3)<.001 && iCol.getY(i)>.95 && iCol.getX(i)<.2) {
      assert.ok(iDir.getZ(i)*(end?1:-1)>.99 && side < width/2);
      thresholds[end]++;
    }
    if (iPar.getX(i)===2) slope[end]++;
  }
  const bar = Math.min(22,Math.floor(width/3))+1;
  assert.deepEqual(thresholds,[bar,bar]);
  assert.deepEqual(approach,[35,35]);
  assert.deepEqual(slope,sample===small?[0,0]:[4,4]);
  site.dispose();
}
console.log('PASS  deterministic grain, off-strip gates, short taxi links and SF threshold/approach light bounds');

const a = {lat:0,lon:179.999}, b = {lat:.02,lon:179.999};
for (const reverse of [false,true]) {
  const anchor = worldAnchor({ id:'COAST', lat:.01, lon:-179.995, runways:[
    { a:reverse?b:a, b:reverse?a:b, aIdent:'36', bIdent:'18', lengthM:2224, widthM:45, geometry:'precise', surface:'ASP' },
  ] });
  const [airport] = anchor.runways.airports;
  const frame = stripFrame(airport.runways[0]);
  const {x,z} = worldGate(airport,anchor.utm);
  assert.equal(Math.sign(frame.across(x,z)),reverse?-1:1);
  assert.ok(x > airport.runways[0].center.x);
}
console.log('PASS  the game stand stays on the airport side across the date line in either direction');
