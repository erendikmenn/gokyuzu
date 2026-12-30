import assert from 'node:assert/strict';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { BAG, BAGS, gateLoad, transferSeconds } from '../src/ground/gate-load.js';
import { baggageRun, slots } from '../src/ground/baggage-transfer.js';
import { atStand } from '../src/ground/stands.js';
import { turnaround } from '../src/ground/turnaround.js';

const world={getGroundHeight:()=>3,isWater:()=>false,isOnRunway:()=>false,hitTest:()=>null};
// Compare elapsed time in integer milliseconds so the test also catches
// an extra simulation tick at the exact end of a service interval.
const steps=[16,240,250,70,111,10];
assert.equal(BAGS,60);
assert.equal(BAG,20);
assert.equal(new Set(slots.map(s=>[s.rear,s.d,s.shelf].join('/'))).size,60);

for(const id of ['a350','a320neo','b737']){
  const spec=(await import('../src/aircraft/'+id+'/spec.js')).default;
  const f=createFixedWingModel(spec,{failureSeed:123});
  const stop={x:0,z:0,h:0,nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
  const fuel=spec.mass.fuelTypical;
  for(let count=0;count<=60;count++) {
    // Start with a non-integral payload allowance. It must survive every
    // update, including an empty manifest and the full 1,200 kg exchange.
    const base=spec.mass.empty+7, dispatch={fuel,mass:base+20*count+fuel};
    const load=gateLoad(spec,dispatch,true),manifest={};
    assert.equal(load.count,count);
    f.reset({...atStand(stop,-stop.nose),heading:0},world,load.initial);
    load.shutDownAtGate(f);
    const trip=turnaround(f,stop,{load,manifest,unlimited:true});
    const until=phase=>{
      for(let n=0;n<200 && trip.phase!==phase;n++)f.step(.1,trip.control({},.1),world);
      assert.equal(trip.phase,phase);
    };
    trip.act('next');trip.act('next');until('connect');
    trip.act('next');until('empty');
    trip.act('next');trip.act('next');
    assert.equal(trip.phase,count?'loading':'loaded');
    let elapsed=0, moved=0;
    const end=1000*transferSeconds(count);
    for(let i=0;trip.phase==='loading';i++){
      const dt=steps[i%steps.length];
      assert.ok(elapsed<end);
      trip.control({},dt/1000);
      elapsed+=dt;
      assert.ok(elapsed<end+dt);
      assert.equal(trip.phase,elapsed>=end?'loaded':'loading');
      assert.ok(trip.bags===moved || trip.bags===moved+1);
      if(trip.bags!==moved){
        assert.ok(elapsed>4000,'no credit before a case can reach the hold');
        moved++;
      }
      if(elapsed<end)assert.equal(trip.progress,moved/count);
      assert.equal(f.mass,base+fuel+20*moved);
      assert.equal(manifest.offloaded,count-moved);
    }
    assert.equal(trip.phase,'loaded');
    assert.equal(moved,count);
    assert.equal(f.mass,dispatch.mass);
    assert.ok(elapsed>=end);

    // Every possible partial return has the same slots and a fresh trip
    // only for the remaining cases. The end must park the final fork too.
    for(let first=0;first<count;first++){
      const run=baggageRun(id,count,first);
      assert.equal(run.duration,transferSeconds(count-first));
      assert.equal(run.seek(false,0),count-first);
      assert.ok(run.age(first)===0 && (!first || run.age(first-1)===Infinity));
      assert.equal(run.seek(false,1),0);
      for(let i=first;i<count;i++)
        assert.ok(run.age(i)>=run.line.junction+slots[i].arrive+slots[i].stow-1e-10);
      assert.equal(run.seek(true,1),count-first);
    }
  }
  f.dispose?.();
  console.log('PASS',id,'0–60 manifests, actual mass and 1830 partial unload schedules');
}
