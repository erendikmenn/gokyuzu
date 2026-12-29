// Drive the real final watch and radio with a deferred bank and a CPU-only audio clock.
import assert from 'node:assert/strict';
import { sources } from './small-audio.mjs';
import { createATCRadio, speakable } from '../src/audio/atc-radio.js';
import { createGroundATC } from '../src/ground/atc.js';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { radioTiming } from '../tools/qa/radio-timing.mjs';

const arrival={to:'EDDF',aircraft:'a350',runway:'36'};
const lines=[
  'EDDF Tower, Turkish 350 Heavy, on final, runway 36.',
  'Turkish 350 Heavy, runway 36, cleared to land.',
  'Cleared to land, runway 36, Turkish 350 Heavy.',
];
function game(trip=null){
  const runways={airports:[{icao:'EDDF',runways:[{width:45,ends:[
    {ident:'36',x:0,z:0,headingTrue:0},{ident:'18',x:0,z:-3500,headingTrue:180},
  ]}]}]};
  const [rw]=runwayEnds(runways);
  const altitude=approachGeometry(rw,0,9600).gsAlt;
  const view={spec:{id:'a350'},position:{x:0,z:9600},altitude,agl:altitude,groundSpeed:75,
    heading:0,roll:0,resets:1,gearHandleDown:true,onGround:!!trip,verticalSpeed:-4,
    autopilot:{on:true,mode:'LOC G/S',approachRunway:rw.name}};
  const context=new AudioContext(), log={radio:[],audio:[],clips:[]};
  const audio={context,input:{},radioEvent(id,{duration,cut}){
    const t=context.currentTime;
    if(duration){
      log.audio.push({id,t,kind:'atc',duration,clip:log.clips.length});
      log.clips.push({start:t,wall:now,state:context.state,rms:.03});
    }else{
      log.audio.push({id,t,kind:'atc-',cut});
      log.clips.at(-1).end=t;
    }
  }};
  const state={view,audio,world:{runways}};
  let now=0,last=0,sim=0,audioMs=0,timer,visible;
  const env={atob,OfflineAudioContext:class {},
    setTimeout(fn,ms){timer={fn,ms};return 1;},clearTimeout(){timer=null;}};
  function expire(ms){
    assert.equal(timer?.ms,ms);
    timer.fn();
  }
  function localVoice(speak){
    env.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
    env.speechSynthesis={getVoices:()=>[{lang:'en-US',localService:true}],speak,cancel(){}};
  }
  const requests=[];
  const radio=createATCRadio(state,env,(role,_,spoken)=>new Promise((resolve,reject)=>{
    // A synthetic cue for each clause still uses assembleSpeech and transmit.
    const cues={};
    for(const clause of spoken.toLowerCase().split(/[,.]/))cues[clause.trim()]=[0,24000];
    requests.push({role,spoken,reject,async decode(){
      resolve({cues,pcm:new Float32Array(24000),offset:0});
      await Promise.resolve();
    }});
  }));
  const atc=createGroundATC(state,{...radio,warm:undefined},row=>{
    visible=row;
    if(row)log.radio.push({speaker:row.role,line:row.line,status:'flight',rate:1,agl:altitude,
      wall:now,context:context.currentTime,t:sim/1000+1200});
  });
  function elapse(ms){
    now+=ms;
    if(context.state==='running')audioMs+=ms;
    context.currentTime=audioMs/1000;
  }
  function frame(ms){
    elapse(ms);
    // main.js caps a simulation frame at 100 ms, not the audio clock.
    const dt=state.paused || state.halted ? 0 : Math.min(100,now-last);
    sim+=dt;
    atc.update(trip,dt/1000);
    last=now;
  }
  function tick(ms){
    for(let i=0;i<ms;i+=50)frame(50);
  }
  function next(){
    for(let i=0;i<500 && !requests.length;i++)frame(50);
    assert.equal(requests.length,1,'expected one outstanding decode');
    return requests.shift();
  }
  function duringAssembly(fn){
    const create=context.createBuffer;
    context.createBuffer=function(...args){
      context.createBuffer=create;
      fn();
      return create.apply(this,args);
    };
  }
  function finish(){
    assert.ok(radio.speaking(),'a recorded source must have started');
    const source=sources.findLast(s=>!s.loop);
    tick(source.buffer.duration*1000);
    source.onended();
    assert.ok(!radio.pending());
  }
  async function complete(count){
    for(let i=0;i<count;i++){
      await next().decode();
      finish();
    }
  }
  function verify(expected=lines){
    tick(25000);
    assert.deepEqual(log.radio.map(r=>r.line),expected);
    assert.deepEqual(radioTiming(log,{arrival}).issues,[]);
    assert.equal(requests.length,0);
    assert.ok(!radio.pending() && !timer);
  }
  return {state,atc,view,audio,radio,env,log,elapse,frame,tick,expire,localVoice,next,duringAssembly,finish,complete,verify,
    get visible(){return visible?.line;}};
}

