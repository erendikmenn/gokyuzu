import assert from 'node:assert/strict';
import { createMatch, launchMatch, stepMatch, duelChoice, fire, flare, STEP, GOAL, LIMIT } from '../src/duel/rules.js';
import { createRacer } from '../src/duel/racer.js';
import * as THREE from 'three';

function init(level='normal') {
  const s=createMatch(level),p={x:0,y:1150,z:0,heading:0,speed:180,fx:0,fy:0,fz:-1};
  launchMatch(s,p);
  return {s,p};
}
function advance({s,p},seconds,shoot=false) {
  for(let i=0;i<Math.round(seconds/STEP)&&!s.result;i++) {
    const {x,y,z}=s.bot;
    p.z-=p.speed*STEP;
    if (shoot) fire(s,p);
    stepMatch(s,p);
    assert.ok(Math.hypot(s.bot.x-x,s.bot.y-y,s.bot.z-z)<8,'continuous motion');
    assert.ok([s.you.lock,s.enemy.lock].every(n=>n>=0 && n<=1));
  }
}
assert.equal(duelChoice('ist','b737','constructor').aircraftId,'f16');
assert.equal(duelChoice('sf','nf5','hard').aircraftId,'f16');
assert.equal(duelChoice('ist','kaan','normal').aircraftId,'kaan');
assert.equal(duelChoice('ist','f35','normal').aircraftId,'f35');
assert.equal(duelChoice('ist','f4','normal').aircraftId,'f4');
assert.equal(duelChoice('ist','f22','__proto__').level,'normal');
assert.equal(createMatch('constructor').pilot,createMatch().pilot);
assert.equal(duelChoice('ist','f22','easy').spawn.altitude,1150);
const a=init();
advance(a,1);
assert.equal(a.s.you.lock,1);assert.equal(a.s.score,0);
assert.ok(fire(a.s,a.p));assert.equal(a.s.you.missiles,3);
assert.ok(!fire(a.s,a.p));
advance(a,1);assert.equal(a.s.score,0,'no damage until impact');
advance(a,1.5);assert.equal(a.s.score,1);
const b=init();
advance(b,.2);assert.ok(b.s.you.lock>0);
b.p.fz=1;advance(b,.5);assert.equal(b.s.you.lock,0);
const c=init();
c.p.fz=1;
advance(c,1,true); assert.equal(c.s.you.fired,0,'looking away');
const d=init();d.s.bot.z=-2100;advance(d,1,true);assert.equal(d.s.you.fired,0,'outside radar range');
const e=init();assert.equal(flare(e.s,e.p),true);assert.equal(e.s.you.saves,0);
assert.equal(flare(e.s,e.p),false);advance(e,3);assert.equal(flare(e.s,e.p),true);
const crash=init();crash.p.crashed=true;advance(crash,1);
assert.equal(crash.s.result.reason,'crash');assert.equal(crash.s.result.winner,'bot');
const over=init();over.s.elapsed=LIMIT-STEP;advance(over,STEP);
assert.equal(over.s.bonusTime,true);
const tie=init();tie.s.elapsed=LIMIT+30-STEP;advance(tie,STEP);assert.equal(tie.s.result.winner,'draw');
const lead=init();lead.s.you.hits=2;lead.s.elapsed=LIMIT-STEP;advance(lead,STEP);assert.equal(lead.s.result.winner,'you');
for(const level of ['easy','normal','hard']) {
  const game=init(level);advance(game,151);
  assert.equal(game.s.result.winner,'bot'); assert.equal(game.s.rivalScore,GOAL);
  assert.equal(game.s.result.reason,'points');
}
const win=init('easy');advance(win,151,true);
assert.equal(win.s.score,GOAL);assert.equal(win.s.result.winner,'you');
const before=JSON.stringify(win.s);fire(win.s,win.p);flare(win.s,win.p);stepMatch(win.s,win.p);assert.equal(before,JSON.stringify(win.s));
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),racer=createRacer(scene,false,camera);
racer.update(a.s.bot,0,true);
assert.equal(scene.children.length,2);
await racer.prepare({loadGLTF:async()=>{throw new Error('offline');}});
assert.equal(racer.plane.name,'duel-racer');
const model=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
model.name='body';
const far=new THREE.Mesh(new THREE.BoxGeometry(),model.material);
far.name='far';model.add(far);
const paint=new THREE.Mesh(model.geometry,new THREE.MeshBasicMaterial({map:new THREE.Texture()}));
await racer.prepare({loadGLTF:async url=>({scene:url.endsWith('/f16.glb')?model:paint})});
assert.equal(racer.plane.name,'duel-f16');
assert.equal(racer.plane.material.map,paint.material.map);
assert.equal(model.material.map,null,'leave the cached mesh untouched');
racer.update(a.s.bot,1);
assert.equal(racer.plane.geometry,far.geometry);
camera.position.copy(racer.plane.position);
racer.update(a.s.bot,2);
assert.equal(racer.plane.geometry,model.geometry);
for (const obj of scene.children) {
  assert.ok(!obj.castShadow && obj.geometry.attributes.position.array.every(Number.isFinite));
}
console.log('PASS dogfight selection, movement, impact, flares, results, time limit, overtime, three pilots and visuals');
