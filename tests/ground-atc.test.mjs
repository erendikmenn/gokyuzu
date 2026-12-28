import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import { createGroundATC } from '../src/ground/atc.js';
import { createATCStrip } from '../src/ground/atc-panel.js';

const {document}=setupPage({host:'127.0.0.1'});
const ctx={def:{id:'a350'},world:{runways:{headingOffset:()=>-136}}};
const t={phase:'push',icao:'LTFM',stop:{ref:'D16'}};
const log=[];
let talking=false;
const atc=createGroundATC(ctx,{
  play(role,line){log.push([role,line]);},busy:()=>talking,stop(){talking=false;},
});
const strip=createATCStrip(document.body,action=>{assert.ok(atc.intercept(t,action));redraw();});
const button=document.querySelector('button');
function redraw(){return strip.update(t);}
function tick(dt){atc.update(t,dt);return redraw();}
assert.equal(tick(0),false,'no exit, no request');
assert.equal(atc.intercept(t,'next'),false,'allow tow replanning');
t.path={exit:{x:10,z:20,h:136}};
assert.equal(tick(0),true);
assert.match(t.atc.request,/Istanbul Ground.*Turkish 350 Heavy.*D16/);
assert.match(t.atc.instruction,/face north/,'use corrected heading at far end of route');
assert.ok(atc.intercept(t,'next'));
button.click();
assert.equal(t.atc.stage,'calling');
t.path.exit.h=316;
assert.ok(tick(0));
assert.equal(t.atc.stage,'idle','direction change requires another call');
assert.match(t.atc.instruction,/face south/);
assert.equal(atc.intercept(t,'manual'),false);
assert.equal(atc.intercept(t,'cancel'),false);

function exchange(phase,action,role,wording){
  t.phase=phase;
  assert.ok(tick(0));
  assert.ok(atc.intercept(t,action));
  assert.equal(button.dataset.op,'atc');
  assert.equal(button.disabled,false);
  const first=log.length;
  button.click();
  assert.equal(button.disabled,true);
  assert.ok(atc.intercept(t,'atc-readback'));
  assert.equal(t.atc.stage,'calling');
  ctx.paused=true;tick(5);
  assert.equal(t.atc.stage,'calling');
  ctx.paused=false;tick(2);
  assert.equal(t.atc.stage,'receiving');
  assert.match(t.atc.instruction,wording);
  assert.ok(atc.intercept(t,action));
  tick(1.4);
  assert.equal(button.dataset.op,'atc-readback');
  assert.ok(atc.intercept(t,action));
  button.click();
  assert.equal(t.atc.stage,'reading');
  assert.ok(atc.intercept(t,action));
  assert.equal(tick(1.4),false);
  assert.equal(t.atc.cleared,true);
  assert.equal(atc.intercept(t,action),false);
  assert.equal(t.phase,phase,'clearance never moves the aircraft');
  assert.match(document.body.textContent,/Teyit edildi/);
  assert.deepEqual(log.slice(first).map(([k])=>k),['Pilot',role,'Pilot']);
  assert.match(log.at(-1)[1],/Turkish 350 Heavy/);
  if(phase!=='push')assert.match(log.at(-1)[1],/runway 35L/);
  if(phase!=='ready')assert.doesNotMatch(JSON.stringify(log.slice(first)),/takeoff/);
}

exchange('push','next','Ground',/face south/);
t.path={exit:{x:13,z:30,h:136}};
assert.ok(atc.intercept(t,'next'),'changed preview cannot reuse an approval');
t.phase='route';
assert.equal(tick(0),false);
assert.ok(atc.intercept(t,'autoTaxi'));
t.departure={airport:'LTFM',ident:'35L'};
exchange('route','autoTaxi','Ground',/hold short of runway 35L/);
t.departure.ident='17R';
assert.ok(atc.intercept(t,'autoTaxi'));
assert.match(t.atc.instruction,/17R/);
t.departure.ident='35L';
t.phase='taxiStop';
assert.equal(tick(0),false);assert.equal(atc.intercept(t,'resume'),false);
exchange('holdShort','lineUp','Tower',/runway 35L, line up and wait/);
exchange('ready','depart','Tower',/runway 35L, cleared for takeoff/);
t.phase='done';tick(0);
assert.equal(t.atc,null);

ctx.audio={context:{currentTime:10},trace:[{kind:'apron-voice',id:'ready',t:10}]};
t.phase='push';tick(0);button.click();tick(.6);
assert.equal(t.atc.stage,'standby','do not talk over the tug operator');
tick(3);
assert.equal(t.atc.stage,'calling','frozen audio context cannot deadlock the exchange');
talking=true;tick(2);assert.equal(t.atc.stage,'calling');
tick(8);assert.equal(t.atc.stage,'receiving','bound an engine that never fires onend');
t.aborting=true;
assert.equal(tick(0),false);
assert.equal(atc.intercept(t,'cancel'),false);
t.phase='start';assert.equal(atc.intercept(t,'next'),false);
atc.reset();assert.equal(t.atc,null);
console.log('PASS full gate-to-departure ATC, four explicit readbacks, replan, no-route, cancellation and timeout');