// Cut the readback, then span the release of the opening pause with
// one frame. A 100 ms frame puts the request 11.8 s after the cut.
async function prepareRetry(g){
  await g.complete(2);
  await g.next().decode();
  g.tick(400);
  g.audio.alertActive=true;
  g.frame(50);
  const cut=g.log.audio.at(-1);
  assert.equal(cut.cut,true);
  g.tick(8850);
  g.audio.alertActive=false;
  g.tick(2850);
  return cut;
}
for(const [delay,stage] of [[400],[200],[100],[400,'between'],[200,'between'],[230,'assemble']]){
  const g=game();
  const cut=await prepareRetry(g);
  g.frame(100);
  const retry=g.next();
  assert.equal(Math.round((g.audio.context.currentTime-cut.t)*1000),11800);
  assert.equal(retry.spoken,speakable(lines[2]));
  if(stage==='assemble'){
    g.tick(150);
    g.duringAssembly(()=>g.elapse(delay-150));
  }else if(stage==='between')g.elapse(delay);
  else g.tick(delay);
  if(delay>200){
    await retry.decode();
    assert.equal(g.log.clips.length,3,'do not start an expired readback after decode');
    await g.complete(3);
    g.verify([...lines,...lines]);
  }else{
    await retry.decode();
    g.finish();
    g.verify([...lines,lines[2]]);
  }
}
console.log('PASS delayed pilot readback starts through 12 s, then requires a fresh final');

// A local voice can fail after the pilot heard just part of the clearance.
// Check the next utterance as well as the caption, including a late onend.
{
  const g=game(),queue=[];
  await g.complete(1);
  g.audio.input=null;
  g.localVoice(u=>{queue.push(u);u.onstart();});
  g.tick(500);
  assert.equal(g.visible,lines[1]);
  const stale=queue[0].onend;
  queue[0].onerror();
  g.tick(4000);
  assert.equal(queue[1].text,speakable(lines[1]),'repeat the interrupted Tower clearance before readback');
  stale();
  assert.ok(g.radio.speaking());
  queue[1].onend();
  g.tick(4000);
  assert.equal(queue[2].text,speakable(lines[2]));
  queue[2].onend();
  g.tick(25000);
  assert.deepEqual(g.log.radio.map(r=>r.line),[lines[0],lines[1],lines[1],lines[2]]);
  assert.equal(queue.length,3);
}
console.log('PASS a failed local clearance must finish on retry before the pilot reads it back');

// The local engine can queue in time but signal actual start too late.
for(const delay of [200,200.1]){
  const g=game();
  await prepareRetry(g);
  let voice;
  g.audio.input=null;
  g.localVoice(u=>{voice=u;});
  g.frame(100);
  assert.ok(g.radio.pending() && !g.visible);
  g.elapse(delay);
  voice.onstart();
  if(delay===200){
    g.tick(13000);
    assert.ok(g.radio.speaking() && g.visible===lines[2]);
    voice.onend();
    g.tick(25000);
    assert.deepEqual(g.log.radio.map(r=>r.line),[...lines,lines[2]]);
  }else{
    assert.ok(!g.radio.pending() && !g.visible);
    g.audio.input={};
    await g.complete(3);
    g.verify([...lines,...lines]);
  }
}
console.log('PASS local speech can start at 12 s and finish later, but cannot start at 12.0001 s');

// A blocked main thread can deliver onended after the last PCM sample.
// An alert in the gap before Tower keys up leaves no cut event.
{
  const g=game();
  await g.next().decode();
  const source=sources.findLast(s=>!s.loop);
  g.elapse(source.buffer.duration*1000+900);
  source.onended();
  g.audio.alertActive=true;
  g.tick(11700);
  g.audio.alertActive=false;
  await g.next().decode();
  assert.equal(g.visible,lines[0],'time silence from the last sample, not the delayed onended');
  g.finish();
  await g.complete(2);
  g.verify([lines[0],...lines]);
}

