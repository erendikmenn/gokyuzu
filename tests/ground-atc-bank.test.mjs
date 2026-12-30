import assert from 'node:assert/strict';
import { planSpeech,assembleSpeech } from '../src/audio/atc-bank.js';
import { speakable,createATCRadio } from '../src/audio/atc-radio.js';
import { createGroundATC } from '../src/ground/atc.js';

const sets={},sides={};
for(const role of ['Pilot','Ground','Tower']){
 for(const side of [false,true]){
  const {cues,mp3}=await import('../src/audio/atc-'+role.toLowerCase()+(side?'-parallel':'')+'-bank.js');
  let end=3600;
  for(const [pos,duration] of Object.values(cues)){
    assert.ok(pos>end && duration>=3600);
    end=pos+duration;
  }
  // 56 kbps, excluding the short encoder guard.
  assert.ok(Math.abs(Buffer.from(mp3,'base64').length/7000-end/24000)<.25);
  (side?sides:sets)[role]=cues;
 }
 assert.equal(Object.keys(sides[role]).length,108);
 const ids=[0,1,2].map(i=>planSpeech(speakable('Turkish 350 Heavy.'),sets[role],null,i).parts[0].p);
 assert.equal(new Set(ids).size,3);
 if(role!=='Tower'){
   for(const ref of ['D16','A7','E42','A38','53','6','B47','511','417','14','B22']){
     const line=speakable('taxi to stand '+ref);
     assert.equal(planSpeech(line,sets[role]).parts.length,1,role+' '+ref);
     if(role==='Pilot')assert.equal(planSpeech('request '+line,sets[role]).parts.length,1);
   }
 }
}
const state={def:{},view:{spec:{}},world:{}};
const atc=createGroundATC(state,{stop(){}});
let calls=0,maximum=0;
const check=(role,line)=>{
  const plan=planSpeech(speakable(line),sets[role]);
  assert.ok(plan,role+' '+line);
  const smooth=planSpeech(speakable(line),sets[role],sides[role]);
  assert.ok(smooth,role+' '+line);
  assert.equal(smooth.parts.filter(p=>p.extra).length,(line.match(/\brunway \d{2}[LRC]\b/gi)||[]).length,line);
  maximum=Math.max(maximum,smooth.length/24000);
  maximum=Math.max(maximum,plan.length/24000);
  calls++;
};
for(const id of ['a350','a320neo','b737','prop']){
  state.def.id=id;
  for(const airport of ['LTFM','LTBA','LTFJ','KSFO','KOAK','KJFK','LFPG','EGLL','SBGR','LFPO','RJTT','EGCC','ZBAA','SBGL','KLAX','FAOR','YSSY']){
    for(const [ident,ref] of [['06R','D16'],['19L','A7'],['28C','14'],['01','E42'],['35R','1'],['07','C']]){
      const r={airport,ident};
      const t={icao:airport,stop:{ref},departure:r,path:{exit:{x:0,z:0,h:315}},lane:{inbound:true,turn:'left',end:r}};
      for(const phase of ['push','route','holdShort','ready','inbound','vacate','cross']){
        t.phase=phase;
        for(const restricted of [false,true]){
          t.leg={phase,strip:r,short:restricted?{ident:'09R'}:null,
            via:restricted?[{ident:'01R'},{ident:'19L'}]:null,clearOf:restricted?r:null};
          atc.update(t,0);
          check('Pilot',t.atc.request);
          check(t.atc.role,t.atc.instruction);
          check('Pilot',t.atc.readback);
        }
      }
    }
  }
}
for(let n=1;n<=36;n++)for(const suffix of ['L','C','R','']){
  const r='runway '+String(n).padStart(2,'0')+suffix;
  check('Pilot','Wilco, FAOR Tower, Irtifa 1.');
  check('Pilot','Kennedy Tower, Turkish 350 Heavy, airborne, '+r+'.');
  check('Tower','Turkish 350 Heavy, '+r+', slow to taxi speed. Report ready to vacate.');
  check('Tower','Irtifa 737, contact Departure. Good day.');
  check('Ground','Irtifa 320, parking position Z9 assigned. Hold short of all runways.');
  check('Ground','Irtifa 320, taxi to and hold short of '+r+'.');
}
assert.equal(planSpeech('runway foobar',sets.Tower),null);
assert.equal(planSpeech('constructor',sets.Tower),null);
assert.equal(planSpeech('cross runway '.repeat(99),sets.Tower),null);
const samples=new Float32Array(300);
samples.set([.25,.5],47);
const ctx={createBuffer(c,n){assert.equal(c,1);const buf=new Float32Array(n);return {getChannelData:()=>buf};}};
const track=assembleSpeech(ctx,'take, take.',{cues:{take:[40,2]},pcm:samples,offset:7});
assert.deepEqual([...track.getChannelData(0)].filter(x=>x),[.25,.5,.25,.5]);
const take=assembleSpeech(ctx,'take, one two right, take.',{
  cues:{take:[40,2]},pcm:samples,offset:7,
  extra:{cues:{'one two right':[1,2]},pcm:Float32Array.of(0,0,.75,1),offset:1}});
