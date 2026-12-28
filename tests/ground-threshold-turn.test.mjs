import assert from 'node:assert/strict';
import { planTaxi } from '../src/ground/departure-path.js';
import { planArrival } from '../src/ground/arrival-path.js';
import { thresholdTurn, clearance } from '../src/ground/taxi-graph.js';
import { taxiStrips } from '../src/ground/runways.js';
import spec from '../src/aircraft/a350/spec.js';

const ends=taxiStrips({icao:'TEST',runways:[{surface:'ASP',width:45,ends:[
  {x:0,z:0,headingTrue:0,ident:'36'}, {x:0,z:-3001,headingTrue:180,ident:'18'},
]}]});
const [dep,arr]=ends;
for (const side of [-1,1]) {
  const gate={x:280*side,z:-8}, exit={x:226*side,z:-8,h:90*side};
  const p={x:0,z:-8}, paths=[[gate,p]];
  const lane=planTaxi(paths,{...exit,h:exit.h+180},ends,spec,'36');
  assert.equal(lane?.end.ident,'36');
  assert.ok(lane.hold>90 && lane.hold<lane.length-100);
  assert.ok(lane.points.at(-1).z < -145);
  const nose={x:0,z:-1400,h:180};
  const approach={exit,points:[gate,exit],length:54};
  const inbound=planArrival(paths,nose,ends,spec,[approach]);
  assert.equal(inbound?.end.ident,'18');
  assert.ok(inbound.legs[0].phase==='vacate' && inbound.legs.at(-1).phase==='inbound');
  assert.ok(clearance(arr,exit)>arr.width/2+spec.length);
  const edge={u:-side,v:0,b:p,len:280};
  assert.ok(thresholdTurn(dep,edge,spec) && thresholdTurn(arr,edge,spec,true));
  for (const patch of [{len:36},{u:-.98*side,v:.2},{b:{x:7,z:-8}},{b:{x:0,z:-3}},{b:{x:0,z:-134}}]) {
    assert.ok(!thresholdTurn(dep,{...edge,...patch},spec));
    assert.ok(!thresholdTurn(arr,{...edge,...patch},spec,true));
  }
  for (const patch of [{width:38},{surface:'GRASS'},{length:2340}]) {
    assert.equal(planTaxi(paths,{...exit,h:exit.h+180},[{...dep,...patch}],spec,'36'),null);
  }
  assert.equal(planTaxi([[gate,{x:side*11,z:-8}]],{...exit,h:exit.h+180},ends,spec,'36'),null);
}
console.log('PASS measured threshold turns keep the axis, hold, available takeoff distance and exit authority');