// Lose 800 ms before the update, while checking the apron, or while
// checking the gain just before play. Never publish a stale caption.
for(const stall of ['frame','trace','radioVoiceGain']){
  const g=game();
  const cut=await prepareRetry(g);
  if(stall!=='frame')Object.defineProperty(g.audio,stall,{configurable:true,get(){
    delete g.audio[stall];
    g.elapse(800);
  }});
  g.frame(stall==='frame'?900:100);
  assert.equal(Math.round((g.audio.context.currentTime-cut.t)*1000),12600);
  assert.ok(!g.radio.pending() && !g.visible,'expired readback during '+stall);
  await g.next().decode();
  assert.equal(g.visible,lines[0],'12.6 s of silence (11.8 s simulated) requires a fresh pilot call');
  g.finish();
  await g.complete(2);
  g.verify([...lines,...lines]);
}
console.log('PASS a 900 ms audio frame with 100 ms simulated cannot revive a stale readback');

// A suspended audio clock cannot age a cut. This also covers a running
// simulation with an alert holding the channel until the device resumes.
for(const flag of ['paused','halted','alertActive']){
  const g=game();
  await g.complete(2);
  await g.next().decode();
  g.tick(400);
  const hold=flag==='alertActive'?g.audio:g.state;
  g.audio.context.state='suspended';
  hold[flag]=true;
  g.tick(20000);
  assert.equal(g.log.audio.at(-1).cut,true);
  hold[flag]=false;
  g.audio.context.state='running';
  await g.complete(1);
  g.verify([...lines,lines[2]]);
}
for(const silent of ['muted','suspended','absent','startup error']){
  const g=game();
  if(silent==='muted')g.audio.muted=true;
  if(silent==='suspended')g.audio.context.state='suspended';
  if(silent==='absent')g.state.audio=null;
  if(silent==='startup error'){g.audio.input=null;g.localVoice(u=>u.onerror());}
  g.tick(30000);
  assert.deepEqual(g.log.radio.map(r=>r.line),lines);
  assert.equal(g.log.clips.length,0);
  assert.ok(!g.radio.pending() && !g.visible);
}
{
  const g=game();
  g.audio.alertActive=true;
  g.tick(15000);
  assert.deepEqual(g.log.radio,[]);
  g.audio.alertActive=false;
  await g.complete(3);
  g.verify();
}
console.log('PASS frozen clocks, silent device captions and a long wait for the first transmission');

// A second cancellation at 11.8 s must not buy another 12 s.
for(const cause of ['bank','apron','apron during assembly']){
  const g=game();
  await prepareRetry(g);
  g.frame(100);
  const pending=g.next();
  const apron=()=>{g.audio.trace=[{kind:'apron-voice',t:g.audio.context.currentTime}];};
  if(cause==='bank')g.view.roll=15;
  else if(cause==='apron')apron();
  else g.duringAssembly(apron);
  await pending.decode();
  assert.ok(!g.radio.pending(),cause);
  g.frame(50);
  g.view.roll=0;
  await g.complete(3);
  assert.equal(g.log.audio.filter(a=>a.cut).length,1);
  g.verify([...lines,...lines]);
}
console.log('PASS bank and apron priority during decode preserve the last actual source stop');

for(const betweenFrames of [false,true]){
  const g=game();
  const first=g.next();
  g.view.roll=betweenFrames?-15:16;
  if(!betweenFrames)g.tick(100);
  await first.decode();
  assert.equal(g.log.clips.length,0,'do not key a new source while banking');
  g.tick(200);
  assert.deepEqual(g.log.radio,[],'do not advertise a cancelled decode as a transmission');
  g.view.roll=0;
  await g.complete(3);
  g.verify();
}
console.log('PASS early bank cancels the pending caption and voice before a clean recapture');

// Even a source cut on the first update after decode is a real transmission.
for(let turn=0;turn<3;turn++){
  const g=game();
  await g.complete(turn);
  await g.next().decode();
  g.audio.alertActive=true;
  g.tick(200);
  g.audio.alertActive=false;
  await g.complete(3-turn);
  g.verify([...lines.slice(0,turn+1),...lines.slice(turn)]);
}
console.log('PASS an immediate alert retries just the interrupted pilot or Tower transmission');