assert.deepEqual([...take.getChannelData(0)].filter(x=>x),[.25,.5,.75,1,.25,.5]);
console.log('PASS',calls,'recorded lines with real game templates, longest',maximum.toFixed(2),'seconds');

let timer=null,resolve,events=0;
const env={atob,OfflineAudioContext:class {},setTimeout(f){timer=f;return 1;},clearTimeout(){timer=null;},
  speechSynthesis:{getVoices:()=>[{lang:'en-US',localService:true}],speak(u){events++;u.onend();}},
  SpeechSynthesisUtterance:class {}};
const active={audio:{input:{},context:ctx}};
const radio=createATCRadio(active,env,()=>new Promise(r=>{resolve=r;}));
const play=()=>radio.play('Pilot','ready to taxi.');
play();
assert.ok(radio.busy());
assert.equal(play(),false);
const old=resolve;
radio.stop();
assert.ok(!timer && !radio.busy());
play();old(null);await Promise.resolve();
assert.equal(events,0);assert.ok(radio.busy());
active.paused=true;
resolve(null);await Promise.resolve();
assert.equal(events,0);assert.ok(!radio.busy());
active.paused=false;
play();timer();
resolve(null);await Promise.resolve();
assert.equal(events,1);
assert.ok(!radio.busy());
console.log('PASS stale bank, muted pending decode and single bounded local fallback');
// A new approach can be selected while the old audio promise resolves.
// Guard both decoded playback and the local fallback between frames.
let selected=true;
const liveRunway=()=>selected;
assert.ok(radio.play('Pilot','ready to taxi.',liveRunway));
selected=false;resolve(null);await Promise.resolve();
assert.equal(events,1);
assert.ok(!radio.busy());
selected=true;
assert.ok(radio.play('Pilot','ready to taxi.',liveRunway));
selected=false;timer();
assert.equal(events,1);
assert.ok(!radio.busy());
console.log('PASS stale runway silence during decode and fallback');
// A caption-only platform keeps a bounded window for the same decode.
// A new alert still cancels it before the next voice is started.
const clock=[];
const none={...env,speechSynthesis:null,setTimeout(f,ms){clock.push(ms);timer=f;return 1;}};
const pendingRadio=createATCRadio(active,none,()=>new Promise(ok=>{resolve=ok;}));
let interruptions=0;
const interrupted=()=>{interruptions++;};
pendingRadio.play('Pilot','ready to taxi.',undefined,interrupted);
timer();
assert.deepEqual(clock,[1700,650]);
assert.ok(pendingRadio.pending());
active.audio.alertActive=true;
assert.ok(pendingRadio.pending());
assert.ok(!pendingRadio.busy());
assert.ok(!pendingRadio.pending());
assert.equal(interruptions,1,'report an alert as a cancellation even between flight updates');
active.audio.alertActive=false;
resolve(null);await Promise.resolve();
pendingRadio.play('Pilot','ready to taxi.',undefined,interrupted);
timer();timer();
assert.ok(!pendingRadio.pending());
resolve(null);await Promise.resolve();
pendingRadio.play('Pilot','ready to taxi.',undefined,interrupted);
resolve(null);await Promise.resolve();
assert.equal(interruptions,1,'caption-only fallback must not loop as an interrupted call');
console.log('PASS missing English voice, bounded late decode and urgent interruption');
