// Use the real gate sequence in both flight models. All three apron keys
// must yield to editors, handled events, and the chart. Rejoining manual taxi
// still requires a new radio clearance before automatic movement can resume.
import assert from 'node:assert/strict';
import { groundGame, models } from './ground-game.mjs';
import { gateLoad } from '../src/ground/gate-load.js';
import jet from '../src/aircraft/a350/spec.js';

for(const make of models){
  const g=groundGame('LTFM',{make,configure(s){s.gateLoad=gateLoad(jet,null,false);}});
  const {ops,button,press,until,step,f,lever,permit,document,window,Ev,state}=g;
  function key(code='F7',args={}) {
    const e=new Ev('keydown',{code,key:code,cancelable:true,...args});
    window.dispatchEvent(e);
    return e.defaultPrevented;
  }
  function holdThroughChart(code) {
    // While J owns the screen the apron is hidden. A held key can keep
    // repeating after J closes, including just before a new clearance.
    state.navMap.isOpen=true;
    assert.ok(!key('F8'), 'the chart cannot toggle the apron');
    window.dispatchEvent(new Ev('keyup',{code:'F8',key:'F8'}));
    assert.ok(!key(code), 'the chart cannot activate '+code);
    state.navMap.isOpen=false;
    assert.ok(!key(code,{repeat:true}), 'release '+code+' before trying again');
    window.dispatchEvent(new Ev('keyup',{code,key:code}));
  }
  ops.beginGate();
  until('connect');
  const t=ops.active;
  assert.equal(button('next').getAttribute('aria-keyshortcuts'),'F7');
  const apron=button('next').closest('.gk-apron');
  assert.ok(apron && !apron.hidden);
  for(const code of ['F7','F8','F9']){
    const cancelled=new Ev('keydown',{code,key:code,cancelable:true});
    cancelled.preventDefault();
    window.dispatchEvent(cancelled);
    assert.ok(!apron.hidden && t.phase==='connect','handled '+code+' cannot change the apron');
    for(const args of [{repeat:true},{altKey:true},{ctrlKey:true},{metaKey:true},{shiftKey:true},{isComposing:true}]){
      assert.ok(!key(code,args),code+' is plain and deliberate');
    }
    for(const tag of ['input','textarea','select','div']){
      const editor=document.createElement(tag);
      if(tag==='div')editor.isContentEditable=true;
      document.body.appendChild(editor);
      const e=new Ev('keydown',{code,key:code,cancelable:true});
      editor.dispatchEvent(e);
      assert.ok(!e.defaultPrevented && !apron.hidden && t.phase==='connect',tag+' owns '+code);
      editor.remove();
    }
  }
  state.paused=true;
  assert.ok(!key());
  state.paused=false;
  holdThroughChart('F7');
  holdThroughChart('F8');
  assert.ok(!apron.hidden && t.phase==='connect');
  key('F8');
  assert.ok(!key() && t.phase==='connect','a hidden service cannot be ordered');
  key('F8');
  assert.ok(key() && t.phase==='docking');
  assert.ok(!key(),'cannot skip a service in progress');
  for(const [ready,running] of [['empty','refuel'],['load','loading'],['loaded','disconnect']]){
    until(ready);
    assert.equal(button('next').getAttribute('aria-keyshortcuts'),'F7');
    assert.ok(key() && t.phase===running,running);
  }
  until('push');
  assert.ok(!key() && t.atc.stage==='idle','F7 cannot request pushback');
  permit('push','next');
  until('start');
  assert.ok(!key() && t.phase==='start','no engine start on the service key');
  press('next');until('route');permit('route','autoTaxi');
  until('taxiOut',()=>t.driver.travelled>40);
  press('manual');
  assert.ok(!ops.active && ops.taxiReturn);
  assert.equal(button('rejoin').getAttribute('aria-keyshortcuts'),'F7');
  assert.ok(key() && !ops.active && !state.owner && !f.parkingBrake);
  assert.match(g.messages.at(-1),/B ile dur.*F7.*F9/);
  lever.brake=1;
  for(let i=0;i<300 && f.groundSpeed>=.025;i++)step(.05);
  lever.brake=0;
  assert.ok(f.groundSpeed<.09,'stopped and eligible to rejoin');
  holdThroughChart('F7');
  assert.ok(ops.taxiReturn && !ops.active && !state.owner && !f.parkingBrake);
  assert.ok(key() && ops.active===t && !ops.taxiReturn);
  assert.ok(t.phase==='route' && t.atc.stage==='idle' && !t.atc.cleared && f.parkingBrake);
  assert.ok(!key() && !button('autoTaxi'));
  holdThroughChart('F9');
  assert.ok(t.atc.stage==='idle' && !t.atc.cleared && !button('autoTaxi'));
  assert.ok(key('F9') && t.atc.stage!=='idle','request a fresh Ground clearance separately');
  g.dispose();
  console.log('PASS service and explicit taxi return keys, no stale clearance or engine command');
}