// The second alert can cancel a pending retry without another source cut.
// An alert before the original buffer starts leaves no cut in the trace at all.
for(const turn of [1,2]){
  for(const twice of [false,true]){
    const g=game();
    await g.complete(turn);
    if(twice){
      await g.next().decode();
      g.tick(400);
      g.audio.alertActive=true;
      g.tick(200);
      g.audio.alertActive=false;
    }
    const pending=g.next();
    g.tick(100);
    g.audio.alertActive=true;
    await pending.decode();
    g.tick(twice?8750:13000);
    g.audio.alertActive=false;
    await g.complete(3);
    assert.equal(g.log.audio.filter(e=>e.cut).length,Number(twice));
    g.verify([...lines.slice(0,turn+Number(twice)),...lines]);
  }
}
console.log('PASS silent withdrawal and second alert preserve the original silence budget');

// A retry that actually started and was stopped between
// updates has its own cut time, even if no update sampled it speaking.
{
  const g=game();
  await g.complete(2);
  await g.next().decode();
  g.tick(400);
  g.audio.alertActive=true;
  g.tick(8800);
  g.audio.alertActive=false;
  await g.next().decode();
  g.radio.stop();
  await g.complete(1);
  g.verify([...lines,lines[2],lines[2]]);
}

// Selection can change before a frame. A late promise after reset must
// neither display its old caption nor release the next pilot's call.
{
  const g=game();
  await g.complete(1);
  const tower=g.next();
  g.view.autopilot.approachRunway='EDDF 18';
  await tower.decode();
  g.tick(5000);
  assert.equal(g.log.clips.length,1);
  assert.deepEqual(g.log.radio.map(r=>r.line),[lines[0]]);
  assert.ok(!g.radio.pending());
}
{
  const g=game();
  const cancelled=g.next();
  g.atc.reset();
  const fresh=g.next();
  await cancelled.decode();
  assert.ok(g.radio.busy() && !g.radio.speaking());
  assert.equal(g.log.radio.length,0);
  await fresh.decode();
  g.finish();
  await g.complete(2);
  g.verify();
}
console.log('PASS selected runway and reset invalidate pending sources and captions');

// The final 650 ms without an English voice is still cancellable. When it
// expires normally, allow the full caption reading time without retrying.
for(const interrupted of [false,true]){
  const g=game();
  await g.complete(2);
  const pending=g.next();
  g.tick(1700);g.expire(1700);
  g.tick(600);g.elapse(50);
  assert.equal(g.log.radio.length,2);
  g.audio.alertActive=interrupted;
  g.expire(650);
  g.frame(0);
  await pending.decode();
  assert.equal(g.log.clips.length,2);
  if(interrupted){
    assert.equal(g.log.radio.length,2,'no readback caption during an alert');
    g.audio.alertActive=false;
    await g.complete(1);
    g.verify();
  }else{
    g.tick(3350);
    assert.equal(g.visible,lines[2]);
    g.tick(100);
    assert.equal(g.visible,undefined);
    g.tick(25000);
    assert.deepEqual(g.log.radio.map(r=>r.line),lines);
    assert.ok(!g.radio.pending());
  }
}
console.log('PASS cancellation at the late decode deadline and single caption-only fallback');

// Accepting a local utterance does not mean that the engine has started it.
for(const signal of ['onstart','onerror']){
  const g=game();
  let utterance;
  g.localVoice(u=>{utterance=u;});
  const pending=g.next();
  g.tick(1700);g.expire(1700);
  assert.ok(g.radio.busy() && !g.radio.speaking());
  assert.equal(g.log.radio.length,0);
  const stale=utterance.onstart;
  g.audio.alertActive=true;
  utterance[signal]();
  g.frame(50);
  assert.equal(g.log.radio.length,0,'no caption from a local voice cancelled before start');
  g.audio.alertActive=false;
  g.env.speechSynthesis=null;
  const fresh=g.next();
  stale();
  await pending.decode();
  assert.ok(g.radio.busy() && !g.radio.speaking());
  g.tick(1700);g.expire(1700);
  g.tick(600);
  await fresh.decode();
  g.finish();
  await g.complete(2);
  g.verify();
}
console.log('PASS local start and error priority, stale signals and late recorded retry');

