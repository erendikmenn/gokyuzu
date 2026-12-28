// Relate text shown in a frame to the Web Audio clock. Readbacks and
// instructions require separate buffer starts, even for repeated speakers.
export function radioTiming({radio, audio, clips}, {verifyMix = false} = {}) {
  const messages = radio.filter(m => m.line && m.speaker);
  const plays = audio.filter(a => a.kind === 'atc');
  const stops = audio.filter(a => a.kind === 'atc-');
  const claimed = new Set(), issues = [];
  let lastEnd = -Infinity;
  const rows = messages.map(({phase, status, speaker, line, wall, context}) => {
    const row = {phase, status, speaker, line};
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
    row.clip = start.clip;
    row.durationMs = Math.round(start.duration * 1000);
    row.queueMs = Math.round(Math.max(0, (start.t - context) * 1000));
    row.captionDeltaMs = clip && Math.round(clip.wall - wall);
    row.renderedMs = end && Math.round((end.t - start.t) * 1000);
    row.cut = end?.cut;
    if (lastEnd > start.t) issues.push('Overlapping radio sources: ' + line);
    if (!clip || clip.state !== 'running' || !(clip.rms > .001)) issues.push('Missing live audio: ' + line);
    if (verifyMix && !(clip?.mixed?.peakRms > .001 && clip.mixed.nonSilent >= 2)) issues.push('Silent ATC mix: ' + line);
    row.sourceMs = clip && Math.round((clip.end - clip.start) * 1000);
    if (!(row.sourceMs + 20 >= row.durationMs)) issues.push('Incomplete audio buffer: ' + line);
    if (!end || end.cut || row.renderedMs + 20 < row.durationMs) issues.push('Unfinished transmission: ' + line);
    lastEnd = end?.t ?? start.t + start.duration;
    return row;
  });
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
