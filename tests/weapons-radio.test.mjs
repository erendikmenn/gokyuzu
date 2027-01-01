import assert from 'node:assert/strict';
import { requestLine, rearmRadio } from '../src/weapons/rearm-radio.js';
import { exchange } from '../src/weapons/rearm-calls.js';
import { readLoad } from '../src/weapons/carry.js';
import { manifest } from '../src/weapons/rearm.js';

const base = {icao:'TEST'};
const order = (id, preset) => ({base,list:manifest(id,readLoad(id,preset))});
for (const [id,preset,key,reply] of [
  ['f16','mk82','f16strike','strikeCopy'],['f16','hava','f16air','airCopy'],
  ['f4','mk82','f4strike','copyAll'],['f4','hava','f4air','airCopy'],
  ['kaan','ic','kaanair','airCopy'],['kaan','hgk84','kaanstrike','strikeCopy'],
  ['f16','yerli','air','airCopy'],['f4','som','missile','copyAll'],
  ['f16','3:mk82','bomb','copyAll'],['f16','1:aim120c,3:mk82','mixed','strikeCopy']
]) {
  const o = order(id,preset);
  assert.equal(requestLine(o),key);
  const [a,b] = exchange('request',o);
  assert.deepEqual(a.keys,['inbound',key]);
  assert.deepEqual(b.keys,[reply]);
  assert.equal(a.list,o.list);
  assert.ok(a.text && b.text);
}
const o = {...order('f16','hava'),same:true};
assert.equal(requestLine(o),'repeat');
assert.deepEqual(exchange('request',{...o, updated:true})[0].keys,['amend','repeat']);
assert.deepEqual(exchange('request',o,true).map(t=>t.keys),[['park','repeat'],['repeatCopy']]);
assert.deepEqual(exchange('cancel',o).map(t=>t.keys),[['withdraw'],['cancel']]);
console.log('PASS six quick loads, precise counts, custom categories, same, updated, parked and cancelled calls');

const previous = globalThis.fetch, plays = [], captions = [];
const pcm = new Float32Array(64*24000).fill(.1);
globalThis.fetch = async()=>({arrayBuffer:async()=>new ArrayBuffer(1)});
try {
  const context = {state:'running',decodeAudioData:async()=>({sampleRate:24000,getChannelData:()=>pcm}),
    createBuffer(_,length,rate) {
      const output = new Float32Array(length);
      return {duration:length/rate,getChannelData:()=>output};
    }};
  const audio = {input:{},context,radioVoiceGain:1};
  const radio = rearmRadio(audio,t=>captions.push(t),(_,role,buf,end)=>{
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
  plays[0].end();
  radio.update(.3);
  assert.equal(captions.at(-1).role,'Ground');
  radio.update(.05);
  assert.equal(plays[1].role,'Ground');
  radio.play(exchange('cancel',o));
  assert.ok(plays[1].cut);
  radio.update(.1);
  audio.alertActive = true;
  radio.update(.1);
  assert.ok(plays[2].cut);
  audio.alertActive = false;
  audio.radioVoiceGain = 0;
  radio.play(request);
  radio.update(9);
  assert.equal(captions.at(-1).role,'Ground');
  radio.update(9);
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