// A local engine may accept text but never dispatch a single event.
// A late start after the caption-only fallback cannot seize the channel.
for(const starts of [false,true]){
  const g=game();
  const queue=[];
  g.localVoice(u=>queue.push(u));
  const bank=g.next();
  g.tick(1700);g.expire(1700);
  g.audio.input=null;
  const start=queue[0].onstart;
  assert.equal(g.visible,undefined);
  if(starts)start();
  bank.reject(new Error('late bank failure'));
  await Promise.resolve();await Promise.resolve();
  assert.equal(queue.length,1,'a late failure must not enqueue the fallback twice');
  if(starts){
    g.tick(5000);
    assert.ok(g.radio.speaking() && g.visible===lines[0]);
    queue[0].onend();
  }else{
    g.tick(2400);
    assert.equal(g.visible,lines[0]);
    start();
    assert.ok(!g.radio.busy());
  }
  g.tick(30000);
  assert.deepEqual(g.log.radio.map(r=>r.line),lines);
  assert.equal(queue.length,3);
  assert.ok(!g.radio.pending());
}
console.log('PASS unresponsive synthesis falls back to captions while started speech can finish');

// A silent ground exchange can use captions. Once a readback starts,
// losing its end event requires the pilot to repeat it explicitly.
for(const starts of [false,true]){
  const trip={phase:'route',departure:{airport:'EDDF',ident:'36'}};
  const g=game(trip);
  let voice;
  g.audio.input=null;
  g.localVoice(u=>{voice=u;});
  g.atc.intercept(trip,'atc');
  g.tick(18000);
  assert.equal(trip.atc.stage,'receiving');
  g.tick(18000);
  assert.equal(trip.atc.stage,'reply');
  g.atc.intercept(trip,'atc-readback');
  const lateEnd=voice.onend;
  if(starts)voice.onstart();
  g.tick(17950);
  assert.ok(g.radio.pending() && g.atc.intercept(trip,'autoTaxi'));
  g.tick(50);
  assert.ok(!g.radio.pending());
  assert.equal(trip.atc.stage,starts?'reply':'clear');
  if(starts){
    g.tick(2000);
    assert.ok(!trip.atc.cleared && g.atc.intercept(trip,'autoTaxi'));
    g.atc.intercept(trip,'atc-readback');
    assert.equal(voice.text,speakable(trip.atc.readback));
    voice.onstart();lateEnd();
    assert.ok(g.radio.speaking());
    voice.onend();g.tick(1500);
  }
  assert.ok(trip.atc.cleared && !g.atc.intercept(trip,'autoTaxi'));
}
console.log('PASS only a never-started readback can time out as a caption');

// No controller should answer a cut pilot request. After a new request,
// late callbacks from the first one cannot end the second transmission.
{
  const trip={phase:'route',departure:{airport:'EDDF',ident:'36'}};
  const g=game(trip),queue=[];
  g.audio.input=null;
  g.localVoice(u=>queue.push(u));
  g.atc.intercept(trip,'atc');
  const lateEnd=queue[0].onend;
  queue[0].onstart();
  g.tick(18000);
  assert.equal(trip.atc.stage,'idle','interrupted pilot request');
  assert.ok(!trip.atc.cleared && g.atc.intercept(trip,'autoTaxi'));
  assert.equal(queue.length,1);
  g.atc.intercept(trip,'atc');
  assert.equal(queue[1].text,queue[0].text);
  queue[1].onstart();lateEnd();
  assert.ok(g.radio.speaking());
  queue[1].onend();g.tick(2050);
  assert.equal(trip.atc.stage,'receiving');
  assert.equal(queue[2].text,speakable(trip.atc.instruction));
}
console.log('PASS no tower answer before a complete pilot request');

// On the ground a pending decode still blocks both a duplicate readback
// and automatic motion until the pilot's separate acknowledgement ends.
{
  const trip={phase:'route',departure:{airport:'EDDF',ident:'36'}};
  const g=game(trip);
  g.atc.intercept(trip,'atc');
  await g.complete(2);
  g.frame(50);
  assert.equal(trip.atc.stage,'reply');
  g.atc.intercept(trip,'atc-readback');
  const readback=g.next();
  assert.equal(readback.role,'Pilot');
  assert.equal(readback.spoken,speakable(trip.atc.readback));
  g.tick(1500);
  g.atc.intercept(trip,'atc-readback');
  assert.equal(trip.atc.stage,'reading');
  assert.ok(g.radio.busy() && !g.radio.speaking() && g.atc.intercept(trip,'autoTaxi'));
  await readback.decode();
  assert.ok(g.atc.intercept(trip,'autoTaxi'));
  g.finish();g.frame(50);
  assert.ok(trip.atc.cleared && !g.atc.intercept(trip,'autoTaxi'));
  assert.equal(trip.phase,'route');
  assert.deepEqual(g.log.audio.filter(e=>e.kind==='atc').map(e=>e.id),['Pilot','Ground','Pilot']);
}
console.log('PASS main taxi readback stays gated during decode and playback');
