// Check the final approach exchange against independent caption and audio clocks.
import assert from 'node:assert/strict';
import { radioTiming } from '../tools/qa/radio-timing.mjs';

const approach = { to:'EDDF', aircraft:'a350', runway:'07C' };
function record({cut = -1, wait = 3.2, retry = true, restart = false, repeat = false,
    tower = 'EDDF', callsign = 'Turkish 350 Heavy'} = {}) {
  const log = {radio:[], audio:[], clips:[]};
  const lines = [
    ['Pilot', tower + ' Tower, ' + callsign + ', on final, runway 07C.'],
    ['Tower', callsign + ', runway 07C, cleared to land.'],
    ['Pilot', 'Cleared to land, runway 07C, ' + callsign + '.'],
  ];
  let t = 210;
  function transmit(turn, interrupted = false) {
    const [speaker, line] = lines[turn];
    const clip = log.clips.length;
    const end = t + (interrupted ? .13 : 3);
    log.radio.push({status:'flight', phase:'navigation', speaker, line, wall:t*1000,
      context:t, t:t + 1250, rate:1, agl:390});
    log.clips.push({start:t, end, duration:3, wall:t*1000, rms:.03, state:'running',
      mixed:{peakRms:.09, nonSilent:interrupted ? 1 : 14}});
    log.audio.push({t, kind:'atc', id:speaker, duration:3, clip},
      {t:end, kind:'atc-', id:speaker, cut:interrupted});
    t = end + (interrupted ? wait : .4);
  }
  for (let i=0; i<lines.length; i++) {
    if (i === cut) {
      transmit(i, true);
      if (!retry) break;
      if (restart) i = 0;
      cut = -1;
    }
    transmit(i);
  }
  if (repeat) {
    t += 15;
    for (let i=0; i<lines.length; i++) transmit(i);
  }
  return log;
}
const read = (log, arrival=approach) => radioTiming(log, {verifyMix:true, arrival});
for (const [to,tower,aircraft,callsign] of [
  ['EDDF','EDDF','a350','Turkish 350 Heavy'],
  ['KSFO','San Francisco','a320neo','Irtifa 320'],
  ['LTFM','Istanbul','b737','Irtifa 737']
]) {
  for (const cut of [-1,0,1,2]) {
    const arrival = {...approach,to,aircraft};
    const log = record({cut,tower,callsign});
    const {issues,rows} = read(log,arrival);
    assert.deepEqual(issues, []);
    assert.equal(rows.filter(r => r.recoveredBy != null).length, Number(cut >= 0));
    if (cut < 0) continue;
    assert.equal(rows[cut].recoveredBy, cut+1);
    assert.ok(radioTiming(log).issues.length, 'ordinary radio sessions remain strict');
    const fresh = read(record({cut,wait:17,restart:true,tower,callsign}),arrival);
    assert.deepEqual(fresh.issues, []);
    assert.equal(fresh.rows[cut].recoveredBy, 2*cut+1);
  }
}
assert.ok(read(record({cut:2,retry:false})).issues.length);
assert.ok(read(record({cut:2,wait:17})).issues.length, 'stale readback after two alerts');
assert.ok(read(record({cut:1,restart:true})).issues.length, 'duplicate short request');
assert.ok(read(record({repeat:true})).issues.length, 'never restart a completed exchange');
// A frame hitch can consume .9 s of source time but only .1 s of flight
// time. Conversely a suspended context can trail the simulation.
for (const [wait,simGap] of [[12.6,11.8],[12,12.8]]) {
  for (const restart of [false,true]) {
    const log = record({cut:2,wait,restart});
    for (const row of log.radio.slice(3)) row.t+=simGap-wait;
    const {issues,rows} = read(log);
    assert.equal(issues.length === 0, restart === (wait > 12),
      `audio gap ${wait}s, simulation gap ${simGap}s, restart ${restart}`);
    assert.equal(rows[3].silenceMs, wait*1000);
  }
}
{
  const log = record();
  log.radio.splice(1,0,{...log.radio[1]});
  assert.match(read(log).issues.join(', '), /No recorded transmission/, 'each visible caption needs its own source');
}
// A caption can precede its buffer by a decode or be sampled a frame late.
// Keep the actual cut and source times fixed while changing the caption clock.
for (const cut of [1,2]) {
  for (const [wait, delay] of [[12.2,.4], [12.0001,.2001], [12,.4], [11.98,-.05]]) {
    for (const restart of [false,true]) {
      const log = record({cut,wait,restart});
      const retry = log.radio[cut+1];
      retry.context -= delay;
      retry.t -= delay;
      retry.wall -= delay*1000;
      const {issues} = read(log);
      assert.equal(issues.length === 0, restart === (wait > 12),
        `turn ${cut}, silence ${wait}s, queue ${delay}s, restart ${restart}`);
    }
  }
}
assert.ok(read(record({tower:'Heathrow'})).issues.length);
assert.ok(read(record({callsign:'Irtifa 737'})).issues.length);
assert.ok(read(record(), {...approach,runway:'07R'}).issues.length);
for (const change of [
  m => { m.audio[3].cut = false; },
  m => { m.audio.splice(3,1); },
  m => { m.radio[0].line = m.radio[0].line.replace(' Tower', ' Ground'); },
  m => { m.radio[1].line = m.radio[1].line.replace('07C','07L'); },
  m => { m.radio[2].speaker = 'Ground'; },
  m => { m.radio[3].status = 'reading'; },
  m => { m.radio[2].rate = 16; },
  m => { m.radio[1].agl = 0; },
  m => { m.clips[1].end = undefined; },
  m => { m.clips[2].end -= 1; },
  m => { m.clips[2].mixed.nonSilent = 0; },
  m => { m.audio[7].cut = true; },
]) {
  const log = record({cut:1});
  change(log);
  assert.ok(read(log).issues.length, String(change));
}
console.log('PASS final address, callsign, runway, actual interruption/retry, expiry and completed readback');
