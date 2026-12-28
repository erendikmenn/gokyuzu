// Simulated cockpit keys from runway exit through parking and shutdown.
import assert from 'node:assert/strict';
import { groundGame, models, land } from './ground-game.mjs';
import { keyboardPilot, parkAtSabiha } from './ground-keyboard.mjs';
import { atStand } from '../src/ground/stands.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import wide from '../src/aircraft/a350/spec.js';

function finish(g,id,ident,{total,peak,maxError}){
  const {f,ops,press,until}=g,t=ops.active,resets=f.resets;
  press('next');until('connect');
  assert.ok(f.engines.every(e=>e.out) && f.resets===resets);
  console.log('PASS',id,ident,t.stop.ref,f.spec.id,Math.round(total)+'m',(peak*1.944).toFixed(2)+'kt',
    'max offset',maxError.toFixed(2),'stop',t.guide.distance.toFixed(2),'heading error',t.guide.turn.toFixed(2));
  g.dispose();
}

function manual(make,id,ident,station,ref,spec){
  const g=groundGame(id,{make,spec,assist:true,spawn({ends}){
    const r=ends.find(e=>e.ident===ident);
    return {x:r.px+station*r.dx,z:r.pz+station*r.dz,heading:r.course};
  }});
  const {f,press,until,button}=g;
  const {t,used,drive,park}=keyboardPilot(g,id,ref);
  for(const phase of ['vacate','inbound']){
    press('planIn');until(phase);
    const {lane,leg}=t;
    assert.ok(!t.manualGuide && !t.atc.cleared);
    press('atc');until(phase,()=>button('atc-readback'));
    press('atc-readback');until(phase,()=>button('autoIn'));
    assert.ok(t.atc.cleared && f.parkingBrake);
    press('manual');
    assert.equal(t.phase,'taxi');
    assert.ok(!t.driver && !f.assist.on && !t.atc);
    assert.match(g.document.body.textContent,/Yeşil hattı/);
    assert.equal(t.manualGuide.lane,lane);
    assert.equal(t.manualGuide.leg,leg);
    drive(phase,lane,leg.goal);
  }
  for(const code of ['F8','KeyQ','KeyE','Digit2','Digit1','KeyZ','KeyB'])assert.ok(used.has(code),code);
  finish(g,id,ident,park(1));
}

function sabihaApron(make,spec){
  const g=groundGame('LTFJ',{make,spec,assist:true,spawn({gate}){
    const p=atStand({...gate.stop,h:gate.headingDeg},-193,-272);
    return {...p,heading:gate.heading+Math.PI/2};
  }});
  finish(g,'LTFJ','apron',parkAtSabiha(g));
}
async function sabihaLanding(make,spec){
  const g=groundGame('LTFJ',{make,spec,assist:true});
  await land(g,'06L');
  finish(g,'LTFJ','06L',parkAtSabiha(g,{from06L:true}));
}

for(const make of models){
  manual(make,'LTFM','36',1350,'D16',airbus);
  manual(make,'KSFO','28L',1850,'A7',boeing);
  for(const spec of [airbus,boeing,wide]){
    sabihaApron(make,spec);
    await sabihaLanding(make,spec);
  }
}
