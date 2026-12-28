import assert from 'node:assert/strict';
import {apronEvents,createApronMix} from '../src/audio/apron.js';
import {cues,mp3} from '../src/audio/apron-clips.js';
let last=0;
assert.equal(Object.keys(cues).length,26);
assert.ok(Buffer.from(mp3,'base64').length<650000);
for(const [start,len] of Object.values(cues)){
  assert.ok(start>last+.20 && len>.2);
  last=start+len;
}
let t={count:60,path:{},dock:0,progress:0}, p={}, log=[];
function phase(id,k=0,dock=t.dock){
  Object.assign(t,{phase:id,progress:k,dock});
  for(let n=0;n<4;n++)apronEvents(t,p,key=>{assert.ok(cues[key]);log.push(key);});
}
phase('taxi');phase('parked');phase('rundown');phase('connect');phase('docking');
phase('docking',.6,.75);phase('docking',.8,1);
phase('unload');phase('unloading');phase('empty');phase('refuel',.29);
assert.deepEqual(log,['remain','park','stop','arrival','door','lift','seal','belt']);
log=[];
phase('refuel',.34);phase('refuel',.49);phase('refuel',.75);phase('load');phase('loading');
phase('loaded');phase('disconnect');
assert.ok(!log.includes('secure'));
phase('disconnect',.22,.99);phase('disconnect',.6,.5);phase('hook');phase('push');
phase('towing');phase('unhook');phase('unhook',.5);phase('start');phase('starting');phase('route');
assert.deepEqual(log,['pump','fuel','done','belt','welcome','boarded','seal','lift','secure','request','pin','ready','release','moving','end','set','pin','clear','thanks','starting']);
log=[];p={};t={count:0,dock:0,progress:0};
phase('empty');phase('load');t.aborting=true;phase('disconnect');phase('start');phase('unhook');assert.deepEqual(log,[]);
const nodes=[];
const param={setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
function node(){return {connect(n){return n;},disconnect(){},Q:{},frequency:{...param},gain:{...param},playbackRate:{...param}};}
const ctx={currentTime:0,sampleRate:48000,createWaveShaper:node,
  createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),createGain:node,createBiquadFilter:node,decodeAudioData:async()=>({}),
  createBufferSource(){let n={...node(),start(...args){n.args=args;nodes.push(n);},stop(t){n.stopAt=t;n.stopped=true;}};return n;}};
let reads=0;
const mix=createApronMix(ctx,node(),(_,id)=>log.push(id),async()=>{reads++;return {mp3,cues};});
let service={phase:'parked',dock:0,progress:0};
const frame=(inside=true,alert=false,speak=true)=>mix.update(service,inside,false,{ambient:1,voice:1},speak,alert,{onGround:true});
frame();await new Promise(r=>setImmediate(r));frame();assert.deepEqual(log,['park']);
assert.ok(nodes[0].loop && nodes[0].stopAt>2);
assert.equal(nodes[1].args[1],cues.park[0]-.05);
frame(true,true);assert.equal(nodes[0].stopAt,.04);assert.equal(nodes[1].stopAt,.04);
service.phase='docking';ctx.currentTime=2;frame();assert.equal(log.at(-1),'arrival');
mix.silence();ctx.currentTime=8;frame();assert.equal(log.at(-1),'arrival');
service.phase='refuel';service.progress=.4;frame(false);
assert.equal(log.at(-1),'pump');assert.ok(!log.includes('fuel'));
service.phase='towing';service.towSpeed=1;frame(true,false,false);assert.equal(log.at(-1),'diesel');
service.aborting=true;service.phase='unhook';frame();assert.ok(nodes.at(-1).stopped);
mix.reset();assert.ok(!log.includes('end'));assert.equal(reads,1);
console.log('PASS apron audio: cue edges, late fueling, skipping, view, priority, cancellation, pause, reset');
