// Match ATC speech to named stations and keep spelled fallback calls distinct.
import assert from 'node:assert/strict';
import { planSpeech } from '../src/audio/atc-bank.js';
import { speakable, spokenStations } from '../src/audio/atc-radio.js';
import { cues as words } from '../src/audio/atc-pilot-bank.js';
import { cues as sides } from '../src/audio/atc-pilot-parallel-bank.js';
import { cues as final } from '../src/audio/atc-pilot-landing-bank.js';
import { cues as tower } from '../src/audio/atc-pilot-tower-stations.js';
import { cues as ground } from '../src/audio/atc-pilot-ground-stations.js';
import { verifyStations } from '../tools/qa/pair-stations.mjs';

for (const airport of Object.keys(spokenStations)) {
  const lines = [
    airport+' Tower, Turkish 350 Heavy, on final, runway 07C.',
    'Wilco, '+airport+' Tower, Turkish 350 Heavy.',
    airport+' Ground, Turkish 350 Heavy, clear of runway 27L.'
  ];
  const rows = lines.map((line,clip) => ({line,clip,cut:false,speaker:'Pilot'}));
  for (let take=0; take<3; take++) {
    for (const extra of [undefined, sides]) {
      const recorded = (useTower,useGround) => lines.map((line,i) => ({
        duration:planSpeech(speakable(line),words,extra,take,final,i===2?useGround:useTower).length/24000
      }));
      const voices = recorded(tower,ground);
      const actual = verifyStations(rows,voices,['EGLL',airport]);
      assert.deepEqual(actual.issues,[],airport+' '+take+' '+JSON.stringify(actual.checks));
      assert.equal(actual.checks.length,3);
      assert.equal(actual.checks[0].address,spokenStations[airport]+' Tower');
      assert.match(verifyStations(rows.slice(1),voices,[airport]).issues.join(', '), /No completed approach/);
      const wrong = verifyStations(rows,voices,[airport,'EGLL']);
      assert.ok(wrong.checks.every(c => c.ok), 'correct recording lengths');
      assert.match(wrong.issues.join(', '), /Expected approach call to Heathrow Tower/);
      const repeat = [{...rows[0],clip:3,cut:true,recoveredBy:0}, ...rows];
      assert.deepEqual(verifyStations(repeat,[...voices,voices[0]],[airport]).issues,[]);
      assert.ok(verifyStations(repeat.slice(0,1),voices,[airport]).issues.length);
      const spelled = verifyStations(rows,recorded(),[airport]);
      assert.ok(spelled.checks.every(r => !r.ok && r.candidates.includes('spelled')));
      assert.ok(verifyStations(rows.slice(0,2),voices,[airport]).issues.length);
      assert.ok(verifyStations(rows.map(row=>({...row,cut:true})),voices,[airport]).checks.every(r=>!r.ok));
    }
  }
}
assert.ok(verifyStations([],[],['EGLL']).issues.length);
console.log('PASS named station lengths through all takes, runway variants, missing calls and ICAO fallback');
