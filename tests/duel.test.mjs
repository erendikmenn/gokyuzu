import assert from 'node:assert/strict';
import { createMatch, launchMatch, stepMatch, duelChoice, fire, flare, STEP, trigger } from '../src/duel/rules.js';
import { HEALTH, IR_DAMAGE } from '../src/duel/engagement.js';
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
advance(a,1.5);assert.equal(a.s.score,IR_DAMAGE);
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
for(const seconds of [120,150,3600]){
  const game=init();
  game.s.elapsed=seconds-STEP;
  game.s.enemy.hp=5;
  advance(game,STEP);
  assert.equal(game.s.result,null,'no timer or sudden death');
}
for(const ammo of ['limited','unlimited']){
  const {p}=init(),s=createMatch('normal',7,ammo);
  launchMatch(s,p);
  assert.equal(s.you.unlimited,ammo==='unlimited');
  assert.equal(s.enemy.unlimited,s.you.unlimited);
  trigger(s,true);
  for(let i=0;i<150&&!s.result;i++) {
    const b=s.bot;
    p.z-=p.speed*STEP;
    p.fx=b.x-p.x;p.fy=b.y-p.y;p.fz=b.z-p.z;
    stepMatch(s,p);
    if(!i)assert.equal(s.enemy.hp,97,'guns fire before radar lock');
  }
  assert.equal(s.result.winner,'you');
  assert.equal(s.result.reason,'down');
  assert.equal(s.you.fired,0);
  assert.equal(s.enemy.hp,0);
  assert.equal(s.you.rounds,480-(s.unlimited?0:s.you.spent));
}
const dry=init();
for(const a of [dry.s.you,dry.s.enemy])a.rounds=a.missiles=0;
advance(dry,STEP);
assert.equal(dry.s.result.reason,'empty');
assert.equal(dry.s.result.winner,'draw');
const last=init();
advance(last,1);last.s.enemy.hp=1;
last.s.you.missiles=1;
last.s.you.rounds=last.s.enemy.missiles=last.s.enemy.rounds=0;
assert.ok(fire(last.s,last.p));
advance(last,1);assert.equal(last.s.result,null);
advance(last,2);assert.equal(last.s.result.winner,'you');
const mutual=init();
Object.assign(mutual.s.bot,{x:0,z:-100,y:1150,heading:Math.PI,pitch:0});
mutual.s.phase='chase';mutual.s.enemy.missiles=0;
mutual.s.enemy.hp=mutual.s.you.hp=1;
trigger(mutual.s,true);advance(mutual,STEP);
assert.equal(mutual.s.result.winner,'draw');
assert.equal(mutual.s.enemy.strikes,3);
for(const level of ['easy','normal','hard']) {
  const game=init(level);advance(game,151);
  assert.equal(game.s.result.winner,'bot'); assert.equal(game.s.rivalScore,HEALTH);
  assert.equal(game.s.result.reason,'down');
}
const win=init('easy');advance(win,151,true);
assert.equal(win.s.score,HEALTH);assert.equal(win.s.result.winner,'you');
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
console.log('PASS dogfight selection, movement, impact, flares, results, untimed combat, hull damage, three pilots and visuals');
