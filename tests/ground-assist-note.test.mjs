// Taxiing by hand leaves assisted flight off. Lined up on the runway the game
// says once how to turn it on, and never turns it on itself.
import assert from 'node:assert/strict';
import { groundGame } from './ground-game.mjs';
import airbus from '../src/aircraft/a320neo/spec.js';

function offered({turn=0,landed=false,setting=true,player=false,again=false,fast=false,talk=0,seconds=12}={}) {
  const hud={talking:false};
  const g=groundGame('KSFO',{spec:airbus,assist:true,hud,spawn({ends}){
    const r=ends.find(r=>r.ident==='28L');
    return {x:r.px+r.dx*900,z:r.pz+r.dz*900,heading:r.course+turn*Math.PI/180};
  }});
  const {f,state,ops}=g;
  if(landed)f._dispatch('touchdown',{onRunway:true});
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
    hud.talking=t<talk;
    if(!hud.talking && t<talk+.05){
      const before=g.messages.length;
      g.ops.frame(g.host.frame(),0);
      assert.equal(g.messages.length,before,'not while paused');
    }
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
const waited=offered({talk:8});
assert.ok(waited.count===1 && waited.at>=8 && waited.at<8.5,'after another message, not over it '+waited.at);
assert.equal(offered({again:true}).count,1,'after a second service');
for(const other of [{turn:90},{landed:true},{landed:true,fast:true},{setting:false},{player:true}])
  assert.equal(offered(other).count,0,JSON.stringify(other));

// A whole departure from the stand, some time after a landing. Cleared, the
// flight gets its own assist back and the plain message; taken over by hand on
// the runway it is told once.
for(const action of ['depart','manual']) {
  const g=groundGame('LTFM',{assist:true}),{f,state,ops}=g;
  state.settings={assist:true};
  f._dispatch('touchdown',{onRunway:true});
  assert.ok(g.request());
  g.press('next');g.until('connect');g.press('skip');g.permit('push','next');
  g.until('start');g.press('next');g.until('route');g.permit('route','autoTaxi');
  g.until('holdShort');g.permit('holdShort','lineUp');g.until('ready');
  if(action==='depart') {
    g.press('atc');g.until('ready',()=>g.button('atc-readback'));g.press('atc-readback');
    g.until('ready',()=>g.button('depart'));
  }
  g.press(action);
  assert.ok(!ops.active);
  if(action==='depart') {
    assert.match(g.messages.at(-1),/^Kalkış iznin var\. Kontrol sende\. .* park freni çözülür\.$/);
    assert.ok(f.assist.on);
  }
  for(let i=0;i<160;i++)g.step(.05);
  assert.equal(g.messages.filter(m=>/Destekli uçuş kapalı/.test(m)).length,action==='manual' ? 1 : 0,action);
  g.dispose();
}
console.log('PASS assisted flight is offered once, on the runway after a taxi by hand');
