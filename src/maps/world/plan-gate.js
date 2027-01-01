import { isPavedSurface } from '../world-airports/runways.js';

// World starts: which ones the menu and a link offer an aircraft, and where a
// planned flight begins. Saved flights look up theirs in the full source list.
const suitable=(r,id)=>r.width>=(id==='a350'?45:35.8) && r.length>=2300 &&
  isPavedSurface(r.surface);

// The source list keeps every start for saved flights, replays and the map. Only
// offer a jet surveyed, paved thresholds usable by its class. The air
// start keeps a short field accessible for a local flight.
export function startOptions(spawns,airport,aircraft) {
  const {id,category}=aircraft||{};
  if(category!=='helicopter' && spawns.some(s=>s.hover))spawns=spawns.filter(s=>!s.hover);
  // A passenger stand has a bridge and ground crew for an airliner only. The
  // start stays in the source list, where a saved flight looks up its own.
  if(category && category!=='airliner' && spawns.some(s=>s.gate))spawns=spawns.filter(s=>!s.gate);
  if(!airport || (category!=='airliner' && category!=='fighter'))return spawns;
  const ends=new Set();
  for(const strip of airport.runways) {
    if(category==='airliner' ? !suitable(strip,id) :
        strip.length<1800 || !isPavedSurface(strip.surface))continue;
    for(const e of strip.ends)if(e.departure!==false)ends.add(e.ident);
  }
  return spawns.filter(s=>s.runwayEnd ? ends.has(s.runwayEnd) : !s.gate || ends.size>0 && s.stand!=='bare');
}

// The start named by a link (?spawn=), unless it is a stand that the menu
// would not offer this aircraft. Anything else stays as explicit as it was.
export function linkedStart(spawns,airport,aircraft,id) {
  const s=spawns.find(s=>s.id===id);
  return s && (!s.gate || startOptions(spawns,airport,aircraft).includes(s)) ? s.id : null;
}

export function plannedDeparture(airport,id) {
  const allowed=e=>e.departure!==false;
  const r=airport?.runways.find(r=>suitable(r,id) && r.ends.some(allowed));
  if(!r)return null;
  // The ground planner can offer a different threshold when the initial
  // one would require a crossing or cannot be reached via the taxi graph.
  const end=r.ends.find(allowed);
  return {...end,provisional:true,airport:airport.icao,width:r.width,length:r.length,heading:end.headingTrue*Math.PI/180};
}

// A planned flight begins at a surveyed stand, or else on its runway.
export function planGate(spawns,airport,id,hasDestination) {
  if(!hasDestination || !plannedDeparture(airport,id))return null;
  return spawns.find(s=>s.gate && s.stand==='surveyed' && s.airport===airport.icao)?.id || null;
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
