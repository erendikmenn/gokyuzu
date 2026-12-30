// Compare the browser's actual source lengths against every recorded take,
// including the spelled ICAO fallback and either parallel runway variant.
// Run after capture. No audio is played and no samples are retained.
import { arrivalTower } from './radio-timing.mjs';
import { planSpeech } from '../../src/audio/atc-bank.js';
import { speakable, spokenStations } from '../../src/audio/atc-radio.js';
import { cues as base } from '../../src/audio/atc-pilot-bank.js';
import { cues as sides } from '../../src/audio/atc-pilot-parallel-bank.js';
import { cues as final } from '../../src/audio/atc-pilot-landing-bank.js';
import { cues as Tower } from '../../src/audio/atc-pilot-tower-stations.js';
import { cues as Ground } from '../../src/audio/atc-pilot-ground-stations.js';

const sheets = {Tower, Ground};
const rate = 24000;

function identify(line, channel, samples) {
  const words = speakable(line);
  const stations = sheets[channel];
  const possibilities = new Set();
  for (const extra of [undefined, sides]) {
    for (let take=0; take<3; take++) {
      const plain = planSpeech(words,base,extra,take,final);
      if (plain?.length === samples) possibilities.add('spelled');
      const plan = planSpeech(words,base,extra,take,final,stations);
      const cue = plan?.parts.find(part => part.named);
      if (!cue) continue;
      const other = plan.length - cue.n;
      for (const [address,[,n]] of Object.entries(stations)) {
        if (other+n === samples) possibilities.add(address);
      }
    }
  }
  return [...possibilities];
}

export function verifyStations(rows,clips,airports) {
  const checks = [], issues = [], required = new Set();
  for (const code of airports) if (Object.hasOwn(spokenStations,code)) {
    required.add(code+' Ground');
    required.add(code+' Tower');
  }
  if (!required.size) issues.push('No named pilot address supported on this route');
  const destination = airports.at(-1);
  const tower = arrivalTower(destination);
  let finalAddress = false;
  for (const {speaker,line,clip,cut,recoveredBy} of rows) {
    if (/on final/i.test(line)) {
      if (speaker !== 'Pilot' || !line.startsWith(tower + ', ')) {
        issues.push('Expected approach call to ' + tower + ': ' + line);
      } else if (cut === false) finalAddress = true;
    }
    if (speaker !== 'Pilot') continue;
    const match = /(?:^|[,.]\s*)([A-Z]{4}) (Ground|Tower)(?=[,.]|$)/.exec(line);
    if (!match || !Object.hasOwn(spokenStations,match[1])) continue;
    const [,airport,channel] = match;
    const label = airport+' '+channel;
    required.delete(label);
    const samples = Math.round(rate * (clips[clip]?.duration || 0));
    const candidates = identify(line,channel,samples);
    const recovered = cut === true && recoveredBy != null &&
      rows.some(r => r.clip === recoveredBy && r.line === line && r.speaker === speaker && r.cut === false);
    const ok = (cut === false || recovered) && candidates.length === 1 && candidates[0] === speakable(label).toLowerCase();
    checks.push({clip,address:spokenStations[airport]+' '+channel,samples,candidates,ok});
    if (!ok) issues.push('Missing, interrupted or ambiguous named station recording: '+line);
  }
  if (Object.hasOwn(spokenStations,destination) && !finalAddress) {
    issues.push('No completed approach call to ' + tower);
  }
  for (const label of required) issues.push('No pilot address for '+label);
  return {checks,issues};
}
