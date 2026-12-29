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
      log.clips.push({start:t,wall:t*1000,state:'running',rms:.03});
    }else{
      log.audio.push({id,t,kind:'atc-',cut});
      log.clips.at(-1).end=t;
    }
  }};
  const state={view,audio,world:{runways}};
  let now=0,last=0,timer,visible;
  const env={atob,OfflineAudioContext:class {},
    setTimeout(fn,ms){timer={fn,ms};return 1;},clearTimeout(){timer=null;}};
  function expire(ms){
    assert.equal(timer?.ms,ms);
    timer.fn();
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
      wall:now,context:context.currentTime,t:now/1000+1200});
  });
  function elapse(ms){
    now+=ms;
    context.currentTime=now/1000;
  }
  function frame(ms){
    elapse(ms);
    atc.update(trip,(now-last)/1000);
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
  return {atc,view,audio,radio,env,log,elapse,frame,tick,expire,next,finish,complete,verify,
    get visible(){return visible?.line;}};
}

// Cut the pilot readback, then place the next request 11.8 s after the cut.
// One longer frame spans the release of the opening pause.
for(const [delay,stage] of [[400],[200],[100],[400,'between'],[200,'between'],[230,'assemble']]){
  const g=game();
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
  g.frame(100);
  const retry=g.next();
  assert.equal(Math.round((g.audio.context.currentTime-cut.t)*1000),11800);
  if(stage==='assemble'){
    g.tick(150);
    const ctx=g.audio.context,create=ctx.createBuffer;
    ctx.createBuffer=function(...args){
      ctx.createBuffer=create;
      g.elapse(delay-150);
      return create.apply(ctx,args);
    };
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
  g.env.SpeechSynthesisUtterance=class {};
  g.env.speechSynthesis={getVoices:()=>[{lang:'en-US',localService:true}],
    speak(u){utterance=u;},cancel(){}};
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
  g.env.SpeechSynthesisUtterance=class {};
  g.env.speechSynthesis={getVoices:()=>[{lang:'en-US',localService:true}],
    speak(u){queue.push(u);},cancel(){}};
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
