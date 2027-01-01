import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMatch } from '../src/duel/rules.js';
import { duelEffects, warningTone } from '../src/duel/effects.js';
import { combatLoop } from '../src/audio/combat-loop.js';
import { cannon, dispense, launch, flyShot } from '../src/duel/engagement.js';

const match=createMatch();
const {you,enemy}=match;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),rival=new THREE.Group();
const rig={object:new THREE.Group()};
const view={quaternion:new THREE.Quaternion(),position:new THREE.Vector3(0,1100,0),velocity:new THREE.Vector3(0,0,-180)};
rig.object.position.copy(view.position);
rival.position.set(0,1100,-600);
const events=[];
const audio={radarLock(){events.push('lock');},play(name){events.push(name);}};
const effects=duelEffects({scene,camera,state:{rig,view,cameraRig:{}},audio,webgl:true},rival);
const tick=()=>{match.elapsed+=.05;effects.update(match,.05);};
tick();
assert.equal(warningTone(match),null);
you.lock=.2;
assert.equal(warningTone(match),'seeker-search');
you.lock=1;
tick();tick();
assert.equal(warningTone(match),'seeker-lock');
assert.deepEqual(events,['lock']);
enemy.lock=1;
assert.equal(warningTone(match),'rwr-fighter');
const p={x:0,y:1100,z:0,heading:0};
launch(enemy,rival.position,p,600);
flyShot(enemy,p,.05);
tick();
assert.equal(warningTone(match),'launch');
assert.ok(scene.getObjectByName('duel-incoming').visible);
dispense(you,enemy.shot,p);
tick();
assert.equal(warningTone(match),'seeker-lock');
assert.ok(scene.getObjectByName('flare_heads').visible);
assert.deepEqual(events,['lock','flare']);
effects.clear();
assert.equal(scene.getObjectByName('flare_heads').visible,false);
assert.equal(scene.getObjectByName('duel-incoming').visible,false);

const playing=new Set();
const context={state:'running',currentTime:0,
  createBuffer:(_,n)=>{const samples=new Float32Array(n);return {getChannelData:()=>samples};},
  createGain:()=>({gain:{setTargetAtTime(){}},connect(){},disconnect(){}}),
  createBufferSource:()=>({context,connect(g){return g;},disconnect(){},
    start(){assert.ok(this.buffer.getChannelData().every(Number.isFinite));playing.add(this);},
    stop(){playing.delete(this);}})
};
const bus={input:{}}, loop=combatLoop(bus);
const modes=['seeker-search','seeker-lock','rwr-fighter','launch'];
await loop.prepare(modes);
assert.equal(playing.size,0);
bus.context=context;
for(const mode of modes){
  loop.update(mode);loop.update(mode);
  assert.equal(playing.size,1);
}
bus.muted=true;loop.update('launch');assert.equal(playing.size,0);
bus.muted=false;loop.update('launch');assert.equal(playing.size,1);
bus.alertActive=true;loop.update('launch');assert.equal(playing.size,0);
console.log('PASS IR and RWR priority, single audio loop, flare salvo, missile and reset');

const duel=createMatch('hard',10,'unlimited');
const shooter=duel.you;
shooter.trigger=true;
const from={x:0,y:1100,z:0};
assert.equal(cannon(shooter,from,0,0,-1,rival.position),3);
assert.ok(dispense(shooter,null,from));
events.length=0;
effects.update(duel,.05);
assert.deepEqual(events,['flare'],'unlimited dispenser still flashes and sounds');
effects.update(duel,.05);
assert.equal(events.length,1);
duel.enemy.hp=0;
duel.result={reason:'down'};
Object.assign(duel.bot,rival.position);
effects.update(duel,.05);
effects.impact(duel,.1,.1);
assert.ok(rival.position.y<duel.bot.y);
effects.clear();
console.log('PASS gun and flare effects, visible loss of control and cleanup');
