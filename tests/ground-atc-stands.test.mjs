import assert from 'node:assert/strict';
import { createGroundATC } from '../src/ground/atc.js';
import { speakable } from '../src/audio/atc-radio.js';
import { planSpeech } from '../src/audio/atc-bank.js';
import { cues as Pilot } from '../src/audio/atc-pilot-bank.js';
import { cues as Ground } from '../src/audio/atc-ground-bank.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

const banks={Pilot,Ground};
function check(role,line,ref,name) {
  assert.ok(line.includes(ref),line);
  const spoken=speakable(line);
  assert.ok(spoken.includes(name),spoken);
  for(const take of [0,1,2])assert.ok(planSpeech(spoken,banks[role],null,take),spoken);
}

// A hyphen separates groups on the sign. It must not join the spoken
// words or split the bank's own phonetic token "X-ray".
assert.equal(speakable('stand K-1.'),'stand Kilo one.');
assert.equal(speakable('stand X-09-B.'),'stand X-ray zero niner Bravo.');
for(const spec of [a350,a320,b737]) {
  const atc=createGroundATC({view:{spec}},{stop(){}});
  for(const [icao,ident,ref,name] of [
    ['KELP','22','K-1','Kilo one'],['EDDF','25C','C15B','Charlie one five Bravo'],
    ['KEWR','4L','127','one two seven'],['RJFR','18','0','zero'],
    ['EDDC','04','02','zero two'],['EGKK','26L','150R','one five zero Romeo'],
  ]) {
    const end={airport:icao,ident},stop={ref};
    const t={icao,stop,phase:'push',path:{exit:{x:0,z:0,h:90}}};
    atc.update(t,0);
    check('Pilot',t.atc.request,'stand '+ref+',','stand '+name+',');
    t.phase='inbound';
    t.lane={inbound:true,end};
    atc.update(t,0);
    assert.equal(t.atc.role,'Ground');
    assert.ok(t.atc.request.startsWith(icao+' Ground, '));
    assert.ok(t.atc.request.includes('clear of runway '+ident+','));
    check('Pilot',t.atc.request,'stand '+ref+'.','stand '+name+'.');
    check('Ground',t.atc.instruction,'stand '+ref+'.','stand '+name+'.');
    check('Pilot',t.atc.readback,'stand '+ref+',','stand '+name+',');
    check('Ground','parking position '+ref+' assigned. Hold short of all runways.',ref,name);
  }
}
console.log('PASS World stand references keep their captions and fit the offline pilot and Ground banks');
