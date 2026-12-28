import { isPavedSurface } from '../world-airports/runways.js';

// World flight planning only. Keep free flight, explicit starts, saved
// flights and non-airliners independent of passenger ground services.
const suitable=(r,id)=>r.width>=(id==='a350'?45:35.8) && r.length>=2300 &&
  isPavedSurface(r.surface);

export function plannedDeparture(airport,id) {
  const r=airport?.runways.find(r=>suitable(r,id));
  if(!r)return null;
  // The ground planner can offer a different threshold when the initial
  // one would require a crossing or cannot be reached via the taxi graph.
  const end=r.ends[0];
  return {...end,provisional:true,airport:airport.icao,width:r.width,length:r.length,heading:end.headingTrue*Math.PI/180};
}

export function planGate(spawns,airport,id,hasDestination) {
  if(!hasDestination || !plannedDeparture(airport,id))return null;
  return spawns.find(s=>s.gate && s.airport===airport.icao)?.id || null;
}

// Rebuild only the unedited, automatically generated plan. Never overwrite
// a route the player changed on J while waiting at the stand.
export function followDeparture(state,initial,replan) {
  const {world,navRoute}=state;
  let current=initial?.ident, version=navRoute.version;
  // resetFlight calls Route.restart() after dispatch in both JS and WASM.
  // It changes version, but contains no pilot edit. Consume only contiguous
  // resets, so restarting after a real edit does not discard that edit.
  navRoute.on?.(kind=>{
    if(kind==='restart' && version+1===navRoute.version)version++;
  });
  world.departureRunway=initial;
  state.onDepartureRunway=end=>{
    if(!end || end.airport!==state.spawn.airport || end.ident===current)return;
    current=end.ident;
    world.departureRunway=end;
    if(navRoute.version!==version)return;
    replan();
    version=navRoute.version;
  };
}
