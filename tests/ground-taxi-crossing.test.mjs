import assert from 'node:assert/strict';
import { groundGame, land, models, distance } from './ground-game.mjs';
import { parkedColliders } from './ground-parked.mjs';
import { atStand } from '../src/ground/stands.js';

for(const [id,ident,make] of [['KSFO','28R',models[0]],['KSFO','28L',models.at(-1)],['LTFM','34L',models[0]]]){
  const g=groundGame(id,{make});
  const {ops,f,press,permit,until,step,button,world}=g;
  const parkedFleet=await parkedColliders(g), hit=world.hitTest;
  world.hitTest=(...args)=>hit(...args) || parkedFleet.hitTest(...args);
  await land(g,ident);
  const t=ops.active,resets=f.resets;
  press('planIn');until('vacate');
  const {legs}=t.lane;
  assert.equal(t.lane.end.ident,ident);
  const sequence=[];
  for(const leg of legs){
    until(leg.phase);
    const {atc}=t;
    const instruction=atc.instruction;
    assert.ok(!button('autoIn') && !button('resume') && f.parkingBrake);
    assert.equal(atc.role,leg.phase==='inbound'?'Ground':'Tower');
    if(leg.phase==='vacate' && id==='KSFO'){
      for(const runway of ['01R','19R']){
        assert.match(instruction,new RegExp('cross runway '+runway));
        assert.match(atc.readback,new RegExp('runway '+runway));
      }
    }
    if(leg.phase==='cross'){
      assert.match(instruction,new RegExp('cross runway '+leg.strip.ident));
      assert.match(atc.readback,new RegExp('runway '+leg.strip.ident));
    }
    if(leg.short){
      assert.match(instruction,new RegExp('hold short of runway '+leg.short.ident));
      assert.doesNotMatch(instruction,/taxi to stand/);
    }
    const parked={...f.position};
    for(let i=0;i<45;i++)step();
    assert.ok(f.parkingBrake && distance(f.position,parked)<.15);
    permit(leg.phase,'autoIn');
    sequence.push(leg.phase+(leg.strip?.ident||''));
    for(let i=0;i<21000 && t.phase==='taxiIn';i++){
      if(leg.phase==='inbound') {
        for(const d of [-f.spec.length/2,0,f.spec.length/2]){
          const p=atStand({...f.position,h:f.heading},d);
          assert.ok(!world.isOnRunway(p.x,p.z),'Ground cannot authorize entering a runway');
        }
      }
      step();
    }
    assert.ok(!t.driver?.blocked,t.driver?.reason);
    assert.ok(f.parkingBrake && f.resets===resets);
  }
  assert.equal(t.phase,'parked');
  assert.ok(t.guide.ready && t.guide.distance<1.2);
  assert.ok(sequence.includes('cross28L')===(ident==='28R'));
  console.log('PASS',id,ident,sequence.join(' → '),'→',t.stop.ref,t.guide.distance.toFixed(2),'m');
  g.dispose();
}
