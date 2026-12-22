import assert from 'node:assert/strict';
import { createMatch, launchMatch, stepMatch, duelChoice, tag, shield, STEP, GOAL, LIMIT } from '../src/duel/rules.js';
import { createRacer } from '../src/duel/racer.js';
import * as THREE from 'three';

function init(level='normal') {
  const s=createMatch(level),p={x:0,y:1150,z:0,heading:0,speed:180,fx:0,fy:0,fz:-1};
  launchMatch(s,p);
  return {s,p};
}
function advance({s,p},seconds,press=false) {
  for(let i=0;i<Math.round(seconds/STEP)&&!s.result;i++) {
    const {x,y,z}=s.bot;
    p.z-=p.speed*STEP;
    stepMatch(s,p,press);
    assert.ok(Math.hypot(s.bot.x-x,s.bot.y-y,s.bot.z-z)<8,'continuous motion');
    assert.ok(s.playerMeter>=0 && s.playerMeter<=1 && s.rivalMeter>=0 && s.rivalMeter<=1);
  }
}
assert.equal(duelChoice('ist','b737','constructor').aircraftId,'f16');
assert.equal(duelChoice('sf','nf5','hard').spawn.id,'SF-DUEL');
assert.equal(duelChoice('ist','kaan','normal').aircraftId,'kaan');
assert.equal(duelChoice('ist','f35','normal').aircraftId,'f35');
assert.equal(duelChoice('ist','f4','normal').aircraftId,'f4');
assert.equal(duelChoice('ist','f22','__proto__').level,'normal');
assert.equal(createMatch('constructor').pilot,createMatch().pilot);
assert.equal(duelChoice('ist','f22','easy').spawn.altitude,1150);
const a=init();
advance(a,1,true); assert.equal(a.s.score,1);
tag(a.s,'bot'); assert.equal(a.s.rivalScore,0,'shared point cooldown');
advance(a,2,true); assert.equal(a.s.cooldown,0);
const b=init();
advance(b,.2,true); assert.ok(b.s.playerMeter>0);
advance(b,.5);assert.equal(b.s.playerMeter,0);
const c=init();
c.p.fz=1;
advance(c,1,true); assert.equal(c.s.score,0,'looking away');
const d=init();d.s.bot.z=-1600;advance(d,1,true);assert.equal(d.s.score,0,'outside play distance');
const e=init();e.s.phase='chase';e.s.rivalMeter=.86;
assert.equal(shield(e.s),true);assert.equal(e.s.saves,1);assert.equal(e.s.rivalMeter,0);
assert.equal(shield(e.s),false);advance(e,3);assert.equal(e.s.shield,0);assert.ok(e.s.rest>0);
advance(e,22);assert.equal(shield(e.s),true);
const crash=init();crash.p.crashed=true;advance(crash,1);
assert.equal(crash.s.result.reason,'crash');assert.equal(crash.s.result.winner,'bot');
const over=init();over.s.elapsed=LIMIT-STEP;advance(over,STEP);
assert.equal(over.s.bonusTime,true); tag(over.s,'you');assert.equal(over.s.result.reason,'golden');
const tie=init();tie.s.elapsed=LIMIT+30-STEP;advance(tie,STEP);assert.equal(tie.s.result.winner,'draw');
const lead=init();lead.s.score=2;lead.s.elapsed=LIMIT-STEP;advance(lead,STEP);assert.equal(lead.s.result.winner,'you');
for(const level of ['easy','normal','hard']) {
  const game=init(level);advance(game,151);
  assert.equal(game.s.result.winner,'bot'); assert.equal(game.s.rivalScore,GOAL);
  assert.equal(game.s.result.reason,'points');
}
const win=init('easy');advance(win,151,true);
assert.equal(win.s.score,GOAL);assert.equal(win.s.result.winner,'you');
const before=JSON.stringify(win.s);tag(win.s,'bot');stepMatch(win.s,win.p,false);assert.equal(before,JSON.stringify(win.s));
const scene=new THREE.Scene(),racer=createRacer(scene,false);
racer.update(a.s.bot,0,true);racer.light(a.s,a.p);
assert.equal(scene.children.length,3);
for (const obj of scene.children) {
  assert.ok(!obj.castShadow && obj.geometry.attributes.position.array.every(Number.isFinite));
}
console.log('PASS dogfight selection, movement, scoring, shield, results, time limit, overtime, three pilots and visuals');
