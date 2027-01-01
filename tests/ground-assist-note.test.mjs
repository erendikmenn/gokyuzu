// Taxiing by hand leaves assisted flight off. Lined up on the runway the game
// says once how to turn it on, and never turns it on itself.
import assert from 'node:assert/strict';
import { groundGame } from './ground-game.mjs';
import airbus from '../src/aircraft/a320neo/spec.js';

function offered({turn=0,landed=false,setting,player=false,seconds=12}={}) {
  const g=groundGame('KSFO',{spec:airbus,assist:true,spawn({ends}){
    const r=ends.find(r=>r.ident==='28L');
    return {x:r.px+r.dx*900,z:r.pz+r.dz*900,heading:r.course+turn*Math.PI/180};
  }});
  const {f,state,ops}=g;
  if(landed)state.landing={last:{onRunway:true}};
  if(setting!==undefined)state.settings={assist:setting};
  assert.ok(f.assist.on && g.request() && !f.assist.on);
  // Handing back a rolling jet is manual taxi, as in every taxi by hand.
  g.lever.throttle=.1;
  g.step(.05);
  g.press('cancel');
  assert.ok(ops.manualTaxi && !f.assist.on);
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
for(const other of [{turn:90},{landed:true},{setting:false},{player:true}])
  assert.equal(offered(other).count,0,JSON.stringify(other));
console.log('PASS assisted flight is offered once, on the runway after a taxi by hand');
