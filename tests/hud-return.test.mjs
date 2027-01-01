import assert from 'node:assert/strict';
import { AIRSHOW } from '../src/avionics/airshow.js';
import { F16 } from '../src/avionics/f16.js';
import { F22 } from '../src/avionics/f22.js';
import { F35 } from '../src/avionics/f35.js';
import { F4 } from '../src/avionics/f4.js';
import { drawReturnBug, setReturnCue } from '../src/avionics/return-cue.js';

const state = { x:0,z:0,hdg:0,hdgMag:347,decl:13,ias:300,gs:310,alt:5000,
  aoa:2,vx:0,vy:0,vz:-100,agl:5000,radioAlt:5000,vs:0,g:1,mach:.5,pitch:2,roll:0,fpa:0,drift:0,warn:{},t:0 };
const flight = {};
const cue = {base:{icao:'TEST',x:1852,z:0,elev:14},bearing:90,turn:90,active:true};
for (const display of [F16['f16.hud'],F22['f22.hud'],F35['f35.hud'],F4['f4.hud'],AIRSHOW['airshow.hud']]) {
  const draw = display.create({...display,opts:{}});
  const words = [];
  const ctx = new Proxy({fillText(t) { words.push(t); }},{get:(o,k)=>o[k] ?? (()=>{})});
  function render() {
    words.length = 0;
    draw(ctx,state,{flight,nav:{airports:[]}});
    return words.join(' ');
  }
  const before = render();
  setReturnCue(flight,cue);
  const during = render();
  assert.match(during,/RTB/);
  assert.match(during,/TEST/);
  if (display !== AIRSHOW['airshow.hud']) assert.match(during,/1\.0 NM/);
  if (display === F22['f22.hud'] || display === F35['f35.hud']) {
    state.gearHandleDown = true;
    setReturnCue(flight,{ ...cue,target:{ident:'09R',final:true,loc:0,gs:0} });
    const assigned = render();
    assert.match(assigned,/RWY/);
    assert.equal(assigned.split('09R').length,2);
    state.gearHandleDown = false;
  }
  setReturnCue(flight,null);
  assert.equal(render(),before);
}
const p = [];
const pen = {beginPath(){},moveTo(x,y){p.push([x,y]);},lineTo(x,y){p.push([x,y]);},stroke(){},closePath(){}};
for (const turn of [-135,112]) {
  p.length = 0;
  drawReturnBug(pen,turn,100,18,3,60,5);
  assert.equal(p.length,3);
  assert.equal(p[1][0],100+Math.sign(turn)*65);
}
p.length = 0;
drawReturnBug(pen,2,100,18,3,60,5);
assert.deepEqual(p,[[106,13],[111,18],[106,23],[101,18]]);
console.log('PASS return steering on all five fighter displays, tape limits and normal display restoration');
