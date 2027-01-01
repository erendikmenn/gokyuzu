import assert from 'node:assert/strict';
import { rearmRadio } from '../src/weapons/rearm-radio.js';
import { exchange } from '../src/weapons/rearm-calls.js';
import { readLoad } from '../src/weapons/carry.js';
import { manifest } from '../src/weapons/rearm.js';
import { countOf, stationsOf, storeOf } from '../src/weapons/mounts.js';

const base = {icao:'TEST'};
const order = (id, preset) => ({base,list:manifest(id,readLoad(id,preset))});
function check(o, words, lead = 'inbound') {
  const [pilot, reply] = exchange('request',o,lead === 'park');
  assert.deepEqual(pilot.keys,[lead,o.same ? 'repeat' : 'request',...words.map(k=>'p:'+k)]);
  assert.deepEqual(reply.keys,['readback',...words.map(k=>'g:'+k),'confirm']);
  assert.equal(reply.readback,true);
  assert.equal(pilot.list,o.list);
  assert.equal(reply.list,o.list);
  assert.ok(pilot.text && reply.text);
}
const custom = order('f16','1:aim120c,9:aim120c,2:aim9x,3:mk82,4:tank370');
check(custom,[2,'aim120c',1,'aim9x','and',3,'mk82']);
check(order('f16','3:mk82,4:mk82,6:mk82,7:mk82'),[8,'mk82']);
check(order('f4','hava'),[4,'aim9m','and',4,'aim7']);
check(order('kaan','hgk84'),[4,'hgk84',2,'gokdogan','and',2,'bozdogan']);
check(order('f22','hava'),[2,'aim9x','and',6,'aim120c']);
check(order('f35','gbu12'),[2,'aim9x',2,'gbu12','and',2,'aim120c']);
const o = {...order('f16','hava'),same:true};
for (const lead of ['inbound','park','amend']) {
  check({...o,updated:lead==='amend'},[4,'aim120c','and',2,'aim9x'],lead);
}
for (const stores of [{gun:480,selected:null},{gun:0,selected:{id:'aim9x'}}]) {
  const [request,reply] = exchange('request',o,false,stores);
  const [empty,readback] = exchange('request',o,false,{gun:0,selected:null});
  assert.deepEqual(request.keys,['ops','return',...empty.keys.slice(1)]);
  assert.notEqual(request.text,empty.text);
  assert.deepEqual(reply,readback);
  assert.equal(exchange('request',o,true,stores)[0].keys[0],'park');
  assert.equal(exchange('request',{...o,updated:true},false,stores)[0].keys[0],'amend');
}
assert.deepEqual(exchange('cancel',o).map(t=>t.keys),[['withdraw'],['cancel']]);
console.log('PASS exact readback, asymmetric stations, triple racks, tanks, same, updated, parked and cancelled calls');

// Exercise every reachable quantity for both voices. Any missing clip must fail here
// when the aircraft catalog or a station's capacity changes.
const quiet = rearmRadio({muted:true},()=>{});
quiet.play(exchange('request',o,false,{gun:480}));
quiet.update(30);
quiet.update(30);
assert.equal(quiet.active,false);
const weapons = new Set();
for (const jet of ['f16','f4','kaan','f22','f35']) {
  const stations = stationsOf(jet);
  for (const id of new Set(stations.flatMap(s=>s.takes))) {
    if (storeOf(id).fuelKg) continue;
    weapons.add(id);
    const counts = new Set([0]);
    for (const s of stations.filter(s=>s.takes.includes(id))) {
      for (const count of [...counts]) counts.add(count + countOf(s,id));
    }
    counts.delete(0);
    for (const count of counts) {
      const single = {base,list:[{id,count}]};
      check(single,[count,id]);
      quiet.play(exchange('request',single));
      quiet.update(30);
      quiet.update(30);
      assert.equal(quiet.active,false);
    }
  }
}
console.log('PASS pilot and ground recordings cover all counts for',weapons.size,'weapon types');

const silentMarks = [];
const muted = rearmRadio({muted:true}, t=>i=>silentMarks.push([t.role,i]));
muted.play(exchange('request',custom));
muted.update(1);
assert.deepEqual(silentMarks,[]);
while (muted.active) muted.update(.2);
assert.deepEqual(silentMarks,[['Pilot',0],['Pilot',1],['Pilot',2],['Ground',0],['Ground',1],['Ground',2],['Ground',3]]);
console.log('PASS silent captions track every item before final confirmation');

