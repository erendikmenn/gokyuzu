// Taxiing by hand leaves assisted flight off. Lined up on the runway the game
// says once how to turn it on, and never turns it on itself.
import assert from 'node:assert/strict';
import { groundGame } from './ground-game.mjs';
import airbus from '../src/aircraft/a320neo/spec.js';

function offered({turn=0,landed=false,setting=true,player=false,again=false,fast=false,seconds=12}={}) {
  const g=groundGame('KSFO',{spec:airbus,assist:true,spawn({ends}){
    const r=ends.find(r=>r.ident==='28L');
    return {x:r.px+r.dx*900,z:r.pz+r.dz*900,heading:r.course+turn*Math.PI/180};
  }});
  const {f,state,ops}=g;
  if(landed)state.landing={last:{onRunway:true}};
  state.settings={assist:setting};
  assert.ok(f.assist.on && g.request() && !f.assist.on);
  // Handing back a rolling jet is manual taxi, as in every taxi by hand.
  g.lever.throttle=.1;
  g.step(.05);
  g.press('cancel');
  assert.ok(ops.manualTaxi && !f.assist.on);
  if(again){
    g.lever.throttle=0;g.lever.brake=1;
    for(let i=0;i<30;i++)g.step(.05);
    g.lever.brake=0;
    assert.ok(g.request());
    g.lever.throttle=.1;g.step(.05);g.press('cancel');
  }
  if(fast){
    g.lever.throttle=.6;
    while(f.groundSpeed<12)g.step(.05);
    g.lever.throttle=0;g.lever.brake=.5;
    while(f.groundSpeed>6)g.step(.05);
    g.lever.brake=0;
  }
  if(player)f.setAssist(true);
  let count=0,at=Infinity;
  for(let t=0;t<seconds;t+=.05){
    g.step(.05);
    const n=g.messages.filter(m=>/Destekli uçuş kapalı\. Kalkışta/.test(m)).length;
    if(n && !count)at=t;
    count=n;
    assert.equal(f.assist.on,player,'only the player turns it on');
  }
  g.dispose();
  return {count,at};
}
const once=offered();
assert.equal(once.count,1);
assert.ok(once.at>3.5,'after the handover message');
assert.equal(offered({again:true}).count,1,'after a second service');
for(const other of [{turn:90},{landed:true},{landed:true,fast:true},{setting:false},{player:true}])
  assert.equal(offered(other).count,0,JSON.stringify(other));
console.log('PASS assisted flight is offered once, on the runway after a taxi by hand');
