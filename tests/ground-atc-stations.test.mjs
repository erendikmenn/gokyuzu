// Verify pilot station matching and the optional bank deadline against the radio planner.
import assert from 'node:assert/strict';
import {assembleSpeech,planSpeech,loadBank} from '../src/audio/atc-bank.js';
import {speakable,createATCRadio,spokenStations} from '../src/audio/atc-radio.js';
import {cues as words} from '../src/audio/atc-pilot-bank.js';
import {cues as sides} from '../src/audio/atc-pilot-parallel-bank.js';
import {cues as finals} from '../src/audio/atc-pilot-landing-bank.js';

const ctx={createBuffer(ch,n){assert.equal(ch,1);const buf=new Float32Array(n);return {getChannelData:()=>buf};}};
const calls=[];
const radio=createATCRadio({audio:{input:{},context:ctx}},
  {atob,setTimeout,OfflineAudioContext:class {}},(role,env,text,address)=>calls.push({role,text,address}));
for(const role of ['Ground','Tower']){
  const {cues,mp3}=await import('../src/audio/atc-pilot-'+role.toLowerCase()+'-stations.js');
  const stations=Object.keys(spokenStations);
  assert.equal(Object.keys(cues).length,stations.length);
  assert.ok(stations.length>=22);
  let end=0;
  for(const code of stations){
    const line=code+' '+role+', Turkish 350 Heavy, '+(role==='Tower'?'on final, runway 07C.':'clear of runway 27L.');
    radio.warm('Pilot',line);
    const text=speakable(line);
    assert.deepEqual(calls.pop(),{role:'Pilot',text,address:role});
    const part=text.split(',')[0].toLowerCase();
    const [p,n]=cues[part];
    assert.ok(p>end && n>6000,code);
    end=p+n;
    const plan=planSpeech(text,words,sides,0,finals,cues);
    assert.deepEqual(plan.parts.filter(c=>c.named).map(c=>[c.p,c.n]),[[p,n]]);
    assert.ok(plan.parts.at(0).named && plan.parts.some(c=>c.extra));
    assert.equal(plan.parts.some(c=>c.landing),role==='Tower');
    const fallback=planSpeech(text,words,sides,0,finals);
    assert.ok(fallback && !fallback.parts.some(c=>c.named));
    const inside=planSpeech('Wilco '+part,words,sides,0,finals,cues);
    assert.ok(!inside?.parts.some(c=>c.named));
    const pcm=new Float32Array(p+n);
    pcm[p]=.25;pcm[p+n-1]=-.75;
    const track=assembleSpeech(ctx,part,{cues:words,named:{cues,pcm,offset:0}});
    assert.deepEqual([...track.getChannelData(0)].filter(x=>x),[.25,-.75]);
  }
  assert.ok(Math.abs(Buffer.from(mp3,'base64').length/7000-end/24000)<.25);
}
for(const [role,text] of [['Tower','EDDF Tower, roger.'],['Pilot','TSTT Tower, Irtifa 320.'],
  ['Pilot','New EDDF Ground, Irtifa 320.'],['Pilot','Gatwick Tower, Irtifa 737.']]){
  radio.warm(role,text);
  assert.equal(calls.pop().address,undefined);
}
radio.warm('Pilot','Wilco, EGKK Tower, Irtifa 1.');
assert.equal(calls.pop().address,'Tower');
console.log('PASS named pilot addresses, whole clauses, lazy roles, parallel runway, fallback, and cue source');

// A slow optional station bank must not consume another 420 ms after
// a slow core bank already used most of the 1700 ms speech deadline.
let expire;
const env={
  atob,
  setTimeout(fn,ms){assert.equal(ms,420);expire=fn;return 1;},
  clearTimeout(id){assert.equal(id,1);},
  OfflineAudioContext:class {
    async decodeAudioData(bytes){
      if(bytes.byteLength<500000)return new Promise(()=>{});
      const pcm=new Float32Array(8000000);
      pcm[1201]=.25;
      return {sampleRate:24000,numberOfChannels:1,getChannelData:()=>pcm};
    }
  }
};
const pending=loadBank('Pilot',env,speakable('EGKK Ground, Irtifa 320.'),'Ground');
assert.equal(typeof expire,'function','start optional clock concurrently with mandatory banks');
expire();
const fallback=await pending;
assert.ok(fallback && !fallback.named);
assert.ok(planSpeech(speakable('EGKK Ground, Irtifa 320.'),fallback.cues));
console.log('PASS parallel fallback clock, delayed pilot bank and stalled station bank');
