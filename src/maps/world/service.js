// Automatic A350 service. A separate save slot protects the pilot's chart
// route. Resolve both identifiers against the installed catalogue on resume.
import { createContinuous } from './continuous.js';
import { chooseStrip } from './runway.js';
import spec from '../../aircraft/a350/spec.js';
import { worldLeg } from './leg.js';
import { $t } from '../../i18n/index.js';

export function pavementDescription(field) {
  const {strip,reason}=chooseStrip(field,spec);
  return strip ? 'A350 · '+strip.ends[0].ident+' · '+Math.round(strip.length)+' m' : $t`A350 uygun değil · ${reason}`;
}
export function nearestPavement(fields) {
  // 'nearby' is already in distance order. Ignore heliports, unreliable
  // geometry and narrow strips until a compatible destination is found.
  for (const field of fields) {
    const { strip } = chooseStrip(field,spec);
    if (strip) return { field, strip };
  }
  return null;
}
const key = 'irtifa.world.service.1';
const valid = id => typeof id==='string' && /^[A-Z0-9-]{2,16}$/.test(id);
export function serviceSave(storage=()=>localStorage) {
  let raw;
  try { raw = storage().getItem(key); } catch { /* unavailable */ }
  function write(next) {
    try {
      if (raw !== storage().getItem(key)) return false;
      if (next) storage().setItem(key,next);
      else storage().removeItem(key);
      raw = next;
      return true;
    } catch { return false; }
  }
  return {
    refresh() {
      try { raw=storage().getItem(key); } catch { raw=undefined; }
      return this.read();
    },
    read() {
      if (!raw || raw.length>512) return null;
      try {
        if (storage().getItem(key)!==raw) return null;
        const s = JSON.parse(raw);
        return s?.v===1 && ['full','arrival'].includes(s.mode) && valid(s.from) && valid(s.to)
          && Number.isFinite(s.ticks) && s.ticks>=0 && s.ticks<=86400*60 ? s : null;
      } catch { return null; }
    },
    save(snapshot) { return !!snapshot && write(JSON.stringify(snapshot)); },
    finish() { return write(null); },
  };
}
const category = phase => phase==='takeoff'?'takeoff':phase==='final'?'approach':'route';
export function createService(fields,mode,resume,makeLeg=worldLeg) {
  const state = createContinuous(fields, mode, resume);
  if (state.error) return state;
  let phase = category(state.phase);
  const open = resumed => makeLeg({from:mode==='full'?fields[0].id:undefined,to:fields[1].id,phase,resumed});
  let leg = open(!!resume);
  // Recover simulated time and metres from the verified flight itself.
  // Only elapsed playing time depends on the speed selected before saving.
  const played = resume?.real;
  const totals = { real:Number.isFinite(played) && played>=0 && played<=state.seconds+.01 ? played : 0,
    sim:state.seconds,metres:state.metres };
  return { state, mode, totals,
    frame(dt,rate) {
      if (state.arrived || dt<=0) return;
      // A render frame may straddle a phase boundary, especially at 16x.
      // Allocate the time and distance on each side of the actual handoff.
      function consume(end) {
        const sim = Math.max(0,end.seconds-totals.sim);
        if (sim>0) {
          leg.frame(sim/rate,sim,Math.max(0,end.metres-totals.metres),rate);
          totals.real += sim/rate;
        }
        totals.sim=end.seconds;
        totals.metres=end.metres;
      }
      state.step(dt*rate);
      if (!state.arrived && phase!==category(state.phase)) {
        consume(state.boundary);
        leg.close(phase==='takeoff'?'done':'arrived');
        phase = category(state.phase);
        leg = open(false);
      }
      consume(state);
      if (state.arrived)
        leg.close(state.phase==='complete'?'landed':state.physical?.crashed?'crash':'fail',state.touchdown);
    },
    snapshot(){ return state.arrived ? null : {...state.snapshot(),real:totals.real}; },
    save(){ leg.save(); },
    close(outcome='quit'){ leg.close(outcome); },
  };
}
