import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { groundGame, land, models, distance } from './ground-game.mjs';
import { parkedColliders } from './ground-parked.mjs';
import { atStand } from '../src/ground/stands.js';

for(const [id,ident,make] of [['KSFO','28R',models[0]],['KSFO','28L',models.at(-1)],['LTFM','34L',models[0]],['LTFM','16R',models.at(-1)]]){
  if (!hasAirportMesh(id)) continue;
  const g=groundGame(id,{make});
  const {ops,f,press,permit,until,step,button,world}=g;
  if(ident==='16R'){
    const {reserved}=g.loaded, {stands}=reserved;
    assert.equal(stands.filter(s=>s.occ).length,306);
    for(const ref of ['K50','K52','K55','K57','401','F7L']){
      const assigned=stands.filter(s=>s.occ && s.ref===ref);
      assert.equal(assigned.length,1,ref+' must have one parked aircraft');
      if(ref.startsWith('K')){
        const entry=stands.find(s=>s.ref===ref && s.x<assigned[0].x-90);
        assert.ok(entry && !entry.occ,ref+' entry has to stay clear');
      }
    }
  }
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
    const hint=g.document.querySelector('article').querySelector('p').textContent;
    assert.ok(!button('autoIn') && !button('resume') && f.parkingBrake);
    assert.equal(atc.role,leg.phase==='inbound'?'Ground':'Tower');
    if(leg.phase==='vacate' && id==='KSFO'){
      for(const runway of ['01R','19R']){
        assert.ok(hint.includes(runway));
        assert.match(instruction,new RegExp('cross runway '+runway));
        assert.match(atc.readback,new RegExp('runway '+runway));
      }
    }
    if(leg.phase==='cross'){
      assert.match(instruction,new RegExp('cross runway '+leg.strip.ident));
      assert.match(atc.readback,new RegExp('runway '+leg.strip.ident));
    }
    if(leg.short){
      assert.match(hint,new RegExp(leg.short.ident+' önünde durur'));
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
  assert.ok(!button('end'));
  press('next');until('connect');
  assert.ok(button('end') && button('next'), 'finish at shutdown or call the crew');
  assert.equal(button('next').nextElementSibling,button('end'));
  assert.equal(button('skip').textContent,'Çekiciye geç');
  let exits=0;
  g.window.location.replace=path=>{assert.equal(path,g.window.location.pathname);exits++;};
  g.state.paused=true;
  press('end');
  assert.equal(exits,0);
  g.state.paused=false;
  if(id==='LTFM'){
    press('next');
    assert.ok(!button('end'),'no end action in the middle of docking');
    until('unload');press('next');until('empty');
    assert.match(g.document.body.textContent,/Park tamamlandı/);
    assert.ok(button('end').classList.contains('primary') && button('next'));
    assert.equal(button('end').nextElementSibling,button('next'),'finish comes before refuelling');
  }
  press('end');
  assert.equal(exits,1);
  assert.ok(f.parkingBrake && f.engines.every(e=>e.out) && f.resets===resets);
  assert.ok(sequence.includes('cross28L')===(ident==='28R'));
  if(ident==='16R')assert.deepEqual(sequence.filter(p=>p.startsWith('cross')),['cross34R','cross35L','cross35R']);
  console.log('PASS',id,ident,sequence.join(' → '),'→',t.stop.ref,t.guide.distance.toFixed(2),'m');
  g.dispose();
}
