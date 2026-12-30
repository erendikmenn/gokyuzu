// Check tow selection, wheel clearance, departure routing and the
// spoken heading together. The shorter arm bends towards the runway.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import { createGroundATC } from '../src/ground/atc.js';
import { clearTowPath } from '../src/ground/guidance.js';
import { towOptions } from '../src/ground/tow-path.js';
import { choosePushback, planTaxi } from '../src/ground/departure-path.js';
import { taxiStrips } from '../src/ground/runways.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

setupPage({host:'127.0.0.1'});
const world={isWater:()=>false,hitTest:()=>false,getGroundHeight:()=>0};
const apt={gate:{paved:()=>true},ground:{children:[]},meta:{origin:[0,0]}};
for(const arm of [110,80,40,120]) for(const spec of [a350,a320neo,b737]) for(const side of [-1,1]) for(const reversed of [true,false]) {
  const point=(x,z=95)=>({x:x*side,z});
  const stop={x:0,z:0,h:0,nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
  const strips=taxiStrips({icao:'TEST',runways:[{surface:'ASP',width:45,ends:[
    {...point(arm,710),headingTrue:180,ident:'18'},
    {...point(arm,3910),headingTrue:0,ident:'36'}]}]});
  // One branch has 300 m of straight pavement but ends there. The
  // shorter one turns 90 degrees on a surveyed vertex and reaches 18.
  // Two parallel dead ends also point towards the requested runway.
  // The third candidate has a longer run than the first opposite exit.
  const parallel=arm===120;
  const paths=parallel ? [
    [point(-100),point(60)],[point(-60,125),point(110,125)],
    [point(-60,155),point(arm,155)],[point(arm,155),point(arm,720)],
  ] : [[point(-300),point(arm)],[point(arm),point(arm,720)]];
  if(reversed)paths.reverse().forEach(line=>line.reverse());
  const options=towOptions(stop,spec,paths,{...strips[0],assigned:true});
  const config={paths,strips,spec,requested:'18'};
  const choose=(free,opts=config)=>choosePushback(options,o=>clearTowPath(apt,world,spec,o,free),opts);
  const primary=result=>Array.isArray(result)?result[0]:result;
  const route=o=>planTaxi(paths,o.exit,strips,spec,'18');
  const toward=o=>Math.sin(o.exit.h*Math.PI/180)*side>.99;
  assert.ok(!toward(options[0]) && !route(options[0]));
  const chosen=primary(choose());
  assert.ok(toward(chosen),spec.id+' must face the reachable departure, not a long dead end');
  assert.ok(chosen.run<180 && route(chosen)?.end.ident==='18');
  if(arm===40 && spec.id==='a350')assert.ok(chosen.run<spec.length);
  // Reversing the candidate order must not turn the dead end into a
  // selectable alternative on the pushback card.
  const single=choosePushback([chosen,options[0]],o=>clearTowPath(apt,world,spec,o),config);
  assert.ok(single===chosen,'do not offer the dead end after finding the runway');
  if(arm===110){
    const far=taxiStrips({icao:'TEST',runways:[{surface:'ASP',width:45,ends:[
      {...point(-300,710),headingTrue:180,ident:'18R'},
      {...point(-300,3910),headingTrue:0,ident:'36L'}]}]});
    const both=choose(null,{...config,paths:[...paths,[point(-300),point(-300,720)]],strips:[...strips,...far]});
    assert.ok(Array.isArray(both) && toward(both[0]) && !toward(both[1]),'retain a connected alternative');
  }
  if(parallel){
    assert.ok(Math.abs(chosen.exit.z-155)<.01,'pass both dead ends');
    const blocked=primary(choose(p=>p.z<150));
    assert.ok(blocked && blocked.exit.z<150 && !route(blocked),'the last lane is occupied');
    const sameSide=options.filter(toward);
    const pick=choosePushback(sameSide,o=>clearTowPath(apt,world,spec,o),config);
    assert.ok(!Array.isArray(pick) && route(pick)?.end.ident==='18','parallel lanes with the same heading');
  }
  const trip={phase:'push',icao:'TEST',stop:{ref:'6'},path:chosen};
  const atc=createGroundATC({def:spec,world:{runways:{headingOffset:()=>0}}},
    {play(){},busy:()=>false,stop(){}});
  atc.update(trip,0);
  const face=side>0?'face east':'face west';
  assert.ok(trip.atc.instruction.includes(face) && trip.atc.readback.includes(face));
  const allowed=(p)=>Math.sin(p.h*Math.PI/180)*side<.5;
  assert.ok(!toward(primary(choose(allowed))),'an occupied sweep is not a candidate');
  assert.ok(!toward(primary(choose(null,{...config,prepare:()=>null}))),'respect rejected runway holds');
  assert.ok(!toward(primary(choose(null,{...config,strips:strips.map(r=>({...r,departure:false}))}))));
  assert.equal(choose(()=>false),undefined);
}
console.log('PASS pushback, permission and readback face a reachable short branch on all three jets');
