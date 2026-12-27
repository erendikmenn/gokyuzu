// Each visit, resumed trip, and runway exercise has its own page-local counter.
// No coordinates, airport names, or browser identifiers are recorded here.
import { telemetryEnabled, trackEvent } from '../../core/telemetry.js';

let sequence = 0;
const code = id => typeof id === 'string' && /^[A-Z0-9-]{2,8}$/.test(id) ? id : undefined;
const rates = [1,2,4,8,16];

export function worldLeg({ from, to, ac='a350', phase='route', resumed=false },
  send = telemetryEnabled() ? trackEvent : null) {
  const header = { lv:1, leg:++sequence, mp:'world', ac, src:code(from), dst:code(to) };
  let real = 0, sim = 0, metres = 0, rate = 1, next = 60, closed = false, jumps = 0;
  function event(st, outcome, step=phase) {
    if (closed) return;
    try {
      send?.('leg', { ...header, st, outcome, step, real:Math.round(real), sim:Math.round(sim),
        km:Math.round(metres/100)/10, rate, jumps });
    } catch { /* stats cannot block an approach */ }
    if (st === 'end') closed = true;
  }
  event(resumed ? 'resume' : 'start');
  return {
    frame(dt,seconds,distance,speed=1) {
      if (closed || !rates.includes(speed) || !(dt>0 && dt<=1 && seconds>=0 && seconds<=dt*16+.001 &&
          distance>=0 && distance<=seconds*500+1)) return;
      if (rate !== speed) { rate = speed; event('rate'); }
      real += dt;
      sim += seconds;
      metres += distance;
      if (real >= next-1e-8) { event('tick'); next = real+60; }
    },
    seek(){ jumps++; event('seek'); },
    save(){ event('save'); },
    close(outcome){ event('end',outcome); },
    get closed(){return closed;},
    get totals(){return { real, sim, metres, jumps };},
  };
}
