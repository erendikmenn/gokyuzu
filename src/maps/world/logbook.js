// No account or location trail. Keep only the most recent finished flights
// in this browser. A blocked/full storage area must never block the debrief.
const key='irtifa.world.logbook.1';
const validId=id=>typeof id==='string' && /^[A-Z0-9-]{2,16}$/.test(id);
export function flightBook(storage=()=>localStorage) {
  function history() {
    try {
      const raw=storage().getItem(key);
      if (!raw || raw.length>16384) return [];
      const rows=JSON.parse(raw);
      return rows.filter(r=>validId(r?.to) && (r.from===null || validId(r.from)) &&
        ['metres','real','sim','sink','offset'].every(k=>Number.isFinite(r[k]) && r[k]>=0)).slice(0,20);
    } catch { return []; }
  }
  return {history, record(service,fields) {
    const touch=service.state.touchdown;
    if (!touch || service.state.phase!=='complete') return false;
    const row={from:service.mode==='full'?fields[0].id:null,to:fields[1].id,
      ...service.totals, sink:Math.abs(touch.verticalSpeed),offset:Math.abs(touch.offsetM)};
    try {
      storage().setItem(key,JSON.stringify([row,...history().slice(0,19)]));
      return true;
    } catch { return false; }
  }};
}
