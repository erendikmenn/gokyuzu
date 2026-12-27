// Automatic A350 service. A separate save slot protects the pilot's chart
// route. Resolve both identifiers against the installed catalogue on resume.
import { createContinuous } from './continuous.js';
import { worldLeg } from './leg.js';

const key = 'irtifa.world.service.1';
const valid = id => typeof id==='string' && /^[A-Z0-9-]{2,16}$/.test(id);
export function serviceSave(storage=()=>localStorage) {
  let raw;
  try { raw = storage().getItem(key); } catch { /* unavailable */ }
  function write(next, replace) {
    try {
      if (!replace && raw !== storage().getItem(key)) return false;
      if (next) storage().setItem(key,next);
      else storage().removeItem(key);
      raw = next;
      return true;
    } catch { return false; }
  }
  return {
    read() {
      if (!raw || raw.length>512) return null;
      try {
        const s = JSON.parse(raw);
        return s?.v===1 && ['full','arrival'].includes(s.mode) && valid(s.from) && valid(s.to)
          && Number.isFinite(s.ticks) && s.ticks>=0 && s.ticks<=86400*60 ? s : null;
      } catch { return null; }
    },
    save(snapshot) { return !!snapshot && write(JSON.stringify(snapshot),false); },
    finish() { return write(null,false); },
  };
}
const category = phase => phase==='takeoff'?'takeoff':phase==='final'?'approach':'route';
export function createService(fields,mode,resume,makeLeg=worldLeg) {
  const state = createContinuous(fields, mode, resume);
  if (state.error) return state;
  let phase = category(state.phase);
  const open = resumed => makeLeg({from:fields[0].id,to:fields[1].id,phase,resumed});
  let leg = open(!!resume);
  const totals = { real:0,sim:0,metres:0 };
  return { state, mode, totals,
    frame(dt,rate) {
      if (state.arrived || dt<=0) return;
      const duration = dt*rate;
      const distance = Math.max(0,state.step(duration));
      totals.real += dt;
      totals.sim += duration;
      totals.metres += distance;
      leg.frame(dt,duration,distance,rate);
      if (state.arrived) {
        leg.close(state.phase==='complete'?'landed':state.physical?.crashed?'crash':'fail',state.touchdown);
      } else if (phase!==category(state.phase)) {
        leg.close(phase==='takeoff'?'done':'arrived');
        phase = category(state.phase);
        leg = open(false);
      }
    },
    save(){ leg.save(); },
    close(outcome='quit'){ leg.close(outcome); },
  };
}
