import assert from 'node:assert/strict';
import { createATCRadio, speakable } from '../src/audio/atc-radio.js';

assert.equal(speakable('Turkish 350 Heavy, stand D16, runway 09L.'),
  'Turkish three five zero Heavy, stand Delta one six, runway zero niner left.');
assert.equal(speakable('EGCC Tower, runway 28R, runway 07C.'),
  'Echo Golf Charlie Charlie Tower, runway two eight right, runway zero seven center.');

const state={audio:{volumes:{voice:.6,master:.8},alertPrefs:{voice:'all'}}};
const voices=[{lang:'en-US',localService:false},{lang:'tr-TR',localService:true}];
const sent=[];
let cancelled=0;
const env={
  document:new EventTarget(),
  speechSynthesis:{getVoices:()=>voices,speak:u=>sent.push(u),cancel:()=>cancelled++},
  SpeechSynthesisUtterance:class {constructor(text){this.text=text;}},
};
const radio=createATCRadio(state,env);
const call=()=>radio.play('Pilot','Stand D16.');
assert.equal(createATCRadio(state,{}).play('Tower','Ready'),false);
assert.equal(call(),false,'no cloud or non-English fallback');
voices.push({lang:'en-US',localService:true},{lang:'en-GB',localService:true});
env.speechSynthesis.pending=true;
assert.equal(call(),false);
radio.stop();assert.equal(cancelled,0,'do not cancel an unrelated voice');
env.speechSynthesis.pending=false;
assert.ok(call());
assert.equal(sent[0].voice,voices[2]);
assert.equal(sent[0].text,'Stand Delta one six.');
assert.ok(sent[0].volume>0 && sent[0].volume<.2);
assert.equal(call(),false,'never overlap or enqueue');
const stale=sent[0].onend;
state.audio.muted=true;
assert.equal(radio.busy(),false);
assert.equal(cancelled,1);
assert.equal(call(),false);
state.audio.muted=false;
assert.ok(radio.play('Tower','Runway 35L.'));
assert.equal(sent[1].voice,voices[3]);
stale();assert.ok(radio.busy());
sent[1].onerror();assert.equal(radio.busy(),false);
state.audio.alertActive=true;assert.equal(call(),false);
state.audio.alertActive=false;
state.audio.alertPrefs.voice='critical';assert.equal(call(),false);
state.audio.alertPrefs.voice='all';
state.audio.volumes.master=0;assert.equal(call(),false);
state.audio.volumes.master=.5;assert.ok(call());
state.paused=true;assert.equal(radio.busy(),false);
state.paused=false;
assert.ok(call());
env.document.hidden=true;
env.document.dispatchEvent(new Event('visibilitychange'));
assert.equal(radio.busy(),false);
assert.equal(call(),false);
env.document.hidden=false;
env.speechSynthesis.speak=()=>{throw Error('Speech unavailable');};
assert.equal(call(),false);
assert.equal(radio.busy(),false);
console.log('PASS ATC local-only voices, pronunciation, queue isolation, volume, alert and pause priority');

// Recorded ramp dialogue has priority even if it starts after the
// synthesizer has accepted a sentence. FX alone need not mute the radio.
env.speechSynthesis.speak=u=>sent.push(u);
state.audio.context={state:'running',currentTime:30};
state.audio.trace=[{kind:'apron-voice',id:'remain',t:29}];
assert.equal(call(),false);
state.audio.context.currentTime=33;
assert.ok(call());
state.audio.trace.push({kind:'apron-fx',id:'pin',t:33});
assert.ok(radio.busy());
state.audio.trace.push({kind:'apron-voice',id:'ready',t:33});
assert.equal(radio.busy(),false,'a late ground clip takes precedence');
state.audio.context.currentTime=37;
for(const s of ['closed','suspended','interrupted']){
  state.audio.context.state=s;
  assert.equal(call(),false);
}
state.audio.context.state='running';
assert.ok(call());
radio.stop();
console.log('PASS recorded ramp priority and inactive audio contexts');
