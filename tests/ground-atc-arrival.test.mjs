import assert from 'node:assert/strict';
import { createGroundATC } from '../src/ground/atc.js';
import { createATCStrip } from '../src/ground/atc-panel.js';
import { setupPage } from './small-dom.mjs';

const {document}=setupPage({host:'127.0.0.1'});
const calls=[];
const t={phase:'vacate',icao:'KSFO',stop:{ref:'A7'},lane:{inbound:true,turn:'left',end:{airport:'KSFO',ident:'28L'}}};
const state={def:{id:'b737'}};
let speaking=false;
const atc=createGroundATC(state,{play:(role,line)=>calls.push([role,line]),stop(){},busy:()=>speaking});
const strip=createATCStrip(document.body,op=>atc.intercept(t,op));
const tick=dt=>{atc.update(t,dt);return strip.update(t);};
const button=document.querySelector('button');

function authorize(action,request,instruction) {
  assert.ok(tick(0));
  assert.match(t.atc.request,request);
  assert.match(t.atc.instruction,instruction);
  assert.match(button.textContent,action);
  assert.ok(atc.intercept(t,'autoIn'));
  assert.ok(!atc.intercept(t,'manual'));
  const index=calls.length;
  button.click();button.click();tick(2);
  assert.match(document.body.textContent,instruction);
  tick(2);
  assert.equal(t.atc.stage,'reply');
  assert.ok(atc.intercept(t,'autoIn'));
  button.click();tick(2);
  assert.ok(t.atc.cleared);
  assert.ok(!atc.intercept(t,'autoIn'));
  assert.deepEqual(calls.slice(index),[['Pilot',t.atc.request],[t.atc.role,t.atc.instruction],['Pilot',t.atc.readback]]);
}
authorize(/Pisti terk/,/San Francisco Tower, Irtifa 737.*28L/,/left.*runway 28L.*Ground/);
t.lane.turn='right';
assert.ok(atc.intercept(t,'autoIn'),'a changed exit invalidates the old approval');
assert.match(t.atc.instruction,/right/);
t.phase='taxiIn';assert.ok(!tick(0));
t.phase='inbound';
authorize(/Kapıya taksi/,/San Francisco Ground.*clear of runway 28L/,/taxi to stand A7/);
t.stop.ref='B3';
assert.ok(atc.intercept(t,'autoIn'),'a new stand needs a new readback');
t.lane.end=null;t.icao='SBGR';
authorize(/Kapıya taksi/,/Guarulhos Ground.*request taxi/,/stand B3/);
assert.doesNotMatch(t.atc.request,/runway|undefined/);
t.phase='taxi';assert.ok(!tick(0) && !t.atc);
console.log('PASS explicit Tower exit and Ground taxi, changed turn and stand, off-strip request');

// A streamed update may retain the object identity of the taxi leg.
// Permission covers every runway named, and only up to the announced hold.
t.phase='vacate';t.icao='KSFO';t.lane.end={airport:'KSFO',ident:'28L'};
t.leg={phase:'vacate',goal:150,via:[{ident:'01L'}],short:{ident:'28R'}};
authorize(/Pisti terk/,/Tower.*28L/,/cross runway 01L.*hold short of runway 28R/);
t.leg.via[0].ident='01R';
assert.ok(atc.intercept(t,'autoIn'),'crossing changed under an approved exit');
authorize(/Pisti terk/,/Tower.*28L/,/cross runway 01R.*hold short of runway 28R/);
t.leg.short.ident='10L';
assert.ok(atc.intercept(t,'autoIn'),'hold runway changed under an approved exit');
authorize(/Pisti terk/,/Tower.*28L/,/cross runway 01R.*hold short of runway 10L/);
t.leg.goal+=60;
assert.ok(atc.intercept(t,'autoIn'),'moving a hold point requires another clearance');
for(const r of [t.leg.short,t.leg.via[0]]){
  const ident=r.ident;
  r.ident='';
  assert.ok(!tick(0) && !t.atc && atc.intercept(t,'autoIn'));
  assert.ok(!atc.intercept(t,'manual'));
  r.ident=ident;
}
t.leg=null;
console.log('PASS changes to via, hold or limit revoke approval, anonymous crossings never start');

// Cabin announcement during the landing card handover. A frozen or
// muted audio clock must not block the pilot's captions or readback.
state.audio={context:{currentTime:2},trace:[{kind:'apron-voice',id:'remain',t:2}]};
t.phase='inbound';tick(0);
const count=calls.length;
button.click();tick(1);
assert.equal(t.atc.stage,'standby');
assert.equal(calls.length,count);
tick(2.5);tick(2);tick(2);
assert.equal(t.atc.stage,'reply');
button.click();tick(2);
assert.ok(t.atc.cleared);
console.log('PASS no interphone collision on arrival, bounded silent readback');

// KSFO 28R requires naming both intersecting strips. The local voice can
// still be speaking after ten seconds once the identifiers are expanded.
state.audio=null;
state.def.id='a350';
t.lane.end.ident='28R';t.phase='vacate';
t.leg={phase:'vacate',via:[{ident:'01R'},{ident:'19R'}]};
tick(0);button.click();tick(2);
assert.match(t.atc.instruction,/01R.*19R.*28R/);
speaking=true;tick(10.1);
assert.equal(t.atc.stage,'receiving','do not truncate the crossing instruction');
assert.ok(button.disabled && atc.intercept(t,'autoIn'));
tick(8);
assert.equal(t.atc.stage,'reply','bound a stalled local voice even on the longest instruction');
speaking=false;button.click();tick(2);
assert.ok(t.atc.cleared);
console.log('PASS long KSFO readout has time to finish and a bounded recovery');
