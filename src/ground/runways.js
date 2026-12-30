import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { clearance } from './taxi-graph.js';

function surveyed(r) {
  return Number.isFinite(r?.width) && r.width>0 && r.ends?.length===2 &&
    r.ends.every(e=>e?.ident && [e.x,e.z,e.headingTrue].every(Number.isFinite)) &&
    (r.ends[0].x!==r.ends[1].x || r.ends[0].z!==r.ends[1].z);
}

// Taxi planning needs all strips, including those used only for crossing
// checks. The autopilot's fallback width and heading cannot grant clearance.
export function taxiStrips(airport) {
  const strips=airport?.runways;
  if(!strips?.length || !strips.every(surveyed))return [];
  return strips.flatMap((strip,i)=>runwayEnds({
    airports:[{icao:airport.icao,elevation:airport.elevation,runways:[strip]}],
  }).map(r=>{
    const end=strip.ends.find(e=>e.ident===r.ident);
    return {...r,surface:strip.surface,strip:strip.id || i+1,
      departure:end?.departure!==false,intersections:end?.intersections};
  }));
}

// A touchdown or lift-off report only refers to the actual occupied
// pavement. A diversion can use a nearby airport outside the flight plan.
export function contactStrip(data,p,heading) {
  const h=heading*Math.PI/180;
  for(const airport of [...(data?.airports || []),...(data?.nearby || [])]){
    if(!airport?.icao)continue;
    const runways=airport.runways?.filter(surveyed);
    if(!runways?.length)continue;
    const match=runwayEnds({airports:[{icao:airport.icao,runways}]}).find(r=>
      Math.cos(h-r.course)>.94 && clearance(r,p)<=r.width/2);
    if(match)return match;
  }
}
