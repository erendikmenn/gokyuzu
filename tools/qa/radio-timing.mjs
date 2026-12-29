// Keep the expected address independent of the airport picked by the game.
// Most captions retain the code, including recordings with named audio.
export function arrivalTower(code) {
  const names = {
    LTFM:'Istanbul', LTBA:'Ataturk', LTFJ:'Sabiha', KSFO:'San Francisco',
    KOAK:'Oakland', KJFK:'Kennedy', LFPG:'De Gaulle', EGLL:'Heathrow',
    SBGR:'Guarulhos', LFPO:'Orly', SBGL:'Galeao', RJTT:'Haneda',
    KLAX:'Los Angeles', FAOR:'Johannesburg', YSSY:'Sydney',
  };
  return (names[code] || code) + ' Tower';
}

function finalExchange(rows, {to, runway, aircraft}) {
  const call = {a350:'Turkish 350 Heavy', a320neo:'Irtifa 320', b737:'Irtifa 737'}[aircraft];
  if (!call || !to || !/^(?:0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(runway)) return false;
  const expected = [
    ['Pilot', arrivalTower(to) + ', ' + call + ', on final, runway ' + runway + '.'],
    ['Tower', call + ', runway ' + runway + ', cleared to land.'],
    ['Pilot', 'Cleared to land, runway ' + runway + ', ' + call + '.'],
  ];
  const cuts = [], complete = [];
  let prior;
  for (const row of rows) {
    if (!/on final|cleared to land/i.test(row.line)) continue;
    if (prior && complete.length < expected.length) {
      // A frame hitch can advance the audio clock further than the flight.
      // Include decode time and compare unrounded source times at 12 s.
      const gap = row.audio - prior.audioEnd;
      if (!(gap >= 0)) return false;
      row.silenceMs = Math.round(gap * 1000);
      if (gap > 12 + 1e-9) complete.length = 0;
    }
    const turn = complete.length;
    if (!expected[turn] || row.status !== 'flight' || row.rate !== 1 || !(row.agl > 0) ||
        row.speaker !== expected[turn][0] || row.line !== expected[turn][1]) return false;
    if (row.cut === true) cuts.push({row, turn});
    else if (row.cut === false && row.renderedMs + 20 >= row.durationMs &&
      row.sourceMs + 20 >= row.durationMs) complete.push(row);
    else return false;
    prior = row;
  }
  if (complete.length !== expected.length) return false;
  // Mark a real interruption only after the whole clearance, including
  // readback, was finished. Never forgive a repeated completed exchange.
  for (const {row,turn} of cuts) row.recoveredBy = complete[turn].clip;
  return true;
}

// Relate text shown in a frame to the Web Audio clock. Readbacks and
// instructions require separate buffer starts, even for repeated speakers.
export function radioTiming({radio, audio, clips}, {verifyMix = false, arrival} = {}) {
  const messages = radio.filter(m => m.line && m.speaker);
  const plays = audio.filter(a => a.kind === 'atc');
  const stops = audio.filter(a => a.kind === 'atc-');
  const claimed = new Set(), issues = [];
  let lastEnd = -Infinity;
  const rows = messages.map(({phase, status, speaker, line, wall, context, t, agl, rate}) => {
    const row = {phase, status, speaker, line, t, agl, rate};
    // The monitor runs once each frame. A role's source can start in the
    // same task as caption display, just before its first sampled frame.
    const start = plays.find(a => !claimed.has(a) && a.id === speaker &&
      a.t > context - .25 && a.t < context + 2);
    if (!start) {
      issues.push('No recorded transmission: ' + line);
      return row;
    }
    claimed.add(start);
    const clip = clips[start.clip];
    const end = stops.find(a => !claimed.has(a) && a.id === speaker && a.t >= start.t);
    if (end) claimed.add(end);
    row.audio = start.t;
    // The ended event may be dispatched well after the last sample.
    if (end) row.audioEnd = Math.min(end.t, start.t + start.duration);
    if (t != null) {
      row.startAt = t + (start.t - context);
      if (end) row.endAt = t + (end.t - context);
    }
    row.clip = start.clip;
    row.durationMs = Math.round(start.duration * 1000);
    row.queueMs = Math.round(Math.max(0, (start.t - context) * 1000));
    row.captionDeltaMs = clip && Math.round(clip.wall - wall);
    row.renderedMs = end && Math.round((end.t - start.t) * 1000);
    row.cut = end?.cut;
    if (lastEnd > start.t) issues.push('Overlapping radio sources: ' + line);
    if (!clip || clip.state !== 'running' || !(clip.rms > .001)) issues.push('Missing live audio: ' + line);
    if (row.cut) row.cutAt = row.endAt;
    row.sourceMs = clip && Math.round((clip.end - clip.start) * 1000);
    lastEnd = end?.t ?? start.t + start.duration;
    return row;
  });
  if (arrival && !finalExchange(rows, arrival)) {
    issues.push('Missing, duplicate, wrong address or out-of-order final approach exchange');
  }
  for (const row of rows) {
    // The cancelled copy may have been audible for less than a mixer
    // sample. Its complete replacement still has to pass every check.
    const clip = clips[row.clip];
    if (row.recoveredBy != null && row.renderedMs >= 0 && row.sourceMs + 20 >= row.renderedMs) continue;
    if (verifyMix && !(clip?.mixed?.peakRms > .001 && clip.mixed.nonSilent >= 2)) issues.push('Silent ATC mix: ' + row.line);
    if (!(row.sourceMs + 20 >= row.durationMs)) issues.push('Incomplete audio buffer: ' + row.line);
    if (row.cut !== false || !(row.renderedMs + 20 >= row.durationMs)) issues.push('Unfinished transmission: ' + row.line);
  }
  if (plays.some(a => !claimed.has(a)) || stops.some(a => !claimed.has(a))) issues.push('Unmatched radio trace events');
  const sessions = [];
  for (let i = 0; i < radio.length; i++) {
    const m = radio[i];
    if (m.status !== 'calling') continue;
    const [receive, reply, reading, clear] = radio.slice(i+1,i+5);
    if (receive?.status !== 'receiving' || reply?.status !== 'reply' || reading?.status !== 'reading' ||
        clear?.status !== 'clear' || !clear.cleared) {
      issues.push('Missing readback: ' + m.line);
      continue;
    }
    const prev = radio[i-1], press = prev?.status === 'standby' ? prev.wall : m.wall;
    sessions.push({phase:m.phase, station:receive.speaker, standbyMs:Math.round(m.wall-press),
      replyMs:Math.round(reply.wall-press), readbackMs:Math.round(clear.wall-reading.wall),
      totalMs:Math.round(clear.wall-press)});
  }
  return {rows, sessions, issues};
}