const previous = globalThis.fetch, plays = [], captions = [], marks = [];
const pcm = new Float32Array(90*24000).fill(.1);
globalThis.fetch = async()=>({arrayBuffer:async()=>new ArrayBuffer(1)});
try {
  const context = {state:'running',currentTime:0,decodeAudioData:async()=>({sampleRate:24000,getChannelData:()=>pcm}),
    createBuffer(_,length,rate) {
      const output = new Float32Array(length);
      return {duration:length/rate,getChannelData:()=>output};
    }};
  const audio = {input:{},context,radioVoiceGain:1};
  const radio = rearmRadio(audio,t=>{
    captions.push(t);
    return i=>marks.push([t.role,i]);
  },(_,role,buf,end)=>{
    const track={role,end,buf,cut:false};
    plays.push(track);
    return ()=>{track.cut=true;end();};
  });
  const request = exchange('request',o);
  radio.play(request);
  radio.stop();
  await radio.prepare();
  radio.update(1);
  assert.equal(plays.length,0);
  context.state='suspended';
  radio.play(request);
  radio.update(.1);
  assert.equal(plays.length,0);
  context.state='running';
  radio.update(.05);
  assert.equal(plays.length,1);
  assert.equal(plays[0].role,'Pilot');
  const signal = plays[0].buf.getChannelData(0);
  assert.ok(!signal[0] && signal[5000] && !signal.at(-1));
  radio.update(10);
  assert.equal(plays.length,1); // never talk over the pilot, even with accelerated sim time
  assert.deepEqual(marks,[]); // audio clock hasn't moved
  context.currentTime = plays[0].buf.duration - .15;
  radio.update(.01);
  assert.deepEqual(marks,[['Pilot',0],['Pilot',1]]);
  plays[0].end();
  radio.update(.3);
  assert.equal(captions.at(-1).role,'Ground');
  radio.update(.05);
  assert.equal(plays[1].role,'Ground');
  context.currentTime += plays[1].buf.duration - 2;
  radio.update(.01);
  assert.deepEqual(marks.slice(2),[['Ground',0],['Ground',1]]);
  radio.play(exchange('request',{...custom,updated:true}));
  assert.ok(plays[1].cut);
  assert.equal(captions.at(-1).list,custom.list);
  assert.equal(captions.at(-1).keys[0],'amend');
  radio.update(.1);
  audio.alertActive = true;
  radio.update(.1);
  assert.ok(plays[2].cut);
  assert.equal(marks.length,4); // an interrupted readback must never show 'confirmed'
  audio.alertActive = false;
  audio.radioVoiceGain = 0;
  radio.play(request);
  radio.update(15);
  assert.equal(captions.at(-1).role,'Ground');
  radio.update(15);
  assert.equal(radio.active,false);
  assert.equal(plays.length,3);
  audio.radioVoiceGain = 1;
  radio.play(exchange('request',o,true));
  radio.update(.1);
  radio.play(exchange('loading',o),true);
  assert.equal(plays.at(-1).cut,false);
  radio.play(exchange('loaded',o),true);
  plays.at(-1).end();
  radio.update(.5);
  assert.equal(captions.at(-1).readback,true);
  assert.deepEqual(captions.at(-1).list,o.list);
  radio.update(.1);
  const reply = plays.at(-1);
  radio.play(exchange('loaded',o),true);
  assert.equal(reply.cut,false);
  reply.end();
  radio.update(.5);
  assert.deepEqual(captions.at(-1).keys,['ready']);
  assert.equal(captions.some(turn=>turn.keys.includes('hold')),false);
  radio.stop();
  assert.equal(radio.active,false);
} finally { globalThis.fetch = previous; }
console.log('PASS receiver handoff, captions, cold mixer, alerts, mute, stale calls and parked service');

for (const suffix of ['', 'L', 'R', 'C', 'T']) {
  for (let n=1; n<=36; n++) {
    const ident = String(n).padStart(2,'0') + suffix;
    const turns = exchange('landing',{base,approach:{end:{ident}}});
    assert.deepEqual(turns.map(t=>t.role),['Pilot','Tower','Pilot']);
    assert.ok(turns.every(t=>t.tower && t.field === base.icao));
    const spoken = [...ident.replace(/T$/,'')];
    assert.deepEqual(turns[1].keys,['assign',...spoken.map(k=>'tower:'+k),'cleared']);
    assert.deepEqual(turns[2].keys,['repeatLanding',...spoken.map(k=>'pilot:'+k),'sign']);
    assert.ok(turns[1].text.includes(ident) && turns[2].text.includes(ident));
    quiet.play(turns);
    for (const _ of turns) quiet.update(30);
    assert.ok(!quiet.active);
  }
}
console.log('PASS landing clearance, runway digits and parallel runway readback for both speakers');
