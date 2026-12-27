// Each visit, resumed trip, and runway exercise has its own page-local counter.
// No coordinates, airport names, or browser identifiers are recorded here.
import { telemetryEnabled, trackEvent } from '../../core/telemetry.js';

let sequence = 0;
const code = id => typeof id === 'string' && /^[A-Z0-9-]{2,8}$/.test(id) ? id : undefined;
export const CRUISE_RATES = Object.freeze([1,2,4,8,16]);
// The stand-alone 2D navigation chart also offers accelerated route previews.
export const CHART_RATES = Object.freeze([1,8,32,128,512,1024]);
const rates = new Set([...CRUISE_RATES, ...CHART_RATES]);

export function worldLeg({ from, to, ac='a350', phase='route', resumed=false },
  send = telemetryEnabled() ? trackEvent : null) {
  const header = { lv:1, leg:++sequence, mp:'world', ac, src:code(from), dst:code(to) };
  let real = 0, sim = 0, metres = 0, rate = 1, next = 60, closed = false, jumps = 0;
  function event(st, outcome, touch) {
    if (closed) return;
    try {
      send?.('leg', { ...header, st, outcome, step:phase, real:Math.floor(real + 1e-8), sim:Math.floor(sim + 1e-8),
        km:Math.round(metres/100)/10, rate, jumps,
        ...(st==='end' && phase==='approach' && outcome==='landed' && touch ? {
          sinkCms:Math.round(Math.abs(touch.verticalSpeed)*100),
          offsetDm:Math.round(touch.offsetM*10), thresholdM:Math.round(touch.stationM),
        } : {}) });
    } catch { /* stats cannot block an approach */ }
    if (st === 'end') closed = true;
  }
  event(resumed ? 'resume' : 'start');
  return {
    frame(dt,seconds,distance,speed=1) {
      // A final physics tick can span the rendered phase boundary. Permit
      // one fixed step only on physical legs, never on a kinematic route.
      const carry = phase==='takeoff' || phase==='approach' ? 1/60 : 0;
      if (closed || !rates.has(speed) || !(dt>0 && dt<=1 && seconds>=0 && seconds<=dt*speed+(phase==='route' ? .001 : 1/60) &&
          distance>=0 && distance<=(seconds+carry)*500+1)) return;
      if (rate !== speed) { rate = speed; event('rate'); }
      real += dt;
      sim += seconds;
      metres += distance;
      if (real >= next-1e-8) { event('tick'); next = real+60; }
    },
    seek(){ jumps++; event('seek'); },
    save(){ event('save'); },
    close(outcome,touch){ event('end',outcome,touch); },
    get closed(){return closed;},
    get totals(){return { real, sim, metres, jumps };},
  };
}
