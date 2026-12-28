import assert from 'node:assert/strict';
import { radioTiming } from '../tools/qa/radio-timing.mjs';

const events = [
  ['idle',0], ['standby',200], ['calling',3200,'Pilot'], ['receiving',5350,'Tower'],
  ['reply',7400], ['reading',7900,'Pilot'], ['clear',10000],
  ['flight',26000,'Pilot'], ['flight',28900,'Tower'],
];
const radio = events.map(([status,wall,speaker]) => ({
  status, speaker, wall, context: wall/1000, cleared: status==='clear',
  phase: status==='flight'?'airborne':'holdShort', line: speaker && speaker+' '+status,
}));
const m = {radio, audio:[], clips:[]};
for(const [n,r] of radio.filter(a => a.speaker).entries()) {
  const t = r.context + (n === 0 ? .1 : -.01);
  m.clips.push({wall:t*1000,state:'running',rms:.05,start:t,end:t+2,mixed:{peakRms:.1,nonSilent:3}});
  m.audio.push({t,kind:'atc',id:r.speaker,duration:2,clip:n},{t:t+2,kind:'atc-',id:r.speaker,cut:false});
}
const {rows,sessions,issues}=radioTiming(m);
assert.deepEqual(issues,[]);
assert.deepEqual(radioTiming(m,{verifyMix:true}).issues,[]);
assert.deepEqual(rows.map(r=>r.queueMs),[100,0,0,0,0]);
assert.deepEqual(rows.map(r=>r.clip),[0,1,2,3,4]);
assert.deepEqual(sessions,[{phase:'holdShort',station:'Tower',standbyMs:3000,replyMs:7200,readbackMs:2100,totalMs:9800}]);

function catches(change, pattern) {
  const copy=structuredClone(m);
  change(copy);
  assert.match(radioTiming(copy,{verifyMix:true}).issues.join(', '),pattern);
}
catches(t=>t.clips[2].mixed.nonSilent=0,/Silent ATC mix/);
catches(t=>t.clips[2].end-=1,/Incomplete audio buffer/);
catches(t=>t.clips[2].rms=0,/Missing live audio/);
catches(t=>t.audio[3].cut=true,/Unfinished transmission/);
catches(t=>t.audio[1].t=5.6,/Overlapping radio sources/);
catches(t=>t.audio[2].id='Pilot',/No recorded transmission/);
catches(t=>t.radio.splice(5,1),/Missing readback/);
catches(t=>t.radio.pop(),/Unmatched radio/);
console.log('PASS radio timing, separate readbacks, interruptions, overlap, wrong role and silent buffers');
