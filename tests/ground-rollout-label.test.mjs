// In the Windows KSFO → KLAX flight, the result opened before the last
// decimetres of rollout. Hold the dialog through an actual moving landing.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { groundGame, models } from './ground-game.mjs';

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
if(!existsSync(new URL('manifest.json',baseURL))){
  console.log('SKIP optional offline airport catalogue');
} else {
  const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
  for(const make of models){
    const g=groundGame('KLAX',{record:await db.get('KLAX'),make});
    const {world,f,ends,state,lever,ops,step,document}=g;
    const {createLandingCard}=await import('../src/ui/landing.js');
    let allocations=0;
    const card=state.landing=createLandingCard({getWorld:()=>world,
      gateLabel:id=>{allocations++;return ops.label(id,true);}});
    card.attach(f,{id:f.spec.id,spec:f.spec});
    const r=ends.find(e=>e.ident==='7R');
    f.reset({x:r.x-r.dx*1800,z:r.z-r.dz*1800,heading:r.course,
      altitude:r.elevation+2100*r.gsTan},world,{approach:true});
    f.command('autopilot');
    lever.throttle=f.throttle;
    let button,first;
    for(let i=0;i<7000;i++){
      if(f.onGround){lever.throttle=0;lever.brake=.8;}
      step(1/45);card.update(1/45,f);
      if(!card.ending)continue;
      if(!button) {
        button=document.activeElement; first=button.textContent;
        assert.ok(f.groundSpeed>.4,'panel must open while still rolling');
      }
      assert.equal(document.activeElement,button);
      if(f.groundSpeed<.03)break;
    }
    assert.ok(button && f.groundSpeed<.03);
    assert.equal(allocations,1);
    const last=button.textContent;
    assert.notEqual(first,last,'distance stayed frozen');
    assert.equal(last,'Kapıya ilerle · '+ops.label('KLAX'));
    const before={...f.position};
    button.click();
    assert.equal(ops.active.stop.ref,'156');
    assert.ok(last.endsWith(' · '+Math.round(ops.active.guide.distance).toLocaleString('tr-TR')+' m'));
    assert.ok(Math.hypot(before.x-f.position.x,before.z-f.position.z)<.01);
    console.log('PASS 07R',first,'→',last,'→',ops.active.guide.distance.toFixed(2));
    g.dispose();
  }
}
