import assert from 'node:assert/strict';
import { createATCRadio, speakable } from '../src/audio/atc-radio.js';
import { createApronMix } from '../src/audio/apron.js';
import { cues, mp3 } from '../src/audio/apron-clips.js';
import { createGroundATC } from '../src/ground/atc.js';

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

// A controller error after onstart is not permission to read back an
// incomplete instruction. The pilot can request it again from the panel.
for(const [phase,action] of [['route','autoTaxi'],['holdShort','lineUp']]){
  const trip={phase,departure:{airport:'EDDF',ident:'36'}};
  const atc=createGroundATC(state,radio);
  function request(){
    atc.intercept(trip,'atc');
    const pilot=sent.at(-1);
    pilot.onstart();pilot.onend();
    atc.update(trip,2);
    assert.equal(trip.atc.stage,'receiving');
    assert.equal(sent.at(-1).text,speakable(trip.atc.instruction));
    return sent.at(-1);
  }
  const cut=request();
  cut.onstart();cut.onerror();
  atc.update(trip,2);
  assert.equal(trip.atc.stage,'idle','an interrupted '+trip.atc.role+' instruction cannot enable readback');
  atc.intercept(trip,'atc-readback');
  assert.ok(atc.intercept(trip,action) && sent.at(-1)===cut);
  const stuck=request(),before=cancelled;
  stuck.onstart();
  atc.update(trip,17.9);
  assert.ok(radio.speaking() && trip.atc.stage==='receiving');
  atc.update(trip,.1);
  assert.equal(cancelled,before+1);
  assert.equal(trip.atc.stage,'idle','a timed-out '+trip.atc.role+' instruction needs a new request');
  atc.intercept(trip,'atc-readback');
  assert.ok(!trip.atc.cleared && atc.intercept(trip,action) && sent.at(-1)===stuck);
  const fresh=request();
  fresh.onstart();fresh.onend();
  atc.update(trip,2);
  assert.equal(trip.atc.stage,'reply');
  for(const signal of ['onerror','onend']){
    atc.intercept(trip,'atc-readback');
    const pilot=sent.at(-1);
    assert.equal(pilot.text,speakable(trip.atc.readback));
    pilot.onstart();pilot[signal]();
    atc.update(trip,2);
    assert.equal(atc.intercept(trip,action),signal==='onerror');
    assert.equal(trip.atc.stage,signal==='onerror'?'reply':'clear');
  }
  atc.reset();
}
console.log('PASS Ground and Tower voice failures require a fresh instruction or pilot acknowledgement');

// Reproduce an immediate click on the pushback request. The real apron
// scheduler starts its recorded voice only *after* the pin cue, when the
// pilot's button has already been pressed. Both audio APIs remain mocks.
await import('./small-audio.mjs');
{
  const {createAudioSystem}=await import('../src/audio/index.js');
  const mix=createAudioSystem({settings:false});
  const hot=createATCRadio({audio:mix},env);
  const fail=()=>assert.fail('radio must not allocate per-frame settings snapshots');
  Object.defineProperties(mix,{volumes:{get:fail},alertPrefs:{get:fail}});
  mix.setVolumes({master:.8,voice:.6});
  assert.ok(hot.play('Pilot','Test.'));
  assert.equal(sent.at(-1).volume,.85*(.8*.6)**2);
  for(let i=0;i<900;i++)assert.ok(hot.busy());
  mix.setAlertPrefs({voice:'critical'});
  assert.equal(hot.busy(),false);
  assert.equal(hot.play('Pilot','Test.'),false);
  mix.setAlertPrefs({voice:'all'});
  assert.ok(hot.play('Pilot','Test.'));
  mix.setVolumes({voice:0});
  assert.equal(hot.busy(),false);
}
const clock=new AudioContext(),trace=[],heard=[];
const game={def:{id:'a350'},audio:{context:clock,trace}};
const mix=createApronMix(clock,clock.destination,(kind,id)=>trace.push({kind,id,t:clock.currentTime}),
  async()=>({cues,mp3}));
env.speechSynthesis.speak=u=>{heard.push({line:u.text,t:clock.currentTime});u.onend();};
const tower=createGroundATC(game,createATCRadio(game,env));
const t={phase:'disconnect',icao:'LTFM',stop:{ref:'D16'},path:{exit:{x:0,z:0,h:90}},dock:0,progress:0};
const sound=()=>mix.update(t,true,false,{voice:1,ambient:1},true,false,{onGround:true});
sound();await new Promise(resolve=>setImmediate(resolve));
t.phase='push';
tower.update(t,0);sound();
tower.intercept(t,'atc');
for(let i=0;i<200 && !t.atc.cleared;i++){
  clock.currentTime+=.05;
  tower.update(t,.05);sound();
  if(t.atc.stage==='reply')tower.intercept(t,'atc-readback');
}
assert.ok(t.atc.cleared);
assert.deepEqual(trace.map(e=>e.id),['pin','ready']);
assert.ok(trace[1].t>=.24 && heard[0].t>trace[1].t+cues.ready[1]+.13);
assert.deepEqual(heard.map(e=>e.line),[t.atc.request,t.atc.instruction,t.atc.readback].map(speakable));
tower.reset();mix.reset();
console.log('PASS delayed ready clip and all three dynamic pushback lines in sequence');
