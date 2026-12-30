import assert from 'node:assert/strict';
import { createGroundATC } from '../src/ground/atc.js';
import { createATCRadio, speakable } from '../src/audio/atc-radio.js';
import { planSpeech } from '../src/audio/atc-bank.js';
import { createApronMix } from '../src/audio/apron.js';
import { cues, mp3 } from '../src/audio/apron-clips.js';
import { cues as Pilot } from '../src/audio/atc-pilot-bank.js';
import { cues as Ground } from '../src/audio/atc-ground-bank.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

const banks={Pilot,Ground};
function check(role,line,ref,name) {
  assert.ok(line.includes(ref),line);
  const spoken=speakable(line);
  assert.ok(spoken.includes(name),spoken);
  for(const take of [0,1,2])assert.ok(planSpeech(spoken,banks[role],null,take),spoken);
}

// A hyphen separates groups on the sign. It must not join the spoken
// words or split the bank's own phonetic token "X-ray".
assert.equal(speakable('stand K-1.'),'stand Kilo one.');
assert.equal(speakable('stand X-09-B.'),'stand X-ray zero niner Bravo.');
for(const spec of [a350,a320,b737]) {
  const atc=createGroundATC({view:{spec}},{stop(){}});
  for(const [icao,ident,ref,name] of [
    ['KELP','22','K-1','Kilo one'],['EDDF','25C','C15B','Charlie one five Bravo'],
    ['KEWR','4L','127','one two seven'],['RJFR','18','0','zero'],
    ['EDDC','04','02','zero two'],['EGKK','26L','150R','one five zero Romeo'],
  ]) {
    const end={airport:icao,ident},stop={ref};
    const t={icao,stop,phase:'push',path:{exit:{x:0,z:0,h:90}}};
    atc.update(t,0);
    check('Pilot',t.atc.request,'stand '+ref+',','stand '+name+',');
    t.phase='inbound';
    t.lane={inbound:true,end};
    atc.update(t,0);
    assert.equal(t.atc.role,'Ground');
    assert.ok(t.atc.request.startsWith(icao+' Ground, '));
    assert.ok(t.atc.request.includes('clear of runway '+ident+','));
    check('Pilot',t.atc.request,'stand '+ref+'.','stand '+name+'.');
    check('Ground',t.atc.instruction,'stand '+ref+'.','stand '+name+'.');
    check('Pilot',t.atc.readback,'stand '+ref+',','stand '+name+',');
    check('Ground','parking position '+ref+' assigned. Hold short of all runways.',ref,name);
  }
}
console.log('PASS World stand references keep their captions and fit the offline pilot and Ground banks');

// The landing card can hand over to taxi before the cabin bank has decoded.
// Test with the real apron scheduler and a silent, deterministic audio clock.
await import('./small-audio.mjs');
for(const [manual,decodeAt] of [[false,1.5],[false,4],[false,5],[true,.05]]) {
  const clock=new AudioContext(),trace=[],spoken=[],captions=[];
  // The audio trace rounds to milliseconds. Exercise the very last
  // eligible frame at a nonzero clock origin, as after a long cruise.
  const start=clock.currentTime=1001.001,fps=decodeAt===4?25:20;
  const strip={airport:'KELP',ident:'22',px:0,pz:0,dx:0,dz:-1,length:3600,width:45};
  const edge=strip.width/2+a350.length/2+3;
  const view={spec:a350,resets:1,onGround:true,position:{x:manual?edge-.1:0,z:-800}};
  const state={view,audio:{context:clock,trace}};
  const env={
    SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},
    speechSynthesis:{getVoices:()=>[{lang:'en-US',localService:true}],
      speak(u){spoken.push([clock.currentTime,u.text]);u.onend();}},
  };
  const atc=createGroundATC(state,createATCRadio(state,env),row=>{if(row)captions.push(row.line);});
  const mix=createApronMix(clock,clock.destination,
    (kind,id)=>trace.push({kind,id,t:+clock.currentTime.toFixed(3)}),async()=>({cues,mp3}));
  const t={icao:'KELP',phase:'taxi',stop:{ref:'K-1'}};
  const sound=()=>mix.update(t,true,false,{voice:1,ambient:1},true,false,view);
  sound();
  if(manual){
    atc.observeExit(t,{strip,resets:1},[strip],()=>true);
    view.position.x+=.2;
  }else{
    t.phase='vacate';t.lane={inbound:true,end:strip,turn:'left'};
    atc.intercept(t,'atc');
  }
  for(let i=1;i<=13*fps;i++){
    clock.currentTime=start+i/fps;
    if(i===decodeAt*fps)await new Promise(ok=>setImmediate(ok));
    atc.update(t,1/fps);sound();
    if(t.atc?.stage==='reply')atc.intercept(t,'atc-readback');
  }
  const expired=decodeAt>4;
  assert.deepEqual(trace.map(e=>e.id),expired?[]:['remain']);
  if(manual)assert.equal(captions.length,2);
  else assert.ok(t.atc.cleared);
  const lines=manual?captions:[t.atc.request,t.atc.instruction,t.atc.readback];
  assert.deepEqual(spoken.map(([,line])=>line),lines.map(speakable));
  if(expired)assert.ok(spoken[0][0]>=start+4 && spoken[0][0]<start+decodeAt);
  else assert.ok(spoken[0][0]>=trace[0].t+cues.remain[1]);
  atc.reset();mix.reset();
}
console.log('PASS delayed cabin announcement precedes the full Tower exchange and manual Ground report');
